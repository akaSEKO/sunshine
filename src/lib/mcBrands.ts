// Marcas que hay de verdad en Metricool. Si una marca de Sunshine apunta a una que ya no está
// (p. ej. BIG, que se quitó para meter otra), se queda como «sin Metricool» sola.
import type { AppState, Client } from '../domain/types';
import { apiFetch } from './notify';
import { cloudEnabled } from './supabase';

let last: { at: number; ids: Set<string> } | null = null;

export async function syncMcBrands(state: AppState, update: (id: string, p: Partial<Client>) => void): Promise<string[]> {
  if (!cloudEnabled) return [];
  if (!last || Date.now() - last.at > 10 * 60_000) {
    const r = await apiFetch('/api/metricool/brands', undefined, 'GET').catch(() => null);
    if (!r?.ok) return [];
    const j = await r.json().catch(() => null);
    const list: { blogId: string }[] = j?.brands ?? [];
    if (!list.length) return []; // sin respuesta clara, no se toca nada
    last = { at: Date.now(), ids: new Set(list.map((b) => String(b.blogId))) };
  }
  const gone = state.clients.filter((c) => c.metricoolBlogId && !last!.ids.has(String(c.metricoolBlogId)));
  for (const c of gone) update(c.id, { metricoolBlogId: undefined });
  return gone.map((c) => c.name);
}
