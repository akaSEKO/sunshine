// Copys de cada marca: los «modelo» (los vuestros, pegados en Memoria → Copys) mandan sobre todo lo demás.
// Los que se programan desde Sunshine también se guardan, pero aparte: pueden ser de Banano y no deben marcar el estilo.
import type { AppState, Client, PostCard } from './types';

type Saved = NonNullable<Client['lastCopies']>[number];

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();

/** ¿Es un copy vuestro (modelo)? Los antiguos sin marca: es modelo si no coincide con el copy de ninguna publicación programada. */
export function isRefCopy(x: Saved, posts?: Record<string, PostCard>): boolean {
  if (x.ref !== undefined) return x.ref;
  if (!posts) return true;
  const t = norm(x.text);
  return !Object.values(posts).some((p) => p?.copy && norm(p.copy) === t);
}

export const refCopies = (c: Client, posts?: Record<string, PostCard>) => (c.lastCopies ?? []).filter((x) => isRefCopy(x, posts));
export const programmedCopies = (c: Client, posts?: Record<string, PostCard>) => (c.lastCopies ?? []).filter((x) => !isRefCopy(x, posts));

/** Guardar un copy programado sin echar nunca los vuestros. */
export function addProgrammedCopy(c: Client, text: string, posts?: Record<string, PostCard>): Saved[] {
  const all = (c.lastCopies ?? []).filter((x) => norm(x.text) !== norm(text));
  const refs = all.filter((x) => isRefCopy(x, posts)).map((x) => ({ ...x, ref: true }));
  const prog = all.filter((x) => !isRefCopy(x, posts)).map((x) => ({ ...x, ref: false }));
  return [...refs, { at: new Date().toISOString(), text, ref: false }, ...prog].slice(0, refs.length + 20);
}

const words = (t: string) => t.trim().split(/\s+/).filter((w) => w && !w.startsWith('#')).length;

/** Largo de los copys modelo, para que Banano no los haga más cortos. */
export function copyLength(texts: string[]): string {
  const n = texts.map(words).filter((x) => x > 3).sort((a, b) => a - b);
  if (!n.length) return '';
  const mid = n[Math.floor(n.length / 2)];
  const lo = n[Math.floor(n.length * 0.2)];
  const hi = n[Math.min(n.length - 1, Math.ceil(n.length * 0.8))];
  return `LARGO: vuestros copys tienen entre ${lo} y ${hi} palabras (lo normal, unas ${mid}). Escribe dentro de ese largo, nunca más corto. Si la publicación es de un plato o un producto, igual de largo que los copys modelo que hablan de platos o productos; si es de otra cosa, como los que hablan de algo parecido.`;
}

/** Correcciones vuestras («Este no me gusta») para que no vuelva a pasar. */
export function copyFeedbackText(c: Client): string {
  const f = (c.copyFeedback ?? []).slice(-15);
  if (!f.length) return '';
  return `LO QUE NO OS GUSTA de copys anteriores de Banano (cúmplelo siempre):\n${f.map((x) => `- ${x.text}${x.copy ? ` (en uno que empezaba «${x.copy.slice(0, 70)}…»)` : ''}`).join('\n')}`;
}

export const analysisText = (a: NonNullable<Client['analysis']>) =>
  `Quiénes son: ${a.summary}\nPersonalidad: ${a.personality}\nA quién hablan: ${a.audience}\nCómo escribir: ${a.voice}\nSus palabras: ${a.words.join(', ')}\nNunca: ${a.avoid.join('; ')}\nDatos: ${a.facts.join('; ')}\nBúsquedas locales (SEO): ${a.seo.join('; ')}\nHashtags de SEO local: ${a.hashtags.join(' ')}`;
/** Lo que Banano sabe de una marca para escribir copys. Mandan los copys modelo (los vuestros); lo demás son solo datos. */
export const brandDossier = (c: Client, posts?: AppState['posts']) => {
  const refs = refCopies(c, posts);
  const model = refs.length ? refs : programmedCopies(c, posts);
  const done = refs.length ? programmedCopies(c, posts) : [];
  return [
    model.length
      ? `LO QUE MANDA · copys de ${c.name} escritos por nosotros${refs.length ? ' y aprobados por el cliente' : ''}:\n${model.slice(0, 15).map((x) => `«${x.text.slice(0, 1200)}»`).join('\n\n')}\n\nEscribe EXACTAMENTE como en estos copys: el mismo largo, la misma estructura (cómo empiezan, cómo lo cuentan, cómo cierran), el mismo trato, las mismas expresiones y los mismos emojis en la misma cantidad y sitio. Que parezca uno más de ellos, escrito por la misma persona. Si dudas entre «sonar bien» y «sonar como estos copys», gana sonar como estos copys. No copies frases enteras.`
      : '',
    copyLength(model.map((x) => x.text)),
    copyFeedbackText(c),
    done.length ? `Copys ya publicados (solo para no repetirlos; NO son el modelo de estilo):\n${done.slice(0, 8).map((x) => `«${x.text.slice(0, 300)}»`).join('\n')}` : '',
    `Lo siguiente es SOLO información para no equivocarte en lo que dices (nombres, platos, precios, horarios). No cambia cómo escribes. El SEO local solo si sale tan natural como en los copys de arriba: nunca metas el pueblo ni palabras de búsqueda a la fuerza.`,
    c.analysis ? `Datos de ${c.name}:\n${analysisText(c.analysis)}` : '',
    c.brief ? `Ficha de ${c.name}:\n${c.brief.slice(0, 12000)}` : '',
    c.hashtags?.length ? `Hashtags guardados: ${c.hashtags.join(' ')}` : '',
    c.ctas?.length ? `CTAs: ${c.ctas.join(' · ')}` : '',
    c.pro?.on && c.pro.notes ? `Datos técnicos de ${c.name} (solo para no equivocarte; en el copy NO uses lenguaje técnico):\n${c.pro.notes.slice(0, 4000)}` : '',
  ].filter(Boolean).join('\n\n');
};
