// Rentabilidad por marca: horas aproximadas (con tiempos medios por tipo de tarea) frente a lo que paga al mes.
import type { AppState, Task } from './types';
import { endOfMonth, startOfMonth, type ISODate } from './dates';
import { isDone, isPiece } from './selectors';
import { monthlyOfFee } from './finance';

/** Tiempos medios en horas (se pueden cambiar en Cobros → Rentabilidad). */
export const DEFAULT_HOURS = {
  reel: 3,
  carrusel: 2,
  estatico: 1,
  story: 0.4,
  subir: 0.1,
  planificar: 2.5,
  reunion: 1,
  anuncio: 1,
  revisar: 0.25,
  otra: 0.5,
  rodajeSinHora: 4,
};
export type Hours = typeof DEFAULT_HOURS;
export const HOURS_LABEL: Record<keyof Hours, string> = {
  reel: 'Crear un reel', carrusel: 'Crear un carrusel', estatico: 'Crear un post estático', story: 'Crear una story', subir: 'Subir o programar una pieza',
  planificar: 'Planificar contenido', reunion: 'Reunión', anuncio: 'Crear un anuncio', revisar: 'Revisar anuncios', otra: 'Otra tarea', rodajeSinHora: 'Rodaje sin horario (por persona)',
};

const hm = (s?: string) => (s ? Number(s.slice(0, 2)) + Number(s.slice(3, 5)) / 60 : NaN);
const people = (t: Task) => (t.assignee === 'ambos' ? 2 : 1);

/** Horas que ha llevado una tarea hecha. */
export function hoursOf(state: AppState, t: Task, H: Hours): number {
  if (t.kind === 'rodaje') {
    const sh = state.shoots.find((s) => s.id === t.shootId);
    const d = hm(sh?.until) - hm(sh?.time ?? t.time);
    return (Number.isFinite(d) && d > 0 ? d : H.rodajeSinHora) * people(t);
  }
  if (t.kind === 'reunion') return H.reunion * people(t);
  if (t.kind === 'planificar') return H.planificar;
  if (t.kind === 'meta_ad') return t.action === 'revisar' ? H.revisar : t.action === 'subir' ? H.subir : H.anuncio;
  if (isPiece(t)) return H.subir;
  if (t.action === 'crear') {
    const items = (t.items ?? []).map((id) => state.tasks[id]).filter(Boolean);
    if (t.kind === 'story') return H.story * Math.max(1, items.length);
    return items.reduce((n, p) => {
      const f = state.posts[p.id]?.format ?? '';
      return n + (f === 'Reel' ? H.reel : f.startsWith('Carrusel') ? H.carrusel : f === 'Estático' ? H.estatico : H.carrusel);
    }, 0) || H.carrusel;
  }
  return H.otra;
}

const doneWork = (state: AppState, t: Task) => (isPiece(t) ? t.status === 'hecha' || t.prep === 'programada' : t.status === 'hecha' || (t.action === 'crear' && isDone(state, t)));

export interface ProfitRow { clientId: string; name: string; swatch: string; hours: number; fee: number; perHour: number | null; tasks: number }

export function profitByClient(state: AppState, month: ISODate, H: Hours): ProfitRow[] {
  const from = startOfMonth(month);
  const to = endOfMonth(month);
  const fees = state.finance.filter((d) => d.kind === 'tarifa');
  return state.clients
    .filter((c) => !c.archived)
    .map((c) => {
      const tasks = Object.values(state.tasks).filter((t) => t.clientId === c.id && t.date >= from && t.date <= to && t.status !== 'omitida' && doneWork(state, t));
      const hours = tasks.reduce((n, t) => n + hoursOf(state, t, H), 0);
      const fee = fees.filter((f) => f.clientId === c.id).reduce((n, f) => n + monthlyOfFee(f as any), 0);
      return { clientId: c.id, name: c.name, swatch: c.swatch, hours, fee, perHour: hours > 0 && fee > 0 ? fee / hours : null, tasks: tasks.length };
    })
    .sort((a, b) => (a.perHour ?? Infinity) - (b.perHour ?? Infinity));
}
