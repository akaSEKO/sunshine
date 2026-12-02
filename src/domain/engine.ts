// Motor de reglas: convierte las reglas de cada cliente en tareas concretas.
// Cada tarea generada tiene un id determinista (regla + fecha), así nunca se duplica.
// Lo editado a mano (modified) o ya trabajado no se toca al regenerar.

import type { AppState, Client, Holiday, Rule, Task } from './types';
import {
  ISODate,
  addDays,
  addMonths,
  endOfMonth,
  fmtDayMonth,
  monthKey,
  monthName,
  fromISO,
  rangeDays,
  startOfMonth,
  startOfWeek,
  todayISO,
  weekday,
} from './dates';

export function isHoliday(d: ISODate, holidays: Holiday[]): Holiday | undefined {
  return holidays.find((h) => d >= h.from && d <= h.to);
}

/** Días de producción: lunes a jueves no festivos (viernes = Patri). */
export function isWorkday(d: ISODate, holidays: Holiday[]): boolean {
  const wd = weekday(d);
  return wd >= 1 && wd <= 4 && !isHoliday(d, holidays);
}

function workdayOnOrBefore(d: ISODate, holidays: Holiday[]): ISODate {
  let x = d;
  for (let i = 0; i < 60 && !isWorkday(x, holidays); i++) x = addDays(x, -1);
  return x;
}

function workdayOnOrAfter(d: ISODate, holidays: Holiday[]): ISODate {
  let x = d;
  for (let i = 0; i < 60 && !isWorkday(x, holidays); i++) x = addDays(x, 1);
  return x;
}

/**
 * Fecha de creación de una pieza que se sube en `pub`:
 * semanas 1-2 del mes de publicación (1ª mitad del mes → semana 1, 2ª mitad → semana 2),
 * en el día de producción del cliente, con al menos 2 días de margen y nunca antes de hoy.
 */
export function creationDate(client: Client, pub: ISODate, holidays: Holiday[], today: ISODate): ISODate {
  const m = startOfMonth(pub);
  const second = fromISO(pub).getDate() > 15;
  const winStart = addDays(m, second ? 7 : 0);
  let slot = winStart;
  for (let i = 0; i < 7; i++) {
    const d = addDays(winStart, i);
    if (weekday(d) === client.productionDay) {
      slot = d;
      break;
    }
  }
  slot = workdayOnOrAfter(slot, holidays);
  const deadline = workdayOnOrBefore(addDays(pub, -2), holidays);
  let date = slot < deadline ? slot : deadline;
  if (date < today) date = isWorkday(today, holidays) ? today : workdayOnOrAfter(today, holidays);
  if (date > pub) date = today;
  return date;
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

export function generate(state: AppState, from: ISODate, to: ISODate, today = todayISO()): Task[] {
  const out: Task[] = [];
  const clients = new Map(state.clients.filter((c) => !c.archived).map((c) => [c.id, c]));
  const days = rangeDays(from, to);
  const H = state.holidays;

  // 1) Piezas: stories y posts (tarea "subir")
  const storyByClientWeek = new Map<string, ISODate[]>();
  for (const rule of state.rules) {
    if (!rule.active || (rule.type !== 'story' && rule.type !== 'post')) continue;
    const client = rule.clientId ? clients.get(rule.clientId) : undefined;
    if (!client) continue;
    for (const d of days) {
      const wd = weekday(d);
      if (!rule.days.includes(wd) || client.closedDays.includes(wd)) continue;
      const t = pieceTask(rule, client, d);
      out.push(t);
      const owner = client.owner === 'ambos' ? 'ambos' : client.owner;
      if (rule.type === 'post') {
        out.push({
          id: `crear:${t.id}`,
          kind: 'post',
          action: 'crear',
          title: 'Crear post',
          clientId: client.id,
          date: creationDate(client, d, H, today),
          assignee: owner,
          status: 'pendiente',
          items: [t.id],
          ruleId: rule.id,
        });
      } else {
        const key = `${client.id}|${startOfWeek(d)}`;
        const list = storyByClientWeek.get(key) ?? [];
        list.push(d);
        storyByClientWeek.set(key, list);
      }
    }
  }

  // 2) Lotes "crear stories" por cliente y semana
  for (const [key, list] of storyByClientWeek) {
    const [clientId, week] = key.split('|');
    const client = clients.get(clientId)!;
    const first = list.sort()[0];
    out.push({
      id: `crear-stories:${clientId}:${week}`,
      kind: 'story',
      action: 'crear',
      title: `Crear stories · semana ${fmtDayMonth(week)}–${fmtDayMonth(addDays(week, 6))}`,
      clientId,
      date: creationDate(client, first, H, today),
      assignee: client.owner === 'ambos' ? 'ambos' : client.owner,
      status: 'pendiente',
      scope: { from: week, to: addDays(week, 6) },
      ruleId: `stories-${clientId}`,
    });
  }

  // 3) Planificar contenido: primer día de producción de cada mes
  const planRule = state.rules.find((r) => r.type === 'planificar');
  const months = new Set(days.map(monthKey));
  if (planRule?.active) {
    for (const mk of months) {
      const d = workdayOnOrAfter(`${mk}-01`, H);
      if (d < from || d > to) continue;
      out.push({
        id: `planificar:${mk}`,
        kind: 'planificar',
        action: null,
        title: `Planificar contenido de ${monthName(Number(mk.slice(5)) - 1)}`,
        date: d,
        assignee: planRule.assignee,
        status: 'pendiente',
        note: 'Decidir formatos (reel, carrusel o estático), responsables e ideas de cada post del mes.',
        ruleId: planRule.id,
      });
    }
  }

  // 4) Meta Ads (Equilibri): crear y subir en la semana 2, revisión los miércoles
  for (const rule of state.rules) {
    if (!rule.active || rule.type !== 'meta_ads') continue;
    const client = rule.clientId ? clients.get(rule.clientId) : undefined;
    if (!client) continue;
    const launches: ISODate[] = [];
    const scanMonths = new Set([monthKey(addMonths(from, -1)), ...months]);
    for (const mk of scanMonths) {
      let mon = `${mk}-08`;
      while (weekday(mon) !== 1) mon = addDays(mon, 1);
      const crear = workdayOnOrAfter(mon, H);
      const subir = workdayOnOrAfter(addDays(mon, 3), H);
      launches.push(subir);
      if (crear >= from && crear <= to)
        out.push({
          id: `${rule.id}-crear:${mk}`, kind: 'meta_ad', action: 'crear', title: 'Crear 3 anuncios estilo reel',
          clientId: client.id, date: crear, assignee: rule.assignee, status: 'pendiente', ruleId: rule.id,
          note: 'Con el material del rodaje del mes anterior.',
        });
      if (subir >= from && subir <= to)
        out.push({
          id: `${rule.id}-subir:${mk}`, kind: 'meta_ad', action: 'subir', title: 'Subir los 3 anuncios a Meta Ads',
          clientId: client.id, date: subir, assignee: rule.assignee, status: 'pendiente', ruleId: rule.id,
        });
    }
    for (const d of days) {
      if (!rule.days.includes(weekday(d)) || !isWorkday(d, H)) continue;
      if (launches.some((l) => d > l && d <= addDays(l, 6))) continue; // primera semana sin tocar
      out.push({
        id: `${rule.id}-revisar:${d}`, kind: 'meta_ad', action: 'revisar', title: 'Revisar anuncios',
        clientId: client.id, date: d, assignee: rule.assignee, status: 'pendiente', ruleId: rule.id,
        note: 'Sustituir el que peor funcione por uno igual con otra intro.',
      });
    }
  }

  // 5) Tareas recurrentes creadas a mano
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

  // 6) Viernes por la mañana: proyecto Patri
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

  return out;
}

export function generationRange(today = todayISO()): { from: ISODate; to: ISODate } {
  return { from: today, to: endOfMonth(addMonths(today, 1)) };
}

function untouched(t: Task): boolean {
  return !t.modified && t.status === 'pendiente' && (t.prep ?? 'pendiente') === 'pendiente';
}

/** Añade lo que falta y retira lo futuro que ya no corresponde (regla desactivada o cambiada). */
export function syncTasks(state: AppState, today = todayISO()): Record<string, Task> {
  const { from, to } = generationRange(today);
  const fresh = generate(state, from, to, today);
  const freshIds = new Set(fresh.map((t) => t.id));
  const deleted = new Set(state.deleted);
  const tasks: Record<string, Task> = { ...state.tasks };
  let changed = false;

  for (const t of Object.values(tasks)) {
    if (t.ruleId && t.date >= today && !freshIds.has(t.id) && untouched(t)) {
      delete tasks[t.id];
      changed = true;
    }
  }
  for (const t of fresh) {
    const existing = tasks[t.id];
    if (deleted.has(t.id)) continue;
    if (!existing) {
      tasks[t.id] = t;
      changed = true;
    } else if (untouched(existing) && existing.date >= today && existing.date !== t.date && existing.action === 'crear') {
      tasks[t.id] = { ...existing, date: t.date };
      changed = true;
    }
  }
  return changed ? tasks : state.tasks;
}
