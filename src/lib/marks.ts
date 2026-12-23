// Estados de una pieza (story, post, anuncio): Terminado → Programado → Subido.
//   Terminado  = prep 'hecha'       (creada, aún sin programar)
//   Programado = prep 'programada'  (creada y programada en Metricool)
//   Subido     = status 'hecha'     (ya está publicada)
// Cada vez que alguien marca un estado se avisa al compañero; los cambios seguidos se agrupan.
import type { AppState, Prep, Task, TaskStatus } from '../domain/types';
import { notifyPartner } from './notify';
import { celebrate } from './celebrate';

export type Mark = 'terminado' | 'programado' | 'subido';

export const MARK_LABEL: Record<Mark, string> = { terminado: 'Terminado', programado: 'Programado', subido: 'Subido' };

export function marksOf(t: Task): Record<Mark, boolean> {
  const up = t.status === 'hecha';
  return {
    terminado: up || t.prep === 'hecha' || t.prep === 'programada',
    programado: t.prep === 'programada',
    subido: up,
  };
}

/** Siguiente estado lógico (para el gesto de deslizar y el modo foco). */
export function nextMark(t: Task, today: string): Mark | null {
  const m = marksOf(t);
  if (m.subido) return null;
  if (t.date <= today && (m.programado || m.terminado)) return 'subido';
  if (!m.terminado) return 'terminado';
  if (!m.programado) return 'programado';
  return 'subido';
}

interface Queued { id: string; title: string; client?: string; mark: Mark }
let queue: Queued[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;

/** Envía lo pendiente ya. Al cerrar o esconder la app se envía con «keepalive», para que no se pierda. */
export function flushMarks(closing = false) {
  clearTimeout(timer);
  const items = queue;
  queue = [];
  if (items.length) notifyPartner({ type: 'estado', items }, closing);
}
// Antes se esperaban 6 s para agrupar: si la app se cerraba antes (muy normal en el iPhone), el aviso no salía.
function enqueue(q: Queued) {
  queue = queue.filter((x) => x.id !== q.id).concat(q);
  clearTimeout(timer);
  timer = setTimeout(() => flushMarks(), 1500);
}
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => flushMarks(true));
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flushMarks(true));
}

/** Avisa al compañero de una tarea normal terminada (no pieza): planificar, anuncios, tareas sueltas… */
export function notifyDone(state: AppState, t: Task) {
  const client = state.clients.find((c) => c.id === t.clientId)?.name;
  enqueue({ id: t.id, title: t.title, client, mark: 'terminado' });
}
function dequeue(id: string) {
  queue = queue.filter((x) => x.id !== id);
}

interface MarkApi {
  setPrep: (id: string, p: Prep) => void;
  setStatus: (id: string, s: TaskStatus) => void;
}

/** Activa o desactiva un estado. Devuelve true si lo ha activado. */
export function toggleMark(api: MarkApi, state: AppState, t: Task, mark: Mark, quiet = false): boolean {
  const m = marksOf(t);
  const on = !m[mark];
  if (mark === 'terminado') {
    if (on) api.setPrep(t.id, 'hecha');
    else {
      api.setPrep(t.id, 'pendiente');
      if (m.subido) api.setStatus(t.id, 'pendiente');
    }
  } else if (mark === 'programado') {
    api.setPrep(t.id, on ? 'programada' : 'hecha');
    if (!on && m.subido) api.setStatus(t.id, 'pendiente');
  } else {
    api.setStatus(t.id, on ? 'hecha' : 'pendiente');
    if (on && t.prep === 'pendiente') api.setPrep(t.id, 'hecha');
  }
  if (on) {
    const client = state.clients.find((c) => c.id === t.clientId)?.name;
    enqueue({ id: t.id, title: t.title, client, mark });
    if (!quiet) celebrate(mark, `«${t.title}${client ? ` · ${client}` : ''}»`);
  } else dequeue(t.id);
  return on;
}

/** Para marcar varias piezas de golpe (lote) con un único aviso. */
export function markMany(api: MarkApi, state: AppState, tasks: Task[], mark: Mark) {
  const todo = tasks.filter((t) => !marksOf(t)[mark]);
  for (const t of todo) toggleMark(api, state, t, mark, true);
  if (todo.length) celebrate(mark, todo.length === 1 ? `«${todo[0].title}»` : `${todo.length} piezas`);
}
