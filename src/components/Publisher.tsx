// Lo que queda del antiguo «Programar»: ahora todo se programa en «Metricool» (Composer.tsx).
import { ExternalLink } from 'lucide-react';
import type { Client, PostCard, Task } from '../domain/types';
import { addDays } from '../domain/dates';
import { MAX_MB } from '../lib/media';
import { openComposer, type ComposerOpts } from './Composer';

export type PubType = 'POST' | 'REEL' | 'STORY';
export type PublisherOpts = ComposerOpts;
export const openPublisher = (o: PublisherOpts) => openComposer(o);
export { MAX_MB };
export const isVideo = (ref: string) => /^data:video|\.(mp4|mov|m4v|webm)(\?|$)/i.test(ref);
const pad = (n: number) => String(n).padStart(2, '0');

/** Abre Canva (en el móvil se abre la app si está instalada). */
export function CanvaButtons({ client, only }: { client?: Client; only?: 'feed' | 'stories' }) {
  if (!client) return null;
  const links = [
    only !== 'stories' && client.canvaFeed && { l: `Canva · feed ${client.name}`, u: client.canvaFeed },
    only !== 'feed' && client.canvaStories && { l: `Canva · historias ${client.name}`, u: client.canvaStories },
  ].filter(Boolean) as { l: string; u: string }[];
  if (!links.length) return null;
  return (
    <>
      {links.map((x) => (
        <a key={x.u} className="btn sm canva" href={x.u} target="_blank" rel="noopener noreferrer"><ExternalLink />{x.l}</a>
      ))}
    </>
  );
}


export function when(t: Task | undefined, type: PubType, today: string, card?: PostCard) {
  let date = t && t.date >= today ? t.date : today;
  let time = card?.scheduledAt?.slice(11, 16) ?? (t?.time ? (t.timeMode === 'antes' ? `${pad(Math.max(0, Number(t.time.slice(0, 2)) - 1))}:${t.time.slice(3, 5)}` : t.time) : type === 'STORY' ? '12:00' : '13:30');
  if (card?.scheduledAt && card.scheduledAt.slice(0, 10) >= today) date = card.scheduledAt.slice(0, 10);
  const now = new Date();
  const nowHM = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  if (date === today && time <= nowHM) {
    const d = new Date(now.getTime() + 20 * 60000);
    time = `${pad(d.getHours())}:${pad((Math.ceil(d.getMinutes() / 5) * 5) % 60)}`;
    if (d.getDate() !== now.getDate()) date = addDays(today, 1);
  }
  return { date, time };
}
