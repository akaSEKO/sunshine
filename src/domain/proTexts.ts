// Profesional: de qué va una pieza (para el texto técnico que va dentro de cada foto).
import type { PlanItem, PostCard, Task } from './types';

const GENERIC = /\b(subir|sube|crear|crea|hacer|programar|editar|grabar|preparar|post|posts|publicaci[oó]n(es)?|story|stories|historias?|carrusel(es)?|mixto|reels?|est[aá]tico|fotos?|v[ií]deos?|pieza|nueva?|nuevo)\b/gi;

/** «Subir post dolor de pies» → «dolor de pies». Vacío si el título no dice nada («Crear post»). */
export function cleanTopic(s?: string): string {
  if (!s) return '';
  return s
    .replace(GENERIC, ' ')
    .replace(/^[\s:·\-–—,.]+|[\s:·\-–—,.]+$/g, '')
    .replace(/^(de|del|sobre|para|el|la|los|las|un|una)\s+/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Lo que mejor dice de qué va: el concepto del plan, el título de la ficha o el de la tarea. */
export function detectTopic(t: Pick<Task, 'title'> | undefined, card?: Pick<PostCard, 'title' | 'idea'>, planItem?: Pick<PlanItem, 'concept'>, piece?: Pick<Task, 'title'>): string {
  // «Crear post» no dice nada, pero su pieza puede llamarse «Subir post dolor de pies»
  return cleanTopic(planItem?.concept) || cleanTopic(card?.title) || cleanTopic(t?.title) || cleanTopic(piece?.title) || '';
}

export const MAX_COUNT = { story: 4, carrusel: 10 } as const;

export function defaultFormat(t: Pick<Task, 'kind'> | undefined, card?: Pick<PostCard, 'pubType' | 'igType'>): 'story' | 'carrusel' {
  return t?.kind === 'story' || card?.pubType === 'STORY' || card?.igType === 'STORY' ? 'story' : 'carrusel';
}
