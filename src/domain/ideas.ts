// Caja de ideas: referencias e ideas guardadas por marca, que Banano usa al hacer los planes de contenido.
import type { AppState, ContentIdea, IdeaKind } from './types';

export const IDEA_KINDS: IdeaKind[] = ['Reel', 'Carrusel', 'Historia'];
export const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export type Platform = 'instagram' | 'tiktok' | 'youtube' | 'otro';
export function platformOf(link?: string): Platform | undefined {
  if (!link) return undefined;
  if (/instagram\.com|instagr\.am/i.test(link)) return 'instagram';
  if (/tiktok\.com/i.test(link)) return 'tiktok';
  if (/youtube\.com|youtu\.be/i.test(link)) return 'youtube';
  return 'otro';
}
/** Tipo que suele tener un enlace (reel de Instagram, TikTok, Shorts…). */
export function kindOfLink(link: string): IdeaKind | undefined {
  if (/instagram\.com\/(reel|reels)\//i.test(link) || /tiktok\.com|youtube\.com\/shorts|youtu\.be/i.test(link)) return 'Reel';
  if (/instagram\.com\/p\//i.test(link)) return 'Carrusel';
  if (/instagram\.com\/stories\//i.test(link)) return 'Historia';
  return undefined;
}
/** Enlaces dentro de un texto pegado (uno o varios). */
export const linksIn = (text: string) => [...new Set(text.match(/https?:\/\/[^\s<>"']+/gi) ?? [])].map((x) => x.replace(/[),.;]+$/, ''));

const PF: Record<Platform, string> = { instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', otro: 'un enlace' };
export const ideaTitle = (i: ContentIdea) =>
  i.title?.trim() || i.linkTitle?.trim() || i.text?.trim() || (i.link ? `${i.kind ?? 'Idea'} de ${PF[platformOf(i.link)!]}` : 'Idea sin título');

/** ¿Encaja en este mes? (según la época que ha visto Banano; sin época, siempre) */
export const inSeason = (i: ContentIdea, month: string) => !i.ai?.months?.length || i.ai.months.includes(Number(month.slice(5, 7)));

/** Ideas de una marca que Banano puede usar en el plan de ese mes (sin usar todavía y de temporada). */
export function ideasForPlan(state: AppState, clientId: string, month: string): ContentIdea[] {
  const planPrefix = `${clientId}:${month}:`;
  return state.ideas
    .filter((i) => !i.inbox && i.clientId === clientId && !i.usedIn && (!i.usedInPlan || i.usedInPlan.startsWith(planPrefix)) && inSeason(i, month))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 30);
}
