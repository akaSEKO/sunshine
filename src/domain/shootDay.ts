// «Hoy toca grabación»: liberar el día de rodaje, que la producción del plan espere a la grabación
// y repartir lo atrasado sin acumularlo todo en un mismo día.
import type { AppState, Assignee, ContentPlan, PieceRef, Shoot, Task, UserId } from './types';
import { ISODate, addDays, fmtDayMonth } from './dates';
import { capacityOf, isWorkday, loadsByDay } from './engine';
import { isDone, isPiece } from './selectors';
import { planAssignment } from './plans';
import { allPieces, whereIs } from './script';

export interface Move {
  id: string;
  title: string;
  clientId?: string;
  assignee: Assignee;
  from: ISODate;
  to: ISODate;
  /** dia: estaba el día de grabación · plan: es producción del plan y espera a la grabación · atrasada */
  why: 'dia' | 'plan' | 'atrasada';
}
export interface Stuck {
  id: string;
  title: string;
  reason: string;
}
export interface MovePlan {
  moves: Move[];
  /** No se pueden mover sin pasarse de la fecha de publicación */
  stuck: Stuck[];
  /** Se quedan ese día a propósito (subir piezas, citas con hora…) */
  kept: Stuck[];
}

/** Quién graba: los dos, salvo marcas de una sola persona (Yokai → Jenni). */
export function shooters(state: AppState, clientId?: string): UserId[] {
  const c = clientId ? state.clients.find((x) => x.id === clientId) : undefined;
  return c?.owner === 'jenni' || c?.owner === 'sergio' ? [c.owner] : ['jenni', 'sergio'];
}
export const shootersLabel = (who: UserId[]) => (who.length === 2 ? 'Jenni y Sergio' : who[0] === 'jenni' ? 'Jenni' : 'Sergio');
export const assigneeOf = (who: UserId[]): Assignee => (who.length === 2 ? 'ambos' : who[0]);

/** ¿Esta tarea la puede hacer alguien que no graba ese día? */
const affects = (t: Task, who: UserId[]) => (t.assignee === 'ambos' ? who.length === 2 : who.includes(t.assignee as UserId));

/** Tareas de trabajo que se pueden cambiar de día sin problema. */
export function isMovable(state: AppState, t: Task): boolean {
  if (t.status !== 'pendiente' || isDone(state, t)) return false;
  if (isPiece(t) || t.block) return false;
  if (t.kind === 'rodaje' || t.kind === 'reunion') return false;
  if (t.kind === 'meta_ad' && t.action === 'subir') return false; // día de lanzamiento
  if (t.time && t.timeMode !== 'antes') return false; // cita a una hora
  return true;
}

/** Último día para hacerla: el día que se publica lo que prepara (si prepara algo). */
export function deadlineOf(state: AppState, t: Task): ISODate | undefined {
  if (t.scope) return t.scope.from;
  const pubs = (t.items ?? []).map((id) => state.tasks[id]).filter((x) => x && x.status === 'pendiente').map((x) => x.date);
  return pubs.length ? pubs.sort()[0] : undefined;
}

function why(t: Task, kind: Move['why']): string {
  return kind === 'plan' ? 'Se publica antes de poder grabarla' : kind === 'atrasada' ? 'Atrasada y sin otro día libre antes de que se publique' : 'No hay otro día libre antes de que se publique';
}

/** Carga de trabajo (tareas que no son subir piezas) por persona y día, para ir repartiendo. */
class Load {
  private extra = new Map<string, number>();
  constructor(private state: AppState, private skip: Set<string>) {}
  private base(u: UserId, d: ISODate) {
    return Object.values(this.state.tasks).filter(
      (t) => t.date === d && !this.skip.has(t.id) && !isPiece(t) && !t.block && t.status === 'pendiente' && (t.assignee === u || t.assignee === 'ambos'),
    ).length;
  }
  of(a: Assignee, d: ISODate) {
    const one = (u: UserId) => this.base(u, d) + (this.extra.get(`${u}|${d}`) ?? 0);
    return a === 'ambos' ? Math.max(one('jenni'), one('sergio')) : one(a);
  }
  add(a: Assignee, d: ISODate) {
    for (const u of a === 'ambos' ? (['jenni', 'sergio'] as UserId[]) : [a]) this.extra.set(`${u}|${d}`, (this.extra.get(`${u}|${d}`) ?? 0) + 1);
  }
}

/** Días laborables en [from, to] (como mucho `max`), sin los días bloqueados. */
function workdays(state: AppState, from: ISODate, to: ISODate, avoid: Set<ISODate>, max = 10): ISODate[] {
  const out: ISODate[] = [];
  for (let d = from; d <= to && out.length < max; d = addDays(d, 1)) if (isWorkday(d, state.holidays) && !avoid.has(d)) out.push(d);
  return out;
}
/** El día menos cargado (y, si empatan, el primero). */
function lightest(load: Load, a: Assignee, days: ISODate[]): ISODate | undefined {
  let best: ISODate | undefined;
  let bl = Infinity;
  for (const d of days) {
    const l = load.of(a, d);
    if (l < bl) (best = d), (bl = l);
  }
  return best;
}

/** Días con grabación (para no llenarlos de tareas). */
export function shootDays(state: AppState, except?: string): Set<ISODate> {
  return new Set(state.shoots.filter((s) => s.id !== except).map((s) => s.date));
}

/** Piezas del plan que hay que grabar: ref (P3, H2…), tarea de subir y título. Sin las que no se graban ni las ya grabadas. */
export function planFilmPieces(state: AppState, plan: ContentPlan): { ref: PieceRef; task?: Task; title: string }[] {
  const w = plan.script ? whereIs(plan.script) : undefined;
  const filmed = new Set(state.shoots.filter((s) => s.planId === plan.id && s.status === 'cerrada').flatMap((s) => s.filmed ?? []));
  const assign = plan.status === 'aprobado' ? planAssignment(state, plan) : [];
  const sAssign = plan.status === 'aprobado' && plan.stories?.length ? planAssignment(state, plan, 'story') : [];
  const refs = allPieces(plan);
  const out: { ref: PieceRef; task?: Task; title: string }[] = [];
  plan.items.forEach((it, i) => {
    const ref = `P${i + 1}`;
    if (!refs.includes(ref) || w?.why(ref) || filmed.has(ref)) return;
    out.push({ ref, task: assign[i], title: `${it.format} · ${it.concept || it.description || `Publicación ${i + 1}`}` });
  });
  (plan.stories ?? []).forEach((p, i) => {
    const ref = `H${i + 1}`;
    if (filmed.has(ref)) return;
    // Un pack se graba si alguna de sus historias se graba
    const any = p.pieces.some((_, j) => !w?.why(`${ref}.${j + 1}`));
    if (!any || (w?.why(ref) && !p.pieces.some((_, j) => w.of(`${ref}.${j + 1}`).length))) return;
    out.push({ ref, task: sAssign[i], title: `Historias · ${p.concept || `Pack ${i + 1}`}` });
  });
  return out;
}

/** Planes de la marca que tienen piezas por grabar (el más cercano primero). */
export function plansToFilm(state: AppState, clientId: string, today: ISODate): ContentPlan[] {
  return state.plans
    .filter((p) => p.clientId === clientId && planFilmPieces(state, p).length)
    .filter((p) => p.month >= addDays(today, -40).slice(0, 7))
    .sort((a, b) => Math.abs(Date.parse(a.month + '-15') - Date.parse(today)) - Math.abs(Date.parse(b.month + '-15') - Date.parse(today)));
}

/**
 * Qué pasa si se graba `date`:
 * 1) las tareas movibles de quien graba ese día pasan al día menos cargado de después (sin pasarse de la publicación; si no cabe, antes);
 * 2) si la grabación es de un plan, las tareas de crear sus piezas pasan a después de grabar.
 */
export function planShootDay(
  state: AppState,
  opts: { date: ISODate; clientId?: string; planId?: string; who?: UserId[]; shootId?: string },
  today: ISODate,
): MovePlan {
  const who = opts.who ?? shooters(state, opts.clientId);
  const avoid = shootDays(state, opts.shootId);
  avoid.add(opts.date);
  const out: MovePlan = { moves: [], stuck: [], kept: [] };
  const taken = new Set<string>();
  const load = new Load(state, new Set());
  const place = (t: Task, kind: Move['why'], after: ISODate) => {
    const dl = deadlineOf(state, t);
    // Mejor con un día de margen antes de publicar
    const end = dl ? addDays(dl, -1) : addDays(after, 21);
    let to = lightest(load, t.assignee, workdays(state, addDays(after, 1), end, avoid));
    // Si después no cabe, adelantarla (solo si es del día de grabación, no producción del plan)
    if (!to && kind !== 'plan') to = lightest(load, t.assignee, workdays(state, today, addDays(opts.date, -1), avoid).filter((d) => !dl || d < dl));
    // Y si no, el mismo día que se publica (por la mañana)
    if (!to && dl && dl > opts.date && isWorkday(dl, state.holidays) && !avoid.has(dl)) to = dl;
    taken.add(t.id);
    if (!to) {
      out.stuck.push({ id: t.id, title: t.title, reason: why(t, kind) + (dl ? ` (el ${fmtDayMonth(dl)})` : '') });
      return;
    }
    load.add(t.assignee, to);
    out.moves.push({ id: t.id, title: t.title, clientId: t.clientId, assignee: t.assignee, from: t.date, to, why: kind });
  };

  // 2) Producción del plan: después de grabar
  const plan = opts.planId ? state.plans.find((p) => p.id === opts.planId) : undefined;
  if (plan) {
    const pieceIds = new Set(planFilmPieces(state, plan).map((x) => x.task?.id).filter(Boolean) as string[]);
    const creates = Object.values(state.tasks)
      .filter((t) => t.action === 'crear' && (t.items ?? []).some((id) => pieceIds.has(id)) && t.date <= opts.date && isMovable(state, t))
      .sort((a, b) => (deadlineOf(state, a) ?? '').localeCompare(deadlineOf(state, b) ?? ''));
    for (const t of creates) place(t, 'plan', opts.date);
  }

  // 1) El día de grabación, libre para quien graba
  const day = Object.values(state.tasks).filter((t) => t.date === opts.date && !taken.has(t.id) && t.id !== `rodaje:${opts.shootId}`);
  for (const t of day.sort((a, b) => (deadlineOf(state, a) ?? '9').localeCompare(deadlineOf(state, b) ?? '9'))) {
    if (!affects(t, who)) continue;
    if (isMovable(state, t)) place(t, 'dia', opts.date);
    else if (t.status === 'pendiente' && !isDone(state, t) && t.kind !== 'rodaje')
      out.kept.push({
        id: t.id,
        title: t.title,
        reason: isPiece(t) ? 'Se publica ese día: dejadla programada antes' : t.block ? 'Bloque reservado' : t.time ? `Tiene hora (${t.time})` : 'Tiene fecha fija',
      });
  }

  // 3) Si se graba hoy, lo atrasado (que también os tocaba hoy) se reparte en los días siguientes
  if (opts.date === today) {
    const late = Object.values(state.tasks)
      .filter((t) => t.date < today && !taken.has(t.id) && affects(t, who) && isMovable(state, t))
      .sort((a, b) => (deadlineOf(state, a) ?? '9').localeCompare(deadlineOf(state, b) ?? '9'));
    for (const t of late) place(t, 'atrasada', opts.date);
  }
  return out;
}

/** Repartir lo atrasado: cada tarea movible al día menos cargado desde hoy, antes de que se publique lo que prepara. */
export function spreadOverdue(state: AppState, late: Task[], today: ISODate): MovePlan {
  const avoid = shootDays(state);
  const skip = new Set(late.map((t) => t.id));
  const load = new Load(state, skip);
  const caps = loadsByDay(Object.fromEntries(Object.entries(state.tasks).filter(([id]) => !skip.has(id))));
  const out: MovePlan = { moves: [], stuck: [], kept: [] };
  const sorted = [...late].sort((a, b) => (deadlineOf(state, a) ?? '9').localeCompare(deadlineOf(state, b) ?? '9') || a.date.localeCompare(b.date));
  for (const t of sorted) {
    if (!isMovable(state, t)) {
      out.kept.push({ id: t.id, title: t.title, reason: isPiece(t) ? 'Es una publicación: subidla o marcadla' : 'Tiene fecha fija' });
      continue;
    }
    const dl = deadlineOf(state, t);
    // Lo que ya va tarde (se publica hoy o antes) se queda para hoy
    const days = dl && dl <= today ? [today] : workdays(state, today, dl ?? addDays(today, 9), avoid, dl ? 10 : 5);
    // Las de crear, al primer día que tenga hueco (sin pasar de lo que cabe); si no hay, al menos cargado
    const kind = t.action === 'crear' ? (t.kind === 'story' ? 'stories' : t.kind === 'post' || t.kind === 'meta_ad' ? 'posts' : null) : null;
    const roomy = kind ? days.find((d) => (caps.get(d)?.[kind] ?? 0) < capacityOf(d, state.holidays)[kind]) : undefined;
    const to = roomy ?? lightest(load, t.assignee, days.length ? days : [today]) ?? today;
    if (kind) caps.set(to, { ...(caps.get(to) ?? { stories: 0, posts: 0, jenni: 0, sergio: 0 }), [kind]: (caps.get(to)?.[kind] ?? 0) + 1 });
    load.add(t.assignee, to);
    out.moves.push({ id: t.id, title: t.title, clientId: t.clientId, assignee: t.assignee, from: t.date, to, why: 'atrasada' });
  }
  return out;
}

/** Tareas que preparan una pieza concreta (para decir «grabado» o no). */
export const createsFor = (state: AppState, pieceId: string) =>
  Object.values(state.tasks).filter((t) => t.action === 'crear' && (t.items ?? []).includes(pieceId));

export type ShootDraft = Pick<Shoot, 'title' | 'clientId' | 'date' | 'time' | 'until' | 'location' | 'responsible' | 'planId'>;
