// Lo publicado de verdad en Instagram (vía Metricool): el lunes lo guarda el servidor en
// media/feeds/<marca>.json; también se puede pedir al momento. Banano aprende de ello solo.
import type { AppState, Client } from '../domain/types';
import type { ISODate } from '../domain/dates';
import { addDays } from '../domain/dates';
import { supabase } from './supabase';
import { apiFetch } from './notify';
import { learnPerformance } from './assistant';

export interface RealPost { id: string; date: string; type: 'POST' | 'REEL' | 'CAROUSEL'; image?: string; url?: string; text?: string; likes?: number; comments?: number; saves?: number; reach?: number; views?: number; shares?: number }
export interface RealFeed { at: string; from: string; to: string; posts: RealPost[] }

const cache = new Map<string, RealFeed | null>();

export async function loadFeed(clientId: string): Promise<RealFeed | null> {
  if (cache.has(clientId)) return cache.get(clientId)!;
  if (!supabase) return null;
  try {
    const { data } = await supabase.storage.from('media').download(`feeds/${clientId}.json`);
    const f = data ? (JSON.parse(await data.text()) as RealFeed) : null;
    cache.set(clientId, f);
    return f;
  } catch {
    cache.set(clientId, null);
    return null;
  }
}

/** Pide a Metricool lo publicado en las últimas 5 semanas (y lo deja guardado). */
export async function refreshFeed(c: Client, today: ISODate): Promise<RealFeed> {
  if (!c.metricoolBlogId) throw new Error('Asocia primero la marca de Metricool (Ajustes → Marcas).');
  const from = addDays(today, -35);
  const r = await apiFetch('/api/metricool/feed', { blogId: c.metricoolBlogId, clientId: c.id, from, to: today });
  const j = await r?.json().catch(() => null);
  if (!r?.ok) throw new Error(j?.error ?? 'No se ha podido leer Metricool');
  const f: RealFeed = { at: new Date().toISOString(), from, to: today, posts: j.posts ?? [] };
  cache.set(c.id, f);
  return f;
}

const kind = (t: RealPost['type']) => (t === 'REEL' ? 'Reel' : t === 'CAROUSEL' ? 'Carrusel' : 'Post');

/** Tabla de texto para que Banano saque qué ha funcionado. */
export function feedReport(f: RealFeed): string {
  const rows = [...f.posts].sort((a, b) => b.date.localeCompare(a.date)).map((p) =>
    [p.date.slice(0, 10), kind(p.type), `alcance ${p.reach ?? '?'}`, p.views != null ? `reproducciones ${p.views}` : '', `me gusta ${p.likes ?? '?'}`, `comentarios ${p.comments ?? '?'}`, `guardados ${p.saves ?? '?'}`, p.shares != null ? `compartidos ${p.shares}` : '', `«${(p.text ?? '').replace(/\s+/g, ' ').slice(0, 160)}»`].filter(Boolean).join(' · '),
  );
  return `Publicaciones de Instagram del ${f.from} al ${f.to} (datos de Metricool):\n${rows.join('\n')}`;
}

const DAY_KEY = 'sunshine.estadisticas.auto';

/** Una vez al día y por dispositivo: si hay estadísticas nuevas de una marca, Banano las lee. */
export async function autoStats(state: AppState, today: ISODate, save: (id: string, p: Partial<Client>) => void): Promise<number> {
  try {
    if (localStorage.getItem(DAY_KEY) === today) return 0;
    localStorage.setItem(DAY_KEY, today);
  } catch {
    return 0;
  }
  let n = 0;
  for (const c of state.clients.filter((c) => c.metricoolBlogId && !c.archived)) {
    const f = await loadFeed(c.id);
    if (!f || f.posts.length < 3) continue;
    const had = c.performance;
    // Un informe subido a mano y más reciente manda sobre el automático
    if (had && had.at >= f.at) continue;
    try {
      const p = await learnPerformance(state, today, c.id, { text: feedReport(f), name: 'Metricool (automático)' });
      save(c.id, { performance: p });
      n++;
    } catch {
      break;
    }
  }
  return n;
}
