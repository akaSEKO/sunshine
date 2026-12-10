// Qué vídeos se pueden borrar ya (publicados hace más de unos días).
import type { AppState, PostCard } from './types';

export const CLEAN_AFTER_DAYS = 7;
const VIDEO = /\.(mp4|mov|m4v|webm|avi|mkv)$/i;
export const isVideoRef = (r: string) => (r.startsWith('sb:') || r.startsWith('r2:')) && VIDEO.test(r);

/** Publicaciones programadas en Metricool hace más de N días que aún guardan vídeos. */
export function videosToClean(posts: AppState['posts'], now = Date.now(), days = CLEAN_AFTER_DAYS): { id: string; refs: string[] }[] {
  const limit = now - days * 86400_000;
  const out: { id: string; refs: string[] }[] = [];
  for (const p of Object.values(posts) as PostCard[]) {
    const when = p.metricool?.ok ? Date.parse(p.metricool.when ?? p.scheduledAt ?? '') : NaN;
    if (!when || Number.isNaN(when) || when > limit) continue;
    const refs = (p.media ?? []).filter(isVideoRef);
    if (refs.length) out.push({ id: p.id, refs });
  }
  return out;
}

