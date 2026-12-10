// Borrado automático: los vídeos de las publicaciones ya publicadas se borran unos días después
// (Metricool ya tiene su copia), para no llenar el espacio. Las fotos se quedan (pesan poco).
import type { AppState, PostCard } from '../domain/types';
import { deleteMedia } from './media';

import { videosToClean } from '../domain/cleanup';

/** Una vez al día: borra esos vídeos y lo apunta en la publicación (sin avisar de «cambios en Metricool»). */
export async function cleanPublishedVideos(state: AppState, patch: (id: string, p: Partial<PostCard>) => void): Promise<number> {
  const KEY = 'sunshine.cleanup';
  const today = new Date().toISOString().slice(0, 10);
  try { if (localStorage.getItem(KEY) === today) return 0; localStorage.setItem(KEY, today); } catch { /* sin almacenamiento */ }
  // Un vídeo que sigue en otra publicación que aún no ha salido no se borra
  const pending = new Set(Object.values(state.posts).filter((p) => !p.metricool?.ok || Date.parse(p.metricool.when ?? '') > Date.now()).flatMap((p) => p.media ?? []));
  let n = 0;
  for (const { id, refs } of videosToClean(state.posts)) {
    const gone = refs.filter((r) => !pending.has(r));
    if (!gone.length) continue;
    await deleteMedia(gone).catch(() => 0);
    const card = state.posts[id];
    patch(id, {
      media: (card.media ?? []).filter((r) => !gone.includes(r)),
      metricool: { ...card.metricool!, cleaned: (card.metricool?.cleaned ?? 0) + gone.length },
    });
    n += gone.length;
  }
  return n;
}
