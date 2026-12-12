// Borrar de Metricool una publicación programada (y que Sunshine deje de darla por programada).
import type { AppState, Client } from '../domain/types';
import { apiFetch } from './notify';
import { marksOf, toggleMark } from './marks';
import { staleScheduled } from '../domain/mcSync';

interface McPost { id: string; date: string }

/** Busca en Metricool la publicación de ese día (por su id o por su hora). */
async function findPost(blogId: string, when: string, idHint?: string): Promise<McPost | undefined> {
  const day = when.slice(0, 10);
  const r = await apiFetch('/api/metricool/scheduled', { blogId, from: day, to: day });
  const j = r?.ok ? await r.json().catch(() => null) : null;
  const list = (j?.posts ?? []) as McPost[];
  return list.find((p) => idHint && p.id === idHint) ?? list.find((p) => p.date.slice(0, 16) === when.slice(0, 16));
}

/**
 * Borra la publicación. Devuelve 'deleted' si se ha borrado, o 'draft' si Metricool no deja borrar desde fuera
 * y se ha pasado a borrador (así no se publica; se quita del todo desde la app de Metricool).
 */
export async function deleteFromMetricool(client: Client, when: string, idHint?: string): Promise<'deleted' | 'draft' | 'gone'> {
  if (!client.metricoolBlogId) throw new Error(`${client.name} no está en Metricool`);
  // Primero se mira si sigue allí: si ya la habéis borrado en Metricool, solo hay que quitarla de Sunshine
  const found = await findPost(client.metricoolBlogId, when, idHint && idHint !== 'ok' ? idHint : undefined);
  if (!found) return 'gone';
  const r = await apiFetch('/api/metricool/delete', { blogId: client.metricoolBlogId, id: found.id, date: when.slice(0, 10) });
  if (!r) throw new Error('Inicia sesión para borrar.');
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (/ya no está/i.test(j.error ?? '')) return 'gone';
    throw new Error(j.error ?? `Error ${r.status}`);
  }
  return j.mode === 'draft' ? 'draft' : 'deleted';
}

/** Las publicaciones de Sunshine que apuntaban a esa de Metricool vuelven a «sin programar». */
export function forgetScheduled(api: any, state: AppState, clientId: string, when: string, id?: string) {
  for (const t of Object.values(state.tasks)) {
    if (t.clientId !== clientId) continue;
    const mc = state.posts[t.id]?.metricool;
    if (!mc?.ok) continue;
    if (!((id && id !== 'ok' && mc.id === id) || mc.when?.slice(0, 16) === when.slice(0, 16))) continue;
    api.patchPost(t.id, { metricool: undefined, mcChanged: undefined });
    if (marksOf(t).programado) toggleMark(api, state, t, 'programado', true);
  }
}

/** Lo borrado desde la app de Metricool también desaparece de Sunshine (ver domain/mcSync). Devuelve cuántas. */
export function syncDeleted(api: any, state: AppState, clientId: string, from: string, to: string, posts: McPost[]): number {
  const list = staleScheduled(state, clientId, from, to, posts);
  for (const x of list) forgetScheduled(api, state, clientId, x.when, x.id);
  return list.length;
}

export const deletedMsg = (mode: 'deleted' | 'draft' | 'gone') =>
  mode === 'gone'
    ? 'Ya no estaba en Metricool (la habíais borrado allí): quitada de Sunshine también.'
    : mode === 'deleted'
    ? 'Borrada de Metricool y de Sunshine.'
    : 'Metricool no deja borrar desde fuera: la he pasado a borrador, así que NO se publicará. Para quitarla del todo, borradla en la app de Metricool.';
