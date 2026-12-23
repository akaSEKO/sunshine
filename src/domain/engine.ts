// Motor de reglas: convierte las reglas de cada cliente en tareas concretas.
// Cada tarea generada tiene un id determinista (regla + fecha), así nunca se duplica.
// Lo editado a mano (modified), lo ya trabajado o lo que tiene notas no se toca al regenerar.
//
// Producción por ventanas, con la misma carga cada día (lunes a viernes):
// - Transición: del 7 al 29 de diciembre de 2026 se crea lo que se publica del 7 de diciembre al 14 de enero.
// - Después, cada mes: los 10 primeros días laborables crean lo que se publica del día 15 al 14 del mes siguiente.
// Dentro de cada ventana las piezas se ordenan por fecha de publicación y se reparten a partes iguales:
// posts (reel, carrusel o anuncio = 1 post) por un lado y stories por otro, mitad Jenni y mitad Sergio.

import type { AppState, Assignee, Client, Holiday, Note, Rule, Task } from './types';
import { adsBrief } from './plans';
import { ISODate, addDays, addMonths, fmtDayMonth, monthKey, rangeDays, startOfMonth, todayISO, weekday } from './dates';

export function isHoliday(d: ISODate, holidays: Holiday[]): Holiday | undefined {
  return holidays.find((h) => d >= h.from && d <= h.to);
}

/** Días de producción: lunes a viernes no festivos. */
export function isWorkday(d: ISODate, holidays: Holiday[]): boolean {
  const wd = weekday(d);
  return wd >= 1 && wd <= 5 && !isHoliday(d, holidays);
}

function workdayOnOrAfter(d: ISODate, holidays: Holiday[]): ISODate {
  let x = d;
  for (let i = 0; i < 60 && !isWorkday(x, holidays); i++) x = addDays(x, 1);
  return x;
}

function workdayOnOrBefore(d: ISODate, holidays: Holiday[]): ISODate {
  let x = d;
  for (let i = 0; i < 60 && !isWorkday(x, holidays); i++) x = addDays(x, -1);
  return x;
}

// ---------- Ventanas de producción ----------

export const TRANSITION = { id: '2026-12-07', prodFrom: '2026-12-07', prodTo: '2026-12-29', from: '2026-12-07', to: '2027-01-14', launch: '2026-12-15' };

export interface Window {
  id: string;
  days: ISODate[]; // días de producción
  from: ISODate; // publicaciones que cubre
  to: ISODate;
  launch: ISODate; // lanzamiento de los anuncios de Meta
}

const windowCache = new Map<string, Window>();
const holKey = (h: Holiday[]) => h.map((x) => `${x.from}~${x.to}`).join(',');

/** Ventana del mes M (YYYY-MM): 10 primeros laborables → publica del 15 de M al 14 de M+1. */
function monthWindow(mk: string, holidays: Holiday[]): Window {
  const key = `${mk}|${holKey(holidays)}`;
  const hit = windowCache.get(key);
  if (hit) return hit;
  const days: ISODate[] = [];
  let d = `${mk}-01`;
  while (days.length < 10) {
    if (isWorkday(d, holidays)) days.push(d);
    d = addDays(d, 1);
  }
  const w: Window = { id: mk, days, from: `${mk}-15`, to: `${monthKey(addMonths(`${mk}-01`, 1))}-14`, launch: `${mk}-15` };
  windowCache.set(key, w);
  return w;
}

function transitionWindow(holidays: Holiday[]): Window {
  const key = `T|${holKey(holidays)}`;
  const hit = windowCache.get(key);
  if (hit) return hit;
  const w: Window = {
    id: TRANSITION.id,
    days: rangeDays(TRANSITION.prodFrom, TRANSITION.prodTo).filter((d) => isWorkday(d, holidays)),
    from: TRANSITION.from,
    to: TRANSITION.to,
    launch: TRANSITION.launch,
  };
  windowCache.set(key, w);
  return w;
}

/** Ventana que produce una pieza publicada en `pub` (o null si es anterior al nuevo sistema). */
export function windowFor(pub: ISODate, holidays: Holiday[]): Window | null {
  if (pub < TRANSITION.from) return null;
  if (pub <= TRANSITION.to) return transitionWindow(holidays);
  const mk = Number(pub.slice(8, 10)) >= 15 ? pub.slice(0, 7) : monthKey(addMonths(pub.slice(0, 7) + '-01', -1));
  return monthWindow(mk, holidays);
}

/** Ventanas cuyas publicaciones o producción tocan el rango [from, to]. */
function windowsTouching(from: ISODate, to: ISODate, holidays: Holiday[]): Window[] {
  const out = new Map<string, Window>();
  const add = (w: Window | null) => w && out.set(w.id, w);
  if (to >= TRANSITION.prodFrom && from <= TRANSITION.to) add(transitionWindow(holidays));
  for (let m = startOfMonth(from < TRANSITION.to ? TRANSITION.to : from); m <= to; m = addMonths(m, 1)) {
    const mk = m.slice(0, 7);
    if (`${mk}-15` > TRANSITION.to) add(monthWindow(mk, holidays));
    const prev = monthKey(addMonths(m, -1));
    if (`${prev}-15` > TRANSITION.to) add(monthWindow(prev, holidays));
  }
  return [...out.values()].filter((w) => w.days[0] <= to && (w.to >= from || w.days[w.days.length - 1] >= from));
}

// ---------- Piezas ----------

interface Piece {
  id: string; // id de la tarea "subir"
  kind: 'story' | 'post' | 'anuncio';
  pub: ISODate;
  clientId: string;
  owner: Assignee;
  rule?: Rule;
  title?: string;
}

function pieceTask(rule: Rule, client: Client, d: ISODate): Task {
  return {
    id: `${rule.id}:${d}`,
    kind: rule.type === 'story' ? 'story' : 'post',
    action: 'subir',
    title: rule.title,
    clientId: client.id,
    date: d,
    time: rule.time,
    timeMode: rule.timeMode,
    assignee: client.owner === 'jenni' || client.owner === 'sergio' ? client.owner : rule.assignee,
    status: 'pendiente',
    prep: 'pendiente',
    priority: rule.priorityDays?.includes(weekday(d)) || undefined,
    note: rule.note,
    ruleId: rule.id,
  };
}

function rulePieces(state: AppState, from: ISODate, to: ISODate): Piece[] {
  const clients = new Map(state.clients.filter((c) => !c.archived).map((c) => [c.id, c]));
  const out: Piece[] = [];
  for (const rule of state.rules) {
    if (!rule.active || (rule.type !== 'story' && rule.type !== 'post')) continue;
    const client = rule.clientId ? clients.get(rule.clientId) : undefined;
    if (!client) continue;
    for (const d of rangeDays(from, to)) {
      const wd = weekday(d);
      if (!rule.days.includes(wd) || client.closedDays.includes(wd)) continue;
      out.push({ id: `${rule.id}:${d}`, kind: rule.type, pub: d, clientId: client.id, owner: client.owner, rule });
    }
  }
  return out;
}

const metaRules = (state: AppState) =>
  state.rules.filter((r) => r.active && r.type === 'meta_ads' && state.clients.some((c) => c.id === r.clientId && !c.archived));

/**
 * Reparte la producción de una ventana: misma cantidad de posts y de stories cada día,
 * en orden de publicación, anuncios en días distintos y mitad para cada persona.
 */
export function allocateWindow(state: AppState, w: Window): Map<string, { date: ISODate; assignee: Assignee }> {
  const H = state.holidays;
  const pieces = rulePieces(state, w.from, w.to);
  const order = (a: Piece, b: Piece) => a.pub.localeCompare(b.pub) || a.clientId.localeCompare(b.clientId) || a.id.localeCompare(b.id);
  const posts = pieces.filter((p) => p.kind === 'post').sort(order);
  const stories = pieces.filter((p) => p.kind === 'story').sort(order);
  const D = w.days.length;
  const result = new Map<string, { date: ISODate; assignee: Assignee }>();

  // Anuncios: 3 por cliente con Meta Ads, en días distintos y antes del lanzamiento
  const ads: { piece: Piece; day: number }[] = [];
  for (const r of metaRules(state)) {
    const before = w.days.filter((d) => d < w.launch);
    const pool = before.length >= 3 ? before : w.days;
    for (let k = 0; k < 3; k++) {
      const idx = w.days.indexOf(pool[Math.floor((k * pool.length) / 3)]);
      ads.push({ piece: { id: `${r.id}-anuncio:${w.id}:${k + 1}`, kind: 'anuncio', pub: w.launch, clientId: r.clientId!, owner: 'ambos', title: `Crear anuncio ${k + 1} de 3 (reel)` }, day: idx });
    }
  }

  // Cupo diario de posts (anuncios incluidos) y de stories: reparto a partes iguales
  const quota = (n: number) => Array.from({ length: D }, (_, i) => Math.floor(((i + 1) * n) / D) - Math.floor((i * n) / D));
  const postQuota = quota(posts.length + ads.length);
  const storyQuota = quota(stories.length);
  const perDay: Piece[][] = Array.from({ length: D }, () => []);
  for (const a of ads) {
    perDay[a.day].push(a.piece);
    postQuota[a.day]--;
  }
  // Si un anuncio dejó un día con cupo negativo, se compensa en el día siguiente con hueco
  for (let i = 0; i < D; i++) {
    while (postQuota[i] < 0) {
      const j = postQuota.findIndex((q, k) => k > i && q > 0);
      if (j < 0) break;
      postQuota[i]++;
      postQuota[j]--;
    }
  }
  let pi = 0;
  for (let i = 0; i < D; i++) for (let k = 0; k < postQuota[i] && pi < posts.length; k++) perDay[i].push(posts[pi++]);
  while (pi < posts.length) perDay[D - 1].push(posts[pi++]);
  const storyDay: Piece[][] = Array.from({ length: D }, () => []);
  let si = 0;
  for (let i = 0; i < D; i++) for (let k = 0; k < storyQuota[i] && si < stories.length; k++) storyDay[i].push(stories[si++]);
  while (si < stories.length) storyDay[D - 1].push(stories[si++]);

  // Mitad para cada uno: Yokai (o clientes de una sola persona) se respetan; el resto se equilibra
  const assign = (list: Piece[][], startWith: number) => {
    let tj = 0;
    let ts = 0;
    list.forEach((day, i) => {
      let j = 0;
      let s = 0;
      for (const p of day) if (p.owner === 'jenni') j++;
        else if (p.owner === 'sergio') s++;
      let turn = (i + startWith) % 2; // alterna quién empieza cada día
      for (const p of day) {
        let who: Assignee;
        if (p.owner === 'jenni' || p.owner === 'sergio') who = p.owner;
        else {
          const jt = tj + j;
          const st = ts + s;
          who = j < s ? 'jenni' : s < j ? 'sergio' : jt < st ? 'jenni' : st < jt ? 'sergio' : turn ? 'sergio' : 'jenni';
          if (who === 'jenni') j++;
          else s++;
          turn = 1 - turn;
        }
        // Nunca después de publicarse: si el reparto se pasa, se adelanta al último laborable posible
        let date = w.days[i];
        if (date > p.pub) date = p.pub < w.days[0] ? w.days[0] : workdayOnOrBefore(p.pub, H);
        result.set(p.id, { date, assignee: who });
      }
      tj += j;
      ts += s;
    });
  };
  assign(perDay, 0);
  assign(storyDay, 1);
  return result;
}

// ---------- Generación ----------

export function generate(state: AppState, from: ISODate, to: ISODate, today = todayISO()): Task[] {
  const out: Task[] = [];
  const clients = new Map(state.clients.filter((c) => !c.archived).map((c) => [c.id, c]));
  const H = state.holidays;
  const days = rangeDays(from, to);
  const windows = windowsTouching(from, to, H);
  // Las piezas se generan hasta el final de lo que cubre la última ventana, para que cada "crear" tenga su pieza
  const pieceTo = windows.reduce((m, w) => (w.to > m ? w.to : m), to);

  // 1) Piezas a subir (stories y posts)
  for (const rule of state.rules) {
    if (!rule.active || (rule.type !== 'story' && rule.type !== 'post')) continue;
    const client = rule.clientId ? clients.get(rule.clientId) : undefined;
    if (!client) continue;
    for (const d of rangeDays(from, pieceTo)) {
      const wd = weekday(d);
      if (!rule.days.includes(wd) || client.closedDays.includes(wd)) continue;
      out.push(pieceTask(rule, client, d));
    }
  }

  // 2a) Piezas anteriores al nuevo sistema (antes del 7 de diciembre): se crean cuanto antes
  for (const p of rulePieces(state, from, addDays(TRANSITION.from, -1))) {
    const next = workdayOnOrAfter(today, H);
    out.push({
      id: `crear:${p.id}`, kind: p.kind === 'story' ? 'story' : 'post', action: 'crear',
      title: p.kind === 'story' ? 'Crear story' : 'Crear post', clientId: p.clientId,
      date: next <= p.pub ? next : today, assignee: p.owner, status: 'pendiente', items: [p.id], ruleId: p.rule?.id,
    });
  }

  // 2b) Tareas de crear, repartidas por ventanas de producción
  for (const w of windows) {
    const alloc = allocateWindow(state, w);
    const plan = rulePieces(state, w.from, w.to);
    for (const p of plan) {
      const a = alloc.get(p.id);
      if (!a || (a.date < from && p.pub < from)) continue;
      out.push({
        id: `crear:${p.id}`,
        kind: p.kind === 'story' ? 'story' : 'post',
        action: 'crear',
        title: p.kind === 'story' ? 'Crear story' : 'Crear post',
        clientId: p.clientId,
        date: a.date < today ? (p.pub >= today ? workdayOnOrAfter(today, H) : a.date) : a.date,
        assignee: a.assignee,
        status: 'pendiente',
        items: [p.id],
        ruleId: p.rule?.id,
      });
    }
    // Anuncios de Meta: crear (3, en días distintos), subir el día de lanzamiento y revisar los miércoles
    for (const r of metaRules(state)) {
      for (let k = 1; k <= 3; k++) {
        const id = `${r.id}-anuncio:${w.id}:${k}`;
        const a = alloc.get(id);
        if (!a || a.date < from) continue;
        out.push({
          id, kind: 'meta_ad', action: 'crear', title: `Crear anuncio ${k} de 3 (reel)`, clientId: r.clientId, date: a.date,
          assignee: a.assignee, status: 'pendiente', ruleId: r.id, note: 'Con el material del último rodaje.',
        });
      }
      const launch = workdayOnOrAfter(w.launch, H);
      if (launch >= from && launch <= to)
        out.push({
          id: `${r.id}-subir:${w.id}`, kind: 'meta_ad', action: 'subir', title: 'Subir los 3 anuncios a Meta Ads', clientId: r.clientId,
          date: launch, assignee: r.assignee, status: 'pendiente', ruleId: r.id,
        });
    }
    // Planificar contenido: primer día de la ventana
    const planRule = state.rules.find((r) => r.type === 'planificar');
    if (planRule?.active && w.days[0] >= from && w.days[0] <= to)
      out.push({
        id: `planificar:${w.id}`, kind: 'planificar', action: null,
        title: `Planificar contenido (${fmtDayMonth(w.from)} – ${fmtDayMonth(w.to)})`,
        date: w.days[0], assignee: planRule.assignee, status: 'pendiente', ruleId: planRule.id,
        note: 'Decidir formatos (reel, carrusel o estático), ideas y, si queréis, cambiar responsables.',
      });
  }

  // 3) Revisión semanal de los anuncios (miércoles), sin tocar la primera semana tras lanzarlos
  for (const r of metaRules(state)) {
    const launches = windowsTouching(addDays(from, -40), to, H).map((w) => workdayOnOrAfter(w.launch, H));
    for (const d of days) {
      if (!r.days.includes(weekday(d)) || !isWorkday(d, H)) continue;
      if (launches.some((l) => d > l && d <= addDays(l, 6))) continue;
      out.push({
        id: `${r.id}-revisar:${d}`, kind: 'meta_ad', action: 'revisar', title: 'Revisar anuncios', clientId: r.clientId, date: d,
        assignee: r.assignee, status: 'pendiente', ruleId: r.id, note: 'Sustituir el que peor funcione por uno igual con otra intro.',
      });
    }
  }

  // 4) Tareas recurrentes creadas a mano
  for (const rule of state.rules) {
    if (!rule.active || rule.type !== 'custom') continue;
    if (rule.clientId && !clients.has(rule.clientId)) continue;
    for (const d of days) {
      if (!rule.days.includes(weekday(d))) continue;
      out.push({
        id: `${rule.id}:${d}`, kind: rule.taskKind ?? 'otra', action: null, title: rule.title, clientId: rule.clientId,
        date: d, time: rule.time, timeMode: rule.time ? rule.timeMode ?? 'a las' : undefined, assignee: rule.assignee,
        status: 'pendiente', note: rule.note, ruleId: rule.id,
      });
    }
  }

  // 5) Viernes por la mañana: proyecto Patri
  const patriRule = state.rules.find((r) => r.type === 'patri');
  const patri = state.projects.find((p) => p.id === patriRule?.projectId);
  if (patriRule?.active && patri?.fridays) {
    for (const d of days) {
      if (weekday(d) !== 5 || isHoliday(d, H)) continue;
      if (patri.endDate && d > patri.endDate) continue;
      out.push({
        id: `patri:${d}`, kind: 'proyecto', action: null, title: 'Proyecto Patri', projectId: patri.id,
        date: d, time: patriRule.time, assignee: 'ambos', status: 'pendiente', block: true, ruleId: patriRule.id,
        note: 'Mañana reservada para los dos.',
      });
    }
  }

  // 6) Campañas de Meta Ads de los planes aprobados (crear los anuncios, lanzarlos, revisarlos cada miércoles y cerrarlos)
  for (const plan of state.plans ?? []) {
    if (plan.status !== 'aprobado' || !plan.ads || !clients.has(plan.clientId)) continue;
    // Si la marca ya tiene sus Meta Ads de cada mes (como Equilibri), las tareas salen de ahí; salvo un plan solo de anuncios
    if (plan.kind !== 'ads' && metaRules(state).some((r) => r.clientId === plan.clientId)) continue;
    const ads = plan.ads;
    const n = Math.max(1, Math.min(12, ads.count ?? 1));
    const launch = workdayOnOrAfter(ads.from ?? plan.startFrom ?? `${plan.month}-01`, H);
    const [yy, mm] = plan.month.split('-').map(Number);
    const end = ads.to ?? `${plan.month}-${String(new Date(yy, mm, 0).getDate()).padStart(2, '0')}`;
    const brief = adsBrief(ads);
    const inRange = (d: ISODate) => d >= from && d <= to;
    // Un anuncio por día laborable, los días antes del lanzamiento (si ya han pasado, cuanto antes)
    const crearDays: ISODate[] = [];
    let d = launch;
    for (let k = 0; k < n; k++) {
      d = workdayOnOrBefore(addDays(d, -1), H);
      crearDays.unshift(d);
    }
    crearDays.forEach((cd, k) => {
      const date = cd < today && launch >= today ? workdayOnOrAfter(today, H) : cd;
      if (!inRange(date)) return;
      out.push({
        id: `ads:${plan.id}:crear:${k + 1}`, kind: 'meta_ad', action: 'crear', title: `Crear anuncio ${k + 1} de ${n}`, clientId: plan.clientId, ruleId: `plan-ads:${plan.id}`,
        date, assignee: 'ambos', status: 'pendiente', note: [brief, ads.promote ? '' : 'Con las piezas del plan que mejor funcionen como anuncio.'].filter(Boolean).join('\n'),
      });
    });
    if (inRange(launch))
      out.push({
        id: `ads:${plan.id}:subir`, kind: 'meta_ad', action: 'subir', title: n > 1 ? `Subir los ${n} anuncios a Meta Ads` : 'Subir el anuncio a Meta Ads', clientId: plan.clientId, ruleId: `plan-ads:${plan.id}`,
        date: launch, assignee: 'ambos', status: 'pendiente', note: brief || undefined,
      });
    for (const day of days) {
      if (weekday(day) !== 3 || !isWorkday(day, H) || day <= addDays(launch, 6) || day >= end) continue;
      out.push({
        id: `ads:${plan.id}:revisar:${day}`, kind: 'meta_ad', action: 'revisar', title: 'Revisar anuncios', clientId: plan.clientId, ruleId: `plan-ads:${plan.id}`, date: day,
        assignee: 'ambos', status: 'pendiente', note: 'Mirar resultados y cambiar el que peor funcione por uno igual con otra intro.',
      });
    }
    const close = workdayOnOrBefore(end, H);
    if (close > launch && inRange(close))
      out.push({
        id: `ads:${plan.id}:fin`, kind: 'meta_ad', action: 'revisar', title: 'Cerrar la campaña y apuntar resultados', clientId: plan.clientId, ruleId: `plan-ads:${plan.id}`,
        date: close, assignee: 'ambos', status: 'pendiente', note: 'Gasto, resultados (mensajes, clics…) y qué anuncio ha ido mejor, para el próximo plan.',
      });
  }

  return out;
}

/** Desde hoy hasta el día 14 del mes subsiguiente (cubre la ventana siguiente entera). */
export function generationRange(today = todayISO()): { from: ISODate; to: ISODate } {
  return { from: today, to: `${monthKey(addMonths(today, 2))}-14` };
}

function hasNotes(notes: Note[] | undefined, id: string) {
  return !!notes?.some((n) => n.taskId === id);
}

function untouched(t: Task, notes?: Note[]): boolean {
  return !t.modified && t.status === 'pendiente' && (t.prep ?? 'pendiente') === 'pendiente' && !hasNotes(notes, t.id);
}

/** Añade lo que falta, retira lo futuro que ya no corresponde y reajusta el reparto de lo no tocado. */
export function syncTasks(state: AppState, today = todayISO()): Record<string, Task> {
  const { from, to } = generationRange(today);
  const fresh = generate(state, from, to, today);
  const freshIds = new Set(fresh.map((t) => t.id));
  const deleted = new Set(state.deleted);
  const tasks: Record<string, Task> = { ...state.tasks };
  let changed = false;

  const gone = (t: Task) => !t.ruleId || freshIds.has(t.id) || !untouched(t, state.notes) ? false : t.date >= today || isLegacyCreate(t);
  // 1) Piezas y tareas sueltas que ya no tocan (p. ej. se cambió una regla): lo futuro sin tocar se retira
  for (const t of Object.values(tasks)) {
    if (t.action === 'crear' && t.items?.length) continue;
    if (gone(t)) {
      delete tasks[t.id];
      changed = true;
    }
  }
  // 2) Una tarea de crear solo se retira si la pieza que prepara ya no existe (antes se borraba
  //    la que tenía fecha posterior a la publicación en cuanto pasaba ese día)
  for (const t of Object.values(tasks)) {
    if (t.action !== 'crear' || !t.items?.length) continue;
    if (t.items.some((id) => tasks[id])) continue;
    if (gone(t)) {
      delete tasks[t.id];
      changed = true;
    }
  }
  // Lo que ya existe no se toca nunca (ni fecha, ni persona, ni título): así se conserva vuestra organización
  // y lo atrasado se queda atrasado, sin pasarlo solo a hoy. Solo se añade lo que falta.
  const added: Task[] = [];
  for (const t of fresh) {
    if (deleted.has(t.id) || tasks[t.id]) continue;
    added.push(t);
  }
  // Las tareas de crear nuevas se colocan según la capacidad de cada día (ver CAPACITY)
  const crears = added.filter((t) => t.action === 'crear' && (t.kind === 'story' || t.kind === 'post') && t.items?.length === 1);
  const others = added.filter((t) => !crears.includes(t));
  for (const t of others) tasks[t.id] = t;
  const pubOf = (t: Task) => tasks[t.items![0]]?.date ?? fresh.find((x) => x.id === t.items![0])?.date ?? t.date;
  if (crears.length) {
    const loads = loadsByDay(tasks);
    for (const t of [...crears].sort((a, b) => pubOf(a).localeCompare(pubOf(b)) || a.id.localeCompare(b.id))) {
      const placed = placeByCapacity(state, loads, t, pubOf(t), today);
      tasks[t.id] = placed;
      addLoad(loads, placed);
    }
  }
  if (added.length) changed = true;
  return changed ? tasks : state.tasks;
}

/**
 * Lo que cabe cada día (lo acordado el 16 dic 2026): packs de historias y posts que se pueden crear.
 * Domingo por la mañana: temporal (hasta que decidáis quitarlo). Viernes: Jenni está con Patri, solo Sergio.
 * Sábado, festivos y vacaciones: nada.
 */
export const CAPACITY: Record<number, { stories: number; posts: number; who: Assignee }> = {
  0: { stories: 4, posts: 2, who: 'ambos' },
  // Lunes a jueves: unos 10 packs (5 cada uno) y unos 4 posts (lo que dijisteis el 23 dic)
  1: { stories: 10, posts: 4, who: 'ambos' },
  2: { stories: 10, posts: 4, who: 'ambos' },
  3: { stories: 10, posts: 4, who: 'ambos' },
  4: { stories: 10, posts: 4, who: 'ambos' },
  5: { stories: 4, posts: 1, who: 'sergio' },
  6: { stories: 0, posts: 0, who: 'ambos' },
};

/** Días de media jornada (solo por la mañana): Nochebuena y Nochevieja. */
const HALF_DAYS = ['12-24', '12-31'];
/** Días sin trabajo aunque no estén en vuestras vacaciones: Navidad y Año Nuevo. */
const OFF_DAYS = ['12-25', '01-01'];

/** Capacidad de un día concreto (0 en festivos; la mitad, por la mañana, el 24 y el 31 de diciembre). */
export function capacityOf(d: ISODate, holidays: Holiday[]): { stories: number; posts: number; who: Assignee } {
  const c = CAPACITY[weekday(d)];
  if (isHoliday(d, holidays) || OFF_DAYS.includes(d.slice(5))) return { ...c, stories: 0, posts: 0 };
  if (HALF_DAYS.includes(d.slice(5)) && c.stories) return { ...c, stories: 4, posts: 2 };
  return c;
}

/** Margen del aviso (0: se avisa en cuanto un día pasa de lo que cabe). */
const OVER_MARGIN = 0;

type Load = { stories: number; posts: number; jenni: number; sergio: number };
const EMPTY: Load = { stories: 0, posts: 0, jenni: 0, sergio: 0 };

/** Suma una tarea de crear a la carga de su día (los anuncios de Meta cuentan como post; las hechas también cuentan). */
function addLoad(loads: Map<ISODate, Load>, t: Task) {
  if (t.action !== 'crear' || t.status === 'omitida') return;
  const k = t.kind === 'story' ? 'stories' : t.kind === 'post' || t.kind === 'meta_ad' ? 'posts' : null;
  if (!k) return;
  const l = { ...(loads.get(t.date) ?? EMPTY) };
  l[k]++;
  if (t.assignee === 'jenni' || t.assignee === 'ambos') l.jenni++;
  if (t.assignee === 'sergio' || t.assignee === 'ambos') l.sergio++;
  loads.set(t.date, l);
}

/** Tareas de crear de cada día, por tipo y persona. */
export function loadsByDay(tasks: Record<string, Task>): Map<ISODate, Load> {
  const loads = new Map<ISODate, Load>();
  for (const t of Object.values(tasks)) addLoad(loads, t);
  return loads;
}

/** Días de [from, to] con más tareas de crear (packs o posts) de las que caben. */
export function overloadedDays(state: AppState, from: ISODate, to: ISODate): { d: ISODate; stories: number; posts: number; cap: { stories: number; posts: number } }[] {
  const loads = loadsByDay(state.tasks);
  const out: { d: ISODate; stories: number; posts: number; cap: { stories: number; posts: number } }[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const l = loads.get(d);
    if (!l) continue;
    const cap = capacityOf(d, state.holidays);
    if (l.stories > cap.stories + OVER_MARGIN || l.posts > cap.posts + OVER_MARGIN) out.push({ d, stories: l.stories, posts: l.posts, cap });
  }
  return out;
}

/**
 * «Repartir lo que sobra»: de cada día que se pasa, saca las tareas de crear que sobran y las lleva
 * al primer día con hueco (desde mañana y siempre antes de que se publique lo que preparan).
 * Solo mueve tareas que no ha tocado nadie: ni hechas, ni cambiadas a mano, ni con notas.
 * Lo vuestro (lo reorganizado, lo movido a mano) no se mueve nunca.
 */
export function spreadOverload(state: AppState, today: ISODate, horizon = 75): { moves: { id: string; from: ISODate; to: ISODate; title: string; clientId?: string }[]; stuck: number } {
  const H = state.holidays;
  const first = addDays(today, 1);
  const end = addDays(today, horizon);
  const tasks = { ...state.tasks };
  const loads = loadsByDay(tasks);
  const moves: { id: string; from: ISODate; to: ISODate; title: string; clientId?: string }[] = [];
  let stuck = 0;
  const kindOf = (t: Task) => (t.kind === 'story' ? 'stories' : t.kind === 'post' || t.kind === 'meta_ad' ? 'posts' : null);
  const pubOf = (t: Task) => (t.items ?? []).map((id) => tasks[id]?.date).filter(Boolean).sort()[0] as ISODate | undefined;
  const bump = (d: ISODate, t: Task, k: 'stories' | 'posts', n: number) => {
    const l = { ...(loads.get(d) ?? EMPTY) };
    l[k] += n;
    if (t.assignee === 'jenni' || t.assignee === 'ambos') l.jenni += n;
    if (t.assignee === 'sergio' || t.assignee === 'ambos') l.sergio += n;
    loads.set(d, l);
  };
  for (let d = first; d <= end; d = addDays(d, 1)) {
    const cap = capacityOf(d, H);
    for (const k of ['stories', 'posts'] as const) {
      let over = (loads.get(d)?.[k] ?? 0) - cap[k];
      if (over <= 0) continue;
      // Las que más margen tienen hasta publicarse, primero
      const movable = Object.values(tasks)
        .filter((t) => t.date === d && t.action === 'crear' && kindOf(t) === k && t.status === 'pendiente' && !t.modified && !t.block && untouched(t, state.notes) && !t.items?.some((id) => tasks[id] && tasks[id].prep !== 'pendiente'))
        .map((t) => ({ t, pub: pubOf(t) }))
        .filter((x) => x.pub && x.pub > d)
        .sort((a, b) => b.pub!.localeCompare(a.pub!));
      for (const { t, pub } of movable) {
        if (over <= 0) break;
        let to: ISODate | undefined;
        for (let x = first; x < pub!; x = addDays(x, 1)) {
          if (x === d) continue;
          const c = capacityOf(x, H);
          if ((loads.get(x)?.[k] ?? 0) >= c[k]) continue;
          if (c.who !== 'ambos' && t.assignee !== c.who) continue; // viernes: solo lo de Sergio
          to = x;
          break;
        }
        if (!to) continue;
        bump(d, t, k, -1);
        bump(to, t, k, 1);
        tasks[t.id] = { ...t, date: to };
        moves.push({ id: t.id, from: d, to, title: t.title, clientId: t.clientId });
        over--;
      }
      if (over > 0) stuck += over;
    }
  }
  return { moves, stuck };
}

/**
 * Coloca una tarea de crear nueva en el primer día (desde mañana) que tenga hueco, siempre antes de que se publique.
 * Nunca toca lo que ya hay. Si no cabe en ningún día, va al que menos se pasa (y Inicio avisará de ese día).
 */
function placeByCapacity(state: AppState, loads: Map<ISODate, Load>, t: Task, pub: ISODate, today: ISODate): Task {
  const H = state.holidays;
  const kind = t.kind === 'story' ? 'stories' : 'posts';
  const owner = state.clients.find((c) => c.id === t.clientId)?.owner;
  const solo = owner === 'jenni' || owner === 'sergio' ? owner : undefined;
  const first = addDays(today, 1);
  const last = addDays(pub, -1);
  if (last < first) return { ...t, date: pub >= today ? today : t.date };
  let best: { d: ISODate; over: number } | undefined;
  for (let d = first; d <= last; d = addDays(d, 1)) {
    const cap = capacityOf(d, H);
    if (!cap[kind]) continue;
    if (solo && cap.who !== 'ambos' && cap.who !== solo) continue; // p. ej. Yokai (solo Jenni) no va en viernes
    const load = loads.get(d) ?? EMPTY;
    const who: Assignee = solo ?? (cap.who !== 'ambos' ? cap.who : load.jenni <= load.sergio ? 'jenni' : 'sergio');
    if (load[kind] < cap[kind]) return { ...t, date: d, assignee: who };
    const over = load[kind] - cap[kind];
    if (!best || over < best.over) best = { d, over };
  }
  if (!best) return { ...t, date: last >= today ? last : today };
  const load = loads.get(best.d) ?? EMPTY;
  const cap = capacityOf(best.d, H);
  return { ...t, date: best.d, assignee: solo ?? (cap.who !== 'ambos' ? cap.who : load.jenni <= load.sergio ? 'jenni' : 'sergio') };
}

/** Tareas de crear del sistema anterior (lotes semanales, planificar mensual, anuncios mensuales). */
function isLegacyCreate(t: Task): boolean {
  return t.id.startsWith('crear-stories:') || /^planificar:\d{4}-\d{2}$/.test(t.id) || /-crear:\d{4}-\d{2}$/.test(t.id) || /-subir:\d{4}-\d{2}$/.test(t.id);
}

/** Para publicaciones añadidas a mano: el día de su ventana con menos producción. */
export function manualCreationDate(state: AppState, pub: ISODate, today: ISODate): ISODate {
  const H = state.holidays;
  const w = windowFor(pub, H);
  const candidates = (w ? w.days : [workdayOnOrBefore(addDays(pub, -2), H)]).filter((d) => d >= today && d <= pub);
  if (!candidates.length) return pub < today ? today : workdayOnOrAfter(today, H) <= pub ? workdayOnOrAfter(today, H) : today;
  const load = (d: ISODate) => Object.values(state.tasks).filter((t) => t.action === 'crear' && t.date === d).length;
  return candidates.reduce((a, b) => (load(b) < load(a) ? b : a));
}

// ---------- Migración de reglas (diciembre 2026) ----------

/**
 * Pasa las reglas antiguas (stories diarias) a 3 stories por semana y cliente.
 * Es idempotente: solo actúa si aún existen las reglas antiguas de Sabor a Colombia.
 */
export function migrateRules(rules: Rule[]): Rule[] {
  if (!rules.some((r) => r.id === 'sabor-desayuno' || r.id === 'sabor-comida')) return rules;
  const days: Record<string, number[]> = {
    'cantons-story': [2, 4, 6],
    'sultan-story': [2, 0],
    'sultan-cuscus': [5],
    'equilibri-story': [1, 3, 5],
    'yokai-story': [3, 5, 6],
  };
  const next = rules
    .filter((r) => r.id !== 'sabor-desayuno' && r.id !== 'sabor-comida')
    .map((r) => (days[r.id] ? { ...r, days: days[r.id] } : r));
  if (!next.some((r) => r.id === 'sabor-story'))
    next.push({ id: 'sabor-story', type: 'story', clientId: 'sabor', title: 'Story', days: [1, 3, 6], assignee: 'ambos', active: true });
  return next.sort((a, b) => a.id.localeCompare(b.id));
}
