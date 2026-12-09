// Planificador de avisos: función pura que, dada la hora local y los datos,
// devuelve qué notificaciones tocan ahora. El Worker la ejecuta cada 15 minutos
// y un registro (notification_log) evita enviar dos veces la misma.

import type { AppState, Task, UserId } from '../src/domain/types';
import {
  forUser, isBatch, isDone, isPiece, itemsOf, kindLabel, overdue, pieceState, taskLabel,
} from '../src/domain/selectors';
import { addDays, capitalize, diffDays, endOfMonth, fmtDayMonth, fmtMonthYear, startOfMonth, startOfWeek, weekday } from '../src/domain/dates';
import { isHoliday } from '../src/domain/engine';
import { dayDone, monthDone, poemOfWeek, weekDone } from './messages';
import { poemText, shortPoems } from '../src/domain/poems';
import { BIRTHDAYS } from '../src/domain/birthdays';
import { eur, feeStatus, renewingOn } from '../src/domain/finance';
import type { Fee, RoutineBlock } from '../src/domain/types';

import { CATEGORIES, type Category, type Prefs } from '../src/domain/notifications';
export { CATEGORIES, type Category, type Prefs };



export interface Notif {
  key: string; // idempotencia
  to: UserId[];
  category: Category;
  title: string;
  body: string;
  url: string;
  tag?: string;
}

export interface PlanInput {
  date: string; // hoy (Europe/Madrid)
  minutes: number; // minutos desde medianoche
  state: AppState;
  users: UserId[];
  prefs: Record<string, Prefs>;
  now: number; // epoch ms
}

const NAME: Record<UserId, string> = { jenni: 'Jenni', sergio: 'Sergio' };
const hm = (s: string) => {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + (m || 0);
};
const WINDOW = 45; // minutos de margen por si el cron se retrasa
const due = (minutes: number, at: number) => minutes >= at && minutes < at + WINDOW;
const pl = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const taskUrl = (id: string) => `/#tarea-${encodeURIComponent(id)}`;
const covered = (t: Task) => ['programada', 'subida', 'omitida'].includes(pieceState(t));

function isoWeekIndex(date: string) {
  return Math.floor(new Date(startOfWeek(date) + 'T12:00:00Z').getTime() / (7 * 86400000));
}

export function plan(input: PlanInput): Notif[] {
  const { date: today, minutes, state, users, now } = input;
  const out: Notif[] = [];
  const all = Object.values(state.tasks);
  const want = (u: UserId, c: Category) => input.prefs[u]?.[c] !== false;
  const push = (n: Omit<Notif, 'to'> & { to: UserId[] }) => {
    const to = n.to.filter((u) => want(u, n.category));
    if (to.length) out.push({ ...n, to });
  };
  const client = (id?: string) => state.clients.find((c) => c.id === id)?.name ?? '';
  const work = (t: Task) => !isPiece(t) && !t.block;
  const wd = weekday(today);
  const weekFrom = startOfWeek(today);
  const weekTo = addDays(weekFrom, 6);
  const hol = isHoliday(today, state.holidays);

  // ---------- Poema del día (8:30): de la poesía de Alejandra Pizarnik si está en la biblioteca ----------
  if (due(minutes, hm('08:30'))) {
    const day = Math.floor(new Date(today + 'T12:00:00Z').getTime() / 86400000);
    const short = shortPoems(state.library ?? []);
    if (short.length) {
      const p = short[((day * 37) % short.length + short.length) % short.length];
      push({ key: `poema:${today}`, to: users, category: 'poema', title: `${p.title.charAt(0) + p.title.slice(1).toLowerCase()} · ${p.author}`, body: poemText(p), url: '/#inicio', tag: 'poema' });
    } else {
      push({ key: `poema:${today}`, to: users, category: 'poema', title: 'Poema del día ☀️', body: poemOfWeek(day), url: '/#inicio', tag: 'poema' });
    }
  }

  // ---------- Cumpleaños (9:00) ----------
  const md = today.slice(5);
  if (due(minutes, hm('09:00'))) {
    for (const b of BIRTHDAYS) {
      if (b.md !== md) continue;
      for (const u of users) {
        const mine = b.who === u;
        push({
          key: `cumple:${today}:${b.key}:${u}`, to: [u], category: 'felicitaciones',
          title: mine ? `¡Feliz cumpleaños, ${NAME[u]}! 🎂` : b.who ? `Hoy es el cumple de ${NAME[b.who]} 🎂` : `¡Feliz cumpleaños, ${b.name}! 🎂`,
          body: mine ? 'Que hoy todo te salga bonito. Sunshine te ha preparado una sorpresa: abre la app ☀️' : b.who ? `No te olvides de felicitar a ${NAME[b.who]} 💛` : b.text,
          url: '/#inicio', tag: `cumple-${b.key}`,
        });
      }
    }
  }

  // ---------- Resumen de la mañana (8:00) ----------
  if (due(minutes, hm('08:00'))) {
    const late = overdue(state, today);
    const piecesToday = all.filter((t) => isPiece(t) && t.date === today && !covered(t));
    const stories = piecesToday.filter((t) => t.kind === 'story').length;
    const posts = piecesToday.filter((t) => t.kind === 'post').length;
    for (const u of users) {
      const mine = all.filter((t) => work(t) && t.date === today && forUser(t, u) && !isDone(state, t));
      const lateMine = late.filter((t) => work(t) && forUser(t, u));
      const special = all.filter((t) => t.date === today && forUser(t, u) && (t.block || t.kind === 'rodaje' || t.kind === 'reunion' || t.kind === 'planificar'));
      const lines: string[] = [];
      if (mine.length) lines.push(`Hoy: ${pl(mine.length, 'tarea', 'tareas')}${mine.some((t) => isBatch(t)) ? ' de producción' : ''}.`);
      if (stories || posts) lines.push(`Por programar o subir: ${[stories && pl(stories, 'story', 'stories'), posts && pl(posts, 'post', 'posts')].filter(Boolean).join(' y ')}.`);
      if (lateMine.length) lines.push(`Atrasadas: ${lateMine.length}.`);
      for (const t of special) lines.push(`${t.block ? 'Toca' : 'Hoy'}: ${t.title}${t.time ? ` (${t.time})` : ''}.`);
      if (wd === 1) {
        const weekWork = all.filter((t) => work(t) && t.date >= weekFrom && t.date <= weekTo && forUser(t, u) && !isDone(state, t)).length;
        const weekPieces = all.filter((t) => isPiece(t) && t.date >= weekFrom && t.date <= weekTo && !covered(t)).length;
        lines.push(`Esta semana: ${pl(weekWork, 'tarea', 'tareas')} y ${pl(weekPieces, 'pieza', 'piezas')} por preparar.`);
      }
      if (hol) lines.unshift(`${hol.label}: hoy no hay producción.`);
      if (!lines.length) continue;
      push({ key: `resumen:${today}:${u}`, to: [u], category: 'resumen', title: `Buenos días, ${NAME[u]} ☀️`, body: lines.join('\n'), url: '/#inicio', tag: `resumen-${u}` });
    }
  }

  // ---------- Recordatorios con hora ----------
  for (const t of all) {
    if (t.date !== today || !t.time || t.status === 'omitida' || isDone(state, t)) continue;
    const meeting = t.kind === 'rodaje' || t.kind === 'reunion';
    const at = hm(t.time) - (meeting ? 60 : t.timeMode === 'antes' ? 30 : 0);
    if (!(minutes >= at && minutes < at + 30)) continue;
    const to = users.filter((u) => forUser(t, u));
    const name = client(t.clientId);
    if (meeting) {
      push({ key: `hora:${t.id}`, to, category: 'rodajes', title: `${t.kind === 'rodaje' ? '🎬 Rodaje' : '🗓️ Reunión'} a las ${t.time}`, body: [t.title, name, t.note].filter(Boolean).join(' · '), url: taskUrl(t.id) });
    } else {
      const what = isPiece(t) ? `${t.title}${pieceState(t) === 'sin-programar' ? ' · hecha, falta programar' : ' · sin subir todavía'}` : t.title;
      push({
        key: `hora:${t.id}`, to, category: 'recordatorios',
        title: `⏰ ${name ? name + ': ' : ''}${t.timeMode === 'antes' ? `antes de las ${t.time}` : `son las ${t.time}`}`,
        body: what, url: taskUrl(t.id),
      });
    }
  }

  // ---------- Noche (21:00): stories de hoy sin marcar ----------
  if (due(minutes, hm('21:00'))) {
    const open = all.filter((t) => t.kind === 'story' && t.action === 'subir' && t.date === today && t.status === 'pendiente' && t.prep !== 'programada');
    if (open.length) {
      const names = [...new Set(open.map((t) => client(t.clientId)))].join(', ');
      push({ key: `noche:${today}`, to: users, category: 'recordatorios', title: `${open.length === 1 ? 'Queda' : 'Quedan'} ${pl(open.length, 'story', 'stories')} de hoy sin marcar`, body: `${names}. Marca Subido o ✕ si hoy no tocaba.`, url: '/#inicio' });
    }
  }

  // ---------- Mañana (19:00) ----------
  if (due(minutes, hm('19:00'))) {
    const tomorrow = addDays(today, 1);
    const pieces = all.filter((t) => isPiece(t) && t.date === tomorrow && t.status === 'pendiente');
    const unscheduled = pieces.filter((t) => t.prep === 'hecha').length;
    const uncreated = pieces.filter((t) => t.prep === 'pendiente').length;
    const meets = all.filter((t) => t.date === tomorrow && (t.kind === 'rodaje' || t.kind === 'reunion'));
    const lines: string[] = [];
    if (unscheduled) lines.push(`${pl(unscheduled, 'pieza hecha', 'piezas hechas')} sin programar en Metricool.`);
    if (uncreated) lines.push(`${pl(uncreated, 'pieza', 'piezas')} todavía sin crear.`);
    for (const m of meets) lines.push(`${m.kind === 'rodaje' ? 'Rodaje' : 'Reunión'}: ${m.title}${m.time ? ` a las ${m.time}` : ''}.`);
    if (weekday(tomorrow) === 5 && all.some((t) => t.date === tomorrow && t.block)) lines.push('Mañana por la mañana: proyecto Patri.');
    if (lines.length) push({ key: `manana:${today}`, to: users, category: 'manana', title: 'Para mañana', body: lines.join('\n'), url: '/#calendario' });
  }

  // ---------- Jueves 18:00: lo que falta de la semana ----------
  if (wd === 4 && due(minutes, hm('18:00'))) {
    for (const u of users) {
      const left = all.filter((t) => work(t) && t.date >= weekFrom && t.date <= weekTo && forUser(t, u) && !isDone(state, t));
      if (!left.length) continue;
      const names = left.slice(0, 3).map((t) => (isBatch(t) ? `${kindLabel(t)} ${client(t.clientId)}` : t.title)).join(', ');
      push({ key: `semana-pend:${weekFrom}:${u}`, to: [u], category: 'semanal', title: `${left.length === 1 ? 'Queda' : 'Quedan'} ${pl(left.length, 'tarea', 'tareas')} esta semana`, body: `${names}${left.length > 3 ? '…' : ''}\nHoy es el último día de producción antes del viernes.`, url: `/#tareas-${u}` });
    }
  }

  // ---------- Antes de vacaciones y festivos (10:00, 3 días antes) ----------
  if (due(minutes, hm('10:00'))) {
    for (const h of state.holidays) {
      const d = diffDays(h.from, today);
      if (d < 1 || d > 3) continue;
      const pieces = all.filter((t) => isPiece(t) && t.date >= h.from && t.date <= h.to && t.status !== 'omitida');
      const left = pieces.filter((t) => t.prep !== 'programada' && t.status !== 'hecha').length;
      if (!left) continue;
      push({ key: `vac:${h.id}:${today}`, to: users, category: 'vacaciones', title: `${h.label} en ${pl(d, 'día', 'días')}`, body: `Faltan ${pl(left, 'pieza', 'piezas')} por programar de ${fmtDayMonth(h.from)} a ${fmtDayMonth(h.to)}.`, url: '/#calendario' });
    }
  }

  // ---------- Compañero: tareas completadas hace poco ----------
  const recent = (iso?: string) => !!iso && now - Date.parse(iso) < 20 * 60000 && now - Date.parse(iso) >= 0;
  const finishedBy = new Map<UserId, Task[]>();
  for (const t of all) {
    if (!work(t) || !isDone(state, t) || t.status === 'omitida') continue;
    let at = t.completedAt;
    let by = t.completedBy;
    if (isBatch(t) && !t.completedAt) {
      const its = itemsOf(state, t).filter((x) => x.completedAt);
      if (!its.length) continue;
      const last = its.reduce((a, b) => (String(a.completedAt) > String(b.completedAt) ? a : b));
      at = last.completedAt;
      by = last.completedBy;
    }
    if (!by || !recent(at)) continue;
    finishedBy.set(by, [...(finishedBy.get(by) ?? []), t]);
  }
  for (const [by, list] of finishedBy) {
    const to = users.filter((u) => u !== by);
    // Un aviso por tarea (clave propia); el Worker los agrupa en una sola notificación por persona.
    for (const t of list)
      push({ key: `companero:${t.id}`, to, category: 'companero', title: `${NAME[by]} ha completado`, body: taskLabel(state, t), url: taskUrl(t.id) });
  }

  // ---------- Felicitaciones ----------
  if (minutes >= hm('12:00')) {
    const piecesToday = all.filter((t) => isPiece(t) && t.date === today);
    const piecesOk = piecesToday.every(covered);
    for (const u of users) {
      const mine = all.filter((t) => work(t) && t.date === today && forUser(t, u));
      if (!mine.length || !piecesOk || !mine.every((t) => isDone(state, t))) continue;
      const m = dayDone(NAME[u], mine.length, isoWeekIndex(today) * 7 + wd + (u === 'jenni' ? 0 : 3));
      push({ key: `dia:${today}:${u}`, to: [u], category: 'felicitaciones', ...m, url: '/#inicio' });
    }
  }
  const periodDone = (from: string, to: string) => {
    const list = all.filter((t) => t.date >= from && t.date <= to);
    const w = list.filter(work);
    const p = list.filter(isPiece);
    if (!w.length && !p.length) return null;
    if (!w.every((t) => isDone(state, t)) || !p.every(covered)) return null;
    return {
      pieces: p.filter((t) => t.status !== 'omitida').length,
      jenni: list.filter((t) => t.completedBy === 'jenni').length,
      sergio: list.filter((t) => t.completedBy === 'sergio').length,
    };
  };
  const ws = periodDone(weekFrom, weekTo);
  if (ws) push({ key: `semana:${weekFrom}`, to: users, category: 'felicitaciones', ...weekDone(ws, isoWeekIndex(today)), url: '/#inicio' });
  // Domingo 20:30: resumen de la semana si no se ha cerrado del todo
  if (wd === 0 && due(minutes, hm('20:30')) && !ws) {
    const list = all.filter((t) => t.date >= weekFrom && t.date <= weekTo);
    const p = list.filter((t) => isPiece(t) && t.status !== 'omitida');
    const ok = p.filter((t) => t.status === 'hecha' || t.prep === 'programada').length;
    const w = list.filter(work);
    const wOk = w.filter((t) => isDone(state, t)).length;
    if (p.length || w.length) {
      const pct = Math.round(((ok + wOk) / Math.max(1, p.length + w.length)) * 100);
      push({
        key: `recap:${weekFrom}`, to: users, category: 'semanal',
        title: pct >= 90 ? `Semana casi redonda: ${pct}% 🌤️` : `Resumen de la semana: ${pct}%`,
        body: `${ok} de ${p.length} piezas listas y ${wOk} de ${w.length} tareas hechas. Jenni marcó ${list.filter((t) => t.completedBy === 'jenni').length} y Sergio ${list.filter((t) => t.completedBy === 'sergio').length}.`,
        url: '/#calendario',
      });
    }
  }
  const mFrom = startOfMonth(today);
  const ms = periodDone(mFrom, endOfMonth(today));
  if (ms) push({ key: `mes:${mFrom.slice(0, 7)}`, to: users, category: 'felicitaciones', ...monthDone(capitalize(fmtMonthYear(today)), ms), url: '/#inicio' });

  // ---------- Rutina personal (Journal) ----------
  for (const b of state.personal ?? []) {
    if (b.kind !== 'bloque') continue;
    const r = b as RoutineBlock;
    if (!r.notify || !r.start || !r.days.includes(wd) || !users.includes(r.owner)) continue;
    const at = hm(r.start) - (r.before || 0);
    if (!(minutes >= at - 4 && minutes < at + 20)) continue;
    push({
      key: `rutina:${r.id}:${today}`, to: [r.owner], category: 'rutina',
      title: `${r.before ? `En ${r.before} min` : 'Ahora'}: ${r.title}`,
      body: `${r.start}${r.end ? ` – ${r.end}` : ''} · tu rutina de hoy`,
      url: '/#journal', tag: `rutina-${r.id}`,
    });
  }

  // ---------- Cobros y renovaciones (10:00) ----------
  if (due(minutes, hm('10:00'))) {
    const fin = state.finance ?? [];
    const lines: string[] = [];
    for (const f of fin) {
      if (f.kind !== 'tarifa' || !(f as Fee).active) continue;
      const st = feeStatus(f as Fee, fin, today);
      // El día del vencimiento y luego cada lunes mientras siga pendiente
      if (st.pending && (st.daysLate === 0 || wd === 1)) lines.push(`${client(f.clientId) || 'Cliente'}: ${eur(f.amount)}${st.daysLate ? ` · hace ${pl(st.daysLate, 'día', 'días')}` : ' · vence hoy'}`);
    }
    if (lines.length)
      push({ key: `cobros:${today}`, to: users, category: 'cobros', title: `💶 ${lines.length === 1 ? 'Cobro pendiente' : `${lines.length} cobros pendientes`}`, body: lines.slice(0, 5).join('\n'), url: '/#cobros' });
    const renew = renewingOn(fin, addDays(today, 1));
    if (renew.length)
      push({ key: `gastos:${today}`, to: users, category: 'cobros', title: 'Mañana se renueva', body: renew.map((e) => `${e.name}: ${eur(e.amount)}`).join('\n'), url: '/#cobros' });
  }

  return out;
}
