// Quitar una marca de toda la app: la marca, sus reglas, sus tareas (pasadas, de hoy y futuras),
// sus fichas, notas, planes, ideas, rodajes, reuniones y cobros. Su memoria de Banano va dentro de la marca.
// Función pura: se prueba sin red. Solo se aplica después de guardar una copia en el servidor.
import type { AppState } from './types';

export interface DropCount {
  tasks: number;
  posts: number;
  plans: number;
  other: number;
}

/** ¿Queda algo de esta marca? */
export function hasClient(state: AppState, clientId: string): boolean {
  return (
    state.clients.some((c) => c.id === clientId) ||
    state.rules.some((r) => r.clientId === clientId) ||
    Object.values(state.tasks).some((t) => t.clientId === clientId) ||
    state.plans.some((p) => p.clientId === clientId)
  );
}

export function dropClient(state: AppState, clientId: string): { state: AppState; count: DropCount } {
  const ruleIds = state.rules.filter((r) => r.clientId === clientId).map((r) => r.id);
  // Tareas de la marca, y las que preparan sus piezas (p. ej. «crear» sin marca puesta)
  const gone = new Set(Object.values(state.tasks).filter((t) => t.clientId === clientId).map((t) => t.id));
  for (const t of Object.values(state.tasks)) if (t.items?.length && t.items.every((id) => gone.has(id))) gone.add(t.id);
  const ofRule = (id: string) => ruleIds.some((r) => id.startsWith(`${r}:`) || id.startsWith(`crear:${r}:`) || id.startsWith(`${r}-`));
  const shootIds = new Set(state.shoots.filter((s) => s.clientId === clientId).map((s) => s.id));
  const meetIds = new Set(state.meetings.filter((m) => m.clientId === clientId).map((m) => m.id));
  for (const t of Object.values(state.tasks)) {
    if ((t.shootId && shootIds.has(t.shootId)) || (t.meetingId && meetIds.has(t.meetingId))) gone.add(t.id);
  }

  const tasks = Object.fromEntries(Object.entries(state.tasks).filter(([id]) => !gone.has(id)));
  const posts = Object.fromEntries(Object.entries(state.posts).filter(([id]) => !gone.has(id)));
  const keep = <T extends { clientId?: string }>(xs: T[]) => xs.filter((x) => x.clientId !== clientId);
  const finance = state.finance.filter((f) => !('clientId' in f) || (f as { clientId?: string }).clientId !== clientId);
  const notes = state.notes.filter((n) => !(n.taskId && gone.has(n.taskId)) && !(n.slot && ofRule(n.slot)));
  const deleted = state.deleted.filter((id) => !gone.has(id) && !ofRule(id) && !ofRule(id.replace(/^crear:/, '')));

  const next: AppState = {
    ...state,
    clients: state.clients.filter((c) => c.id !== clientId),
    rules: state.rules.filter((r) => r.clientId !== clientId),
    tasks,
    posts,
    plans: keep(state.plans),
    ideas: keep(state.ideas),
    flash: keep(state.flash),
    shoots: keep(state.shoots),
    meetings: keep(state.meetings),
    finance,
    notes,
    deleted,
  };
  const other =
    state.clients.length - next.clients.length + state.rules.length - next.rules.length + state.ideas.length - next.ideas.length +
    state.flash.length - next.flash.length + state.shoots.length - next.shoots.length + state.meetings.length - next.meetings.length +
    state.finance.length - next.finance.length + state.notes.length - next.notes.length + state.deleted.length - next.deleted.length;
  return {
    state: next,
    count: {
      tasks: Object.keys(state.tasks).length - Object.keys(tasks).length,
      posts: Object.keys(state.posts).length - Object.keys(posts).length,
      plans: state.plans.length - next.plans.length,
      other,
    },
  };
}
