// Qué piezas de Sunshine dicen «programada en Metricool» pero ya no están en su lista (las habéis borrado allí).
import type { AppState } from './types';

/**
 * Solo con la lista de esa marca bien cargada. Las de hace menos de 3 minutos no se tocan (Metricool tarda en listarlas).
 * Las de una hora ya pasada, solo si Metricool también devuelve publicaciones pasadas y no está marcada como subida
 * (si no, podría estar publicada y no salir en su lista).
 */
export function staleScheduled(state: AppState, clientId: string, from: string, to: string, posts: { id: string; date: string }[], now = new Date()): { taskId: string; when: string; id?: string }[] {
  const pad = (n: number) => String(n).padStart(2, '0');
  const nowL = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const seesPast = posts.some((p) => p.date.slice(0, 16) < nowL);
  const out: { taskId: string; when: string; id?: string }[] = [];
  let considered = 0;
  for (const t of Object.values(state.tasks)) {
    if (t.clientId !== clientId || t.date < from || t.date > to) continue;
    const mc = state.posts[t.id]?.metricool;
    if (!mc?.ok || !mc.when) continue;
    if (mc.at && now.getTime() - Date.parse(mc.at) < 3 * 60_000) continue;
    considered++;
    const there = posts.some((p) => (mc.id && mc.id !== 'ok' && p.id === mc.id) || p.date.slice(0, 16) === mc.when!.slice(0, 16));
    if (there) continue;
    if (mc.when.slice(0, 16) <= nowL && (!seesPast || t.status === 'hecha')) continue;
    out.push({ taskId: t.id, when: mc.when, id: mc.id });
  }
  // Prudencia: si no coincide NINGUNA de las nuestras (3 o más), es más probable un fallo de la lista o
  // de sus fechas que que lo hayáis borrado todo: no se toca nada (la papelera sigue funcionando).
  if (out.length >= 3 && out.length === considered) return [];
  return out;
}
