// Comunicación con el ayudante (Claude) a través del servidor de Sunshine.
import type { AppState, StoryBlock, StoryDesign, Task } from '../domain/types';
import type { AssistantContext } from '../domain/assistant';
import { capitalize, weekdayName, weekday, type ISODate } from '../domain/dates';
import { forUser, isPiece, kindLabel, pieceState } from '../domain/selectors';
import { apiFetch } from './notify';
import { pieceTitle } from '../domain/plans';
import { PLAN_EXAMPLE } from '../domain/planExamples';
import { cloudEnabled } from './supabase';

export type Block =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: any }
  | { type: 'tool_result'; tool_use_id: string; content: string; is_error?: boolean }
  | { type: 'image'; source: { type: 'base64'; media_type: 'image/jpeg'; data: string } };
export interface Msg { role: 'user' | 'assistant'; content: string | Block[] }

export function taskLine(state: AppState, t: Task) {
  const c = state.clients.find((x) => x.id === t.clientId)?.name;
  const st = isPiece(t) ? pieceState(t) : t.status;
  return `${t.id} · ${c ? c + ' · ' : ''}${pieceTitle(state, t)} (${kindLabel(t)}) · ${t.assignee} · ${st}${t.time ? ` · ${t.time}` : ''}`;
}

export function buildContext(state: AppState, today: ISODate, screen?: string): AssistantContext {
  return {
    me: state.currentUser,
    today,
    weekday: capitalize(weekdayName(weekday(today))),
    screen,
    clients: state.clients.filter((c) => !c.archived).map((c) => ({
      id: c.id, name: c.name, kind: c.kind, owner: c.owner, igUsername: c.igUsername,
      hashtags: c.hashtags, ctas: c.ctas, knowledge: [...(c.knowledge ?? []), ...(c.identity ? [`Identidad: ${c.identity}`] : []), ...(c.instructions ? [`Indicaciones: ${c.instructions}`] : [])].slice(0, 30),
      lastCopies: c.lastCopies?.slice(0, 6).map((x) => x.text.slice(0, 400)),
    })),
    todayTasks: Object.values(state.tasks)
      .filter((t) => t.date === today && t.status !== 'omitida' && (forUser(t, state.currentUser) || isPiece(t)))
      .map((t) => taskLine(state, t)),
  };
}

export async function callAssistant(messages: Msg[], ctx: AssistantContext, force?: string): Promise<{ content: Block[]; stop_reason: string }> {
  if (!cloudEnabled) throw new Error('El ayudante solo funciona en la app real (con sesión iniciada).');
  const r = await apiFetch('/api/assistant', { messages, context: ctx, force });
  if (!r) throw new Error('Inicia sesión para usar el ayudante.');
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `Error ${r.status}`);
  return j;
}

export interface PlanProposal {
  items: import('../domain/types').PlanItem[];
  stories?: import('../domain/types').StoryPack[];
  shootingIntro: string;
  shootingList: string[];
}

/** Propone (o revisa) el plan de contenido de una marca para un mes. */
export async function quickPlan(state: AppState, today: ISODate, opts: { clientId: string; month: string; count: number; stories?: number; hints?: string; current?: PlanProposal; change?: string }) {
  const c = state.clients.find((x) => x.id === opts.clientId);
  const mesNum = Number(opts.month.slice(5, 7)) - 1;
  const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const prev = state.plans
    .filter((p) => p.clientId === opts.clientId && p.month < opts.month)
    .sort((a, b) => b.month.localeCompare(a.month))[0];
  let ask = `Plan de contenido de ${meses[mesNum]} ${opts.month.slice(0, 4)} para ${c?.name} (id ${opts.clientId}, mes ${opts.month}). ${opts.count} piezas para el feed, cada una con «cómo lo haremos» en pasos.`;
  if (opts.stories) ask += `\nAdemás, feed de historias: ${opts.stories} packs de historias elaboradas (unos 3 por semana, en orden de publicación). Cada pack son 1-4 historias (vídeos, fotos, textos o encuestas) que se suben el mismo día y cuentan algo juntas; que no repitan las ideas del feed.`;
  else ask += '\nSin feed de historias.';
  if (opts.hints) ask += `\nPistas del cliente y nuestras: ${opts.hints}`;
  ask += `\nEjemplo real de cómo escribimos los planes (imita el estilo, el tono hacia el cliente y el nivel de detalle; NO copies las ideas${opts.clientId === PLAN_EXAMPLE.clientId ? ', que además ya se usaron en diciembre' : ''}):\n${PLAN_EXAMPLE.items.map((i, k) => `${k + 1}. ${i.format} · ${i.concept} · ${i.pillar} · ${i.description}`).join('\n')}\nNecesidades: ${PLAN_EXAMPLE.shootingIntro}\nLista: ${PLAN_EXAMPLE.shootingList.join(', ')}`;
  const prevItems = prev ? (prev.items.some((i) => i.concept) ? prev.items : prev.draft?.items ?? []) : [];
  if (prevItems.length) ask += `\nEl mes anterior ya se hizo (no repetir): ${prevItems.map((i) => `${i.format}: ${i.concept}`).join(' · ')}`;
  if (opts.current) {
    ask += `\nBorrador actual:\n${opts.current.items.map((i, k) => `${k + 1}. ${i.format} · ${i.concept} · ${i.pillar} · ${i.description}${i.how ? ` · Cómo: ${i.how.replace(/\n/g, ' / ')}` : ''}`).join('\n')}`;
    if (opts.current.stories?.length) ask += `\nHistorias actuales:\n${opts.current.stories.map((p, k) => `Pack ${k + 1}. ${p.concept} · ${p.pillar} · ${p.description} · ${p.pieces.map((x) => `${x.kind}: ${x.desc}`).join(' | ')}${p.how ? ` · Cómo: ${p.how.replace(/\n/g, ' / ')}` : ''}`).join('\n')}`;
    ask += `\nNecesidades: ${opts.current.shootingIntro}\nLista: ${opts.current.shootingList.join(', ')}`;
    ask += `\nCambios que piden: ${opts.change || 'mejóralo'}. Devuelve el plan completo con los cambios aplicados y deja exactamente igual lo que no piden cambiar. Si dan un texto entre comillas o dicen «exactamente», úsalo literal, sin reescribirlo. Las piezas se numeran en orden de publicación (la 1 es la primera); los packs de historias también («el pack 3»).`;
  }
  const r = await callAssistant([{ role: 'user', content: ask }], buildContext(state, today), 'propose_plan');
  const tu = r.content.find((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use');
  if (!tu?.input?.items?.length) throw new Error('Banano no ha devuelto un plan. Prueba otra vez.');
  return {
    items: tu.input.items,
    stories: opts.stories ? (tu.input.stories ?? []).map((p: any) => ({ concept: p.concept ?? '', pillar: p.pillar ?? '', description: p.description ?? '', pieces: Array.isArray(p.pieces) ? p.pieces : [], how: p.how ?? '' })) : undefined,
    shootingIntro: tu.input.shootingIntro ?? '',
    shootingList: tu.input.shootingList ?? [],
  } as PlanProposal;
}

/** Pide 3 copys directamente (sin conversación). */
export async function quickCopies(state: AppState, today: ISODate, clientId: string | undefined, brief: string, type: string) {
  const c = state.clients.find((x) => x.id === clientId);
  const ask = `Escribe 3 copys para ${type === 'STORY' ? 'una story' : type === 'REEL' ? 'un reel' : 'un post'} de Instagram${c ? ` de ${c.name} (id ${c.id})` : ''}. ${brief ? `Tema / idea: ${brief}` : 'Elige tú un tema adecuado a la marca y al día.'}`;
  const r = await callAssistant([{ role: 'user', content: ask }], buildContext(state, today), 'propose_copies');
  const tu = r.content.find((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use');
  return (tu?.input?.options ?? []) as { text: string; cta?: string }[];
}

export async function quickHashtags(state: AppState, today: ISODate, clientId: string | undefined, copy: string) {
  const c = state.clients.find((x) => x.id === clientId);
  const ask = `Propón 3 combinaciones de hashtags${c ? ` para ${c.name} (id ${c.id})` : ''}: la 1ª con sus hashtags guardados y 2 variaciones. Copy: «${copy.slice(0, 600)}»`;
  const r = await callAssistant([{ role: 'user', content: ask }], buildContext(state, today), 'propose_hashtags');
  const tu = r.content.find((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use');
  return (tu?.input?.sets ?? []) as { label?: string; tags: string[] }[];
}

/* ---------- Creador de historias ---------- */
const img = (data: string): Block => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } });

const designTxt = (d: StoryDesign) => {
  const b = (x?: StoryBlock) => (x ? [x.intro, x.title, x.info].filter(Boolean).join(' / ') + (x.mark && x.mark !== 'ninguna' ? ` [${x.mark} en ${x.markOn ?? 'info'}]` : '') : '—');
  return `${d.topic ?? ''} · arriba: ${b(d.top)} · abajo: ${b(d.bottom)} · logo: ${d.logo ?? 'no'}`;
};

/** Banano mira las historias de ejemplo, describe el estilo y las transcribe. */
export async function learnStoryStyle(state: AppState, today: ISODate, clientId: string, images: string[], notes?: string) {
  const c = state.clients.find((x) => x.id === clientId);
  const content: Block[] = [];
  images.forEach((d, i) => content.push({ type: 'text', text: `Historia ${i + 1}:` }, img(d)));
  content.push({
    type: 'text',
    text: `Estas son historias simples que hemos hecho para ${c?.name} (id ${clientId}). Cada una lleva un bloque de texto arriba y/o abajo (frase de entrada en cursiva, titular en mayúsculas, línea pequeña con el horario) y a veces el logo. Di qué tipografías disponibles se parecen más a cada parte, los colores y transcribe cada historia tal cual. Si ves un error evidente (un texto repetido, mal centrado…), no lo copies.${notes ? `\nNotas nuestras: ${notes}` : ''}`,
  });
  const r = await callAssistant([{ role: 'user', content }], buildContext(state, today), 'learn_story_style');
  const tu = r.content.find((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use');
  if (!tu?.input) throw new Error('Banano no ha podido leer las historias. Prueba con otras.');
  return tu.input as { summary: string; intro?: any; title?: any; info?: any; color?: string; accent?: string; shade?: string; examples?: StoryDesign[]; rules?: string };
}

/** Banano escribe los textos de cada historia nueva (tema y día ya decididos). */
export async function storyTexts(
  state: AppState, today: ISODate, clientId: string,
  kit: { examples: StoryDesign[]; rules?: string; summary?: string },
  items: { i: number; date: string; weekday: string; topic: string; hours?: string; data?: string }[],
) {
  const c = state.clients.find((x) => x.id === clientId);
  const content: Block[] = [];
  content.push({
    type: 'text',
    text: `Historias nuevas para ${c?.name} (id ${clientId}). ${kit.summary ?? ''}
Así son las nuestras (una por línea):
${kit.examples.slice(0, 60).map(designTxt).join('\n')}
Reglas: ${kit.rules || 'las mismas que en nuestras historias'}

Escribe una historia por cada una de estas, con el mismo tono, largo y composición que los ejemplos (mezcla las composiciones: titular arriba y logo abajo, logo arriba y titular abajo, saludo arriba y titular abajo…). No hace falta describir la foto. Usa el horario que te doy tal cual cuando lo haya y no pongas horario en las de comidas. Que no se repitan frases en días seguidos.`,
  });
  items.forEach((p) => {
    content.push({ type: 'text', text: `Historia ${p.i} · ${p.weekday} ${p.date} · ${p.topic}${p.hours ? ` · horario: ${p.hours}` : ''}` });
    if (p.data) content.push(img(p.data));
  });
  const r = await callAssistant([{ role: 'user', content }], buildContext(state, today), 'story_texts');
  const tu = r.content.find((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use');
  return ((tu?.input?.stories ?? []) as (StoryDesign & { i: number })[]).filter((x) => typeof x.i === 'number');
}
