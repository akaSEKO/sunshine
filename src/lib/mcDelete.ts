// Borrar de Metricool una publicación programada (y que Sunshine deje de darla por programada).
import type { AppState, Client } from '../domain/types';
import { apiFetch } from './notify';
import { marksOf, toggleMark } from './marks';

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
export async function deleteFromMetricool(client: Client, when: string, idHint?: string): Promise<'deleted' | 'draft'> {
  if (!client.metricoolBlogId) throw new Error(`${client.name} no está en Metricool`);
  let id = idHint && idHint !== 'ok' ? idHint : undefined;
  if (!id) id = (await findPost(client.metricoolBlogId, when))?.id;
  if (!id) throw new Error('No la encuentro en Metricool: puede que ya se haya borrado o publicado.');
  const r = await apiFetch('/api/metricool/delete', { blogId: client.metricoolBlogId, id, date: when.slice(0, 10) });
  if (!r) throw new Error('Inicia sesión para borrar.');
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `Error ${r.status}`);
  return j.mode === 'draft' ? 'draft' : 'deleted';
}

/** Las publicaciones de Sunshine que apuntaban a esa de Metricool vuelven a «sin programar». */
export function forgetScheduled(api: any, state: AppState, clientId: string, when: string, id?: string) {
  for (const t of Object.values(state.tasks)) {
    if (t.clientId !== clientId) continue;
    const card = state.posts[t.id];
    const mc = card?.metricool;
    if (!mc?.ok) continue;
    if (!((id && mc.id === id) || mc.when?.slice(0, 16) === when.slice(0, 16))) continue;
    api.patchPost(t.id, { metricool: undefined, mcChanged: undefined });
    if (marksOf(t).programado) toggleMark(api, state, t, 'programado', true);
  }
}

export const deletedMsg = (mode: 'deleted' | 'draft') =>
  mode === 'deleted'
    ? 'Borrada de Metricool.'
    : 'Metricool no deja borrar desde fuera: la he pasado a borrador, así que NO se publicará. Para quitarla del todo, borradla en la app de Metricool.';
