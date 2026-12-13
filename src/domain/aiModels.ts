// Qué modelo de Claude usa Banano en cada cosa. Dos grupos:
//  · «escribir»: lo que se publica o se usa para crear (copys, planes, Profesional, historias, memoria, ideas, Canva)
//  · «resto»: lo rápido y mecánico (chat, repartir archivos, encajar copys, guion, «esta no me gusta», reserva)
export type AiTier = 'haiku' | 'sonnet' | 'opus';
export type AiGroup = 'escribir' | 'resto';

export const AI_MODEL_ID: Record<AiTier, string> = {
  haiku: 'claude-haiku-5-5',
  sonnet: 'claude-sonnet-5-5',
  opus: 'claude-opus-5-5',
};
export const AI_LABEL: Record<AiTier, string> = { haiku: 'Haiku (rápido y barato)', sonnet: 'Sonnet (escribe mucho mejor)', opus: 'Opus (el mejor, el más caro)' };
export const AI_DEFAULT: Record<AiGroup, AiTier> = { escribir: 'sonnet', resto: 'haiku' };

const ESCRIBIR = new Set([
  'write_copies', 'propose_copies', 'plan_copies', 'rewrite_copy', 'propose_plan', 'pro_texts', 'story_texts',
  'analyze_brand', 'learn_brand', 'learn_performance', 'learn_story_style', 'sort_story_pages', 'analyze_ideas', 'library_scout', 'propose_hashtags',
]);
/** El grupo de cada petición sale de la herramienta que se pide (sin herramienta = chat → «resto»). */
export const groupOf = (force?: string): AiGroup => (force && ESCRIBIR.has(force) ? 'escribir' : 'resto');

export function modelFor(force: string | undefined, prefs?: Partial<Record<AiGroup, AiTier>>): string {
  const g = groupOf(force);
  let t = prefs?.[g];
  if (g === 'escribir' && t === 'haiku') t = 'sonnet'; // para escribir, nunca Haiku
  return AI_MODEL_ID[t && t in AI_MODEL_ID ? t : AI_DEFAULT[g]];
}
