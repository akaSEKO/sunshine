import type { AppState, Assignee, Note, Task, UserId } from './types';
import { ISODate, addDays, endOfMonth, fmtShort, startOfMonth, startOfWeek, weekday } from './dates';

export const isPiece = (t: Task) => t.action === 'subir' && (t.kind === 'story' || t.kind === 'post');
export const isBatch = (t: Task) => t.action === 'crear' && (t.kind === 'story' || t.kind === 'post');

/** Piezas que prepara una tarea "crear". */
export function itemsOf(state: AppState, t: Task): Task[] {
  if (t.scope) {
    return Object.values(state.tasks)
      .filter((x) => x.kind === 'story' && x.action === 'subir' && x.clientId === t.clientId && x.date >= t.scope!.from && x.date <= t.scope!.to)
      .sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')));
  }
  return (t.items ?? []).map((id) => state.tasks[id]).filter(Boolean);
}

export function batchProgress(state: AppState, t: Task) {
  const items = itemsOf(state, t).filter((x) => x.status !== 'omitida');
  const done = items.filter((x) => x.status === 'hecha' || x.prep !== 'pendiente').length;
  const programmed = items.filter((x) => x.status === 'hecha' || x.prep === 'programada').length;
  return { total: items.length, done, programmed };
}

export type PieceState = 'omitida' | 'subida' | 'programada' | 'sin-programar' | 'sin-crear';

export function pieceState(t: Task): PieceState {
  if (t.status === 'omitida') return 'omitida';
  if (t.status === 'hecha') return 'subida';
  if (t.prep === 'programada') return 'programada';
  if (t.prep === 'hecha') return 'sin-programar';
  return 'sin-crear';
}

export function isDone(state: AppState, t: Task): boolean {
  if (t.status !== 'pendiente') return true;
  if (isPiece(t)) return t.prep === 'programada';
  if (isBatch(t)) {
    const p = batchProgress(state, t);
    return p.total === 0 || p.done === p.total;
  }
  return false;
}

/** ¿Se arrastra al día siguiente si no se completa? Las stories y los bloques de Patri no. */
export function carriesOver(t: Task): boolean {
  if (t.block) return false;
  if (t.kind === 'story' && t.action === 'subir') return false;
  return true;
}

export const forUser = (t: Task, u: UserId | 'todas') => u === 'todas' || t.assignee === u || t.assignee === 'ambos';

export function overdue(state: AppState, today: ISODate): Task[] {
  return Object.values(state.tasks)
    .filter((t) => t.date < today && carriesOver(t) && !isDone(state, t))
    .sort(byDate);
}

/** Stories de días pasados sin ✓ ni ✕ → "No subida". */
/**
 * ¿Está programada? Marcada como «Programado», o con su ficha programada en Metricool desde Sunshine
 * (antes el aviso de «sin programar» no miraba Metricool y salían piezas que sí estaban programadas).
 */
export function isScheduled(state: AppState, t: Task): boolean {
  if (t.prep === 'programada') return true;
  const card = state.posts[t.id];
  return !!card?.metricool?.ok || card?.state === 'Programado' || card?.state === 'Publicado';
}

export function missedStories(state: AppState, today: ISODate, sinceDays = 7): Task[] {
  const since = addDays(today, -sinceDays);
  return Object.values(state.tasks)
    .filter((t) => t.kind === 'story' && t.action === 'subir' && t.date < today && t.date >= since && t.status === 'pendiente' && !isScheduled(state, t))
    .sort(byDate);
}

export function madeNotScheduled(state: AppState, today: ISODate): Task[] {
  return Object.values(state.tasks)
    .filter((t) => isPiece(t) && t.date >= today && t.status === 'pendiente' && t.prep === 'hecha' && !isScheduled(state, t))
    .sort(byDate);
}

export function byDate(a: Task, b: Task) {
  return (a.date + (a.time ?? '99') + a.title).localeCompare(b.date + (b.time ?? '99') + b.title);
}

const ORDER: Record<string, number> = { planificar: 0, proyecto: 1, rodaje: 2, reunion: 3, meta_ad: 4, post: 5, story: 6, otra: 7 };
export function byKind(a: Task, b: Task) {
  return (ORDER[a.kind] ?? 9) - (ORDER[b.kind] ?? 9) || byDate(a, b);
}

/** Día en que se sube lo que hace una tarea: «crear» va con la pieza más cercana que crea; el resto, su propio día. */
export function publishDate(state: AppState, t: Task): ISODate {
  if (t.action === 'crear' && t.items?.length) {
    const ds = t.items.map((id) => state.tasks[id]?.date).filter(Boolean).sort() as ISODate[];
    if (ds.length) return ds[0];
  }
  if (t.action === 'crear' && t.scope) return t.scope.from;
  return t.date;
}

/** Orden de las listas de tareas: por el día en que se sube (lo más cercano primero), sin agrupar por marca. */
export const byPublish = (state: AppState) => (a: Task, b: Task) =>
  publishDate(state, a).localeCompare(publishDate(state, b)) || (a.time ?? '99').localeCompare(b.time ?? '99') || byKind(a, b);

export function tasksOn(state: AppState, d: ISODate): Task[] {
  return Object.values(state.tasks).filter((t) => t.date === d).sort(byKind);
}

/** Tareas de trabajo de una persona para un día (sin piezas a subir, que van en "Hoy se sube"). */
export function workFor(state: AppState, u: UserId, d: ISODate): Task[] {
  return Object.values(state.tasks)
    .filter((t) => !isPiece(t) && t.date === d && forUser(t, u))
    .sort(byKind);
}

export function progress(state: AppState, from: ISODate, to: ISODate) {
  const all = Object.values(state.tasks).filter((t) => t.date >= from && t.date <= to);
  const pieces = all.filter((t) => isPiece(t) && t.status !== 'omitida');
  const ready = pieces.filter((t) => t.status === 'hecha' || t.prep === 'programada').length;
  const work = all.filter((t) => !isPiece(t) && !t.block);
  const workDone = work.filter((t) => isDone(state, t)).length;
  const by = (u: UserId) => all.filter((t) => t.completedBy === u).length;
  return { pieces: pieces.length, ready, work: work.length, workDone, jenni: by('jenni'), sergio: by('sergio') };
}

export const weekRange = (d: ISODate) => ({ from: startOfWeek(d), to: addDays(startOfWeek(d), 6) });
export const monthRange = (d: ISODate) => ({ from: startOfMonth(d), to: endOfMonth(d) });

export const ASSIGNEE_LABEL: Record<Assignee, string> = { jenni: 'Jenni', sergio: 'Sergio', ambos: 'Ambos' };

export function kindLabel(t: Pick<Task, 'kind' | 'action'>): string {
  const base: Record<string, string> = {
    story: 'Story', post: 'Post', meta_ad: 'Meta Ads', rodaje: 'Rodaje', reunion: 'Reunión',
    planificar: 'Planificar', proyecto: 'Proyecto', otra: 'Tarea',
  };
  const act: Record<string, string> = { crear: 'Crear', subir: 'Subir', revisar: 'Revisar' };
  if (t.kind === 'story' || t.kind === 'post') return `${t.action ? act[t.action] + ' ' : ''}${base[t.kind].toLowerCase()}`.replace(/^./, (c) => c.toUpperCase());
  return base[t.kind];
}

/** Qué hay que hacer con la tarea (la etiqueta de color de cada fila): crear, subir, programar… */
export type ActVerb = 'crear' | 'subir' | 'programar' | 'revisar' | 'grabar';
export const ACT_LABEL: Record<ActVerb, string> = { crear: 'Crear', subir: 'Subir', programar: 'Programar', revisar: 'Revisar', grabar: 'Grabar' };
export function actionOf(t: Pick<Task, 'kind' | 'action'>): ActVerb | undefined {
  if (t.kind === 'story' || t.kind === 'post') return t.action === 'crear' ? 'crear' : t.action === 'revisar' ? 'revisar' : 'subir';
  if (t.kind === 'meta_ad') return t.action === 'subir' ? 'programar' : t.action === 'crear' ? 'crear' : t.action === 'revisar' ? 'revisar' : 'programar';
  if (t.kind === 'planificar') return 'programar';
  if (t.kind === 'rodaje') return 'grabar';
  return undefined;
}

/** Título puesto a mano en Detalles (p. ej. «Subir cartel de horario»); undefined si es el genérico. */
const GENERIC_TITLE = /^(crear|subir|revisar)?\s*(story|stories|post|historia|historias|reel|carrusel)$/i;
export function customTitle(t: Pick<Task, 'title' | 'kind' | 'action'>): string | undefined {
  const s = t.title?.trim();
  if (!s || GENERIC_TITLE.test(s) || s === kindLabel(t)) return undefined;
  return s;
}

/** Tipo de pieza para la etiqueta de la lista: Story / Post / Reel / Carrusel. */
export function pieceType(state: AppState, t: Task): 'Story' | 'Post' | 'Reel' | 'Carrusel' | undefined {
  if (t.kind !== 'story' && t.kind !== 'post') return undefined;
  if (t.kind === 'story') return 'Story';
  const pid = isPiece(t) ? t.id : t.items?.length === 1 ? t.items[0] : undefined;
  const card = pid ? state.posts[pid] : undefined;
  if (card?.pubType === 'STORY') return 'Story';
  if (card?.format === 'Reel' || card?.pubType === 'REEL' || card?.igType === 'REEL') return 'Reel';
  if (card?.format === 'Carrusel') return 'Carrusel';
  return 'Post';
}

// ---------- Notas ----------

/** Tarea de referencia para las notas: el "crear post/story" usa las notas de su pieza. */
export function noteTarget(state: AppState, t: Task): Task {
  if (t.action === 'crear' && (t.kind === 'post' || t.kind === 'story') && !t.scope && t.items?.length === 1) return state.tasks[t.items[0]] ?? t;
  return t;
}

/** Hueco recurrente de una tarea: misma regla y mismo día de la semana. */
export function slotOf(t: Task): string {
  return t.ruleId ? `${t.ruleId}|${weekday(t.date)}` : `task:${t.id}`;
}

export function notesOf(state: AppState, task: Task): { permanent?: Note; temporal: Note[] } {
  const t = noteTarget(state, task);
  const slot = slotOf(t);
  const permanent = state.notes.find((n) => n.kind === 'permanente' && n.slot === slot && n.text.trim());
  const temporal = state.notes.filter((n) => n.kind === 'temporal' && n.taskId === t.id);
  return { permanent, temporal };
}

export function isUnread(n: Note, me: UserId) {
  return n.author !== me && !n.readBy.includes(me);
}

export function unreadNotes(state: AppState, me: UserId): Note[] {
  return state.notes.filter((n) => isUnread(n, me));
}

/** Nombre legible de una tarea para avisos: "Subir post · Sultán · lun 7 dic". */
export function taskLabel(state: AppState, t: Task): string {
  const c = state.clients.find((x) => x.id === t.clientId);
  const base = t.kind === 'story' || t.kind === 'post' ? kindLabel(t) : t.title;
  return [base, c?.name, fmtShort(t.date)].filter(Boolean).join(' · ');
}

/** Ventaja de una marca: cuántos días seguidos, desde hoy, tienen todo lo que se publica ya programado (o hecho). */
export function advantage(state: AppState, today: ISODate, clientId: string): { days: number; nextGap?: ISODate; ready: number } {
  const all = Object.values(state.tasks);
  const pieces = all.filter((t) => isPiece(t) && t.clientId === clientId && t.date >= today && t.status !== 'omitida');
  // Hecha = terminada, programada (marcada aquí o en Metricool) o subida; o su «crear» ya está hecho
  const made = new Set(all.filter((t) => t.action === 'crear' && t.status === 'hecha').flatMap((t) => t.items ?? []));
  const done = (t: Task) => t.status === 'hecha' || t.prep === 'hecha' || t.prep === 'programada' || !!state.posts[t.id]?.metricool?.ok || made.has(t.id);
  const open = pieces.filter((t) => !done(t)).sort((a, b) => a.date.localeCompare(b.date));
  const ready = pieces.length - open.length;
  if (!open.length) {
    const last = pieces.map((t) => t.date).sort().pop();
    return { days: last ? Math.round((Date.parse(last) - Date.parse(today)) / 86400000) + 1 : 0, ready };
  }
  return { days: Math.round((Date.parse(open[0].date) - Date.parse(today)) / 86400000), nextGap: open[0].date, ready };
}

/**
 * Lo que hay que hacer para ganar ventaja en una marca: las próximas piezas sin hacer (por orden), cada una con su
 * «crear» pendiente, y cuántos días de ventaja tendríais al terminar cada una.
 */
export function advantageTodo(state: AppState, today: ISODate, clientId: string, limit = 12): { piece: Task; crear?: Task; daysAfter: number }[] {
  const all = Object.values(state.tasks);
  const made = new Set(all.filter((t) => t.action === 'crear' && t.status === 'hecha').flatMap((t) => t.items ?? []));
  const done = (t: Task) => t.status === 'hecha' || t.prep === 'hecha' || t.prep === 'programada' || !!state.posts[t.id]?.metricool?.ok || made.has(t.id);
  const pieces = all.filter((t) => isPiece(t) && t.clientId === clientId && t.date >= today && t.status !== 'omitida');
  const open = pieces.filter((t) => !done(t)).sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '99').localeCompare(b.time ?? '99'));
  const crears = all.filter((t) => t.action === 'crear' && t.status === 'pendiente' && t.clientId === clientId);
  const last = pieces.map((t) => t.date).sort().pop();
  const dd = (d: ISODate) => Math.round((Date.parse(d) - Date.parse(today)) / 86400000);
  return open.slice(0, limit).map((piece, i) => {
    const crear = crears.find((c) => c.items?.includes(piece.id) || (c.scope && c.kind === piece.kind && piece.date >= c.scope.from && piece.date <= c.scope.to));
    const next = open[i + 1];
    return { piece, crear, daysAfter: next ? dd(next.date) : last ? dd(last) + 1 : 0 };
  });
}

/** Quién tiene cogida una pieza («Lo cojo yo»), si sigue vigente (12 h). */
export function claimOf(state: AppState, pieceId?: string): { by: 'jenni' | 'sergio'; at: string } | undefined {
  const c = pieceId ? state.posts[pieceId]?.claim : undefined;
  if (!c || Date.now() - Date.parse(c.at) > 12 * 3600_000) return undefined;
  return c as { by: 'jenni' | 'sergio'; at: string };
}
