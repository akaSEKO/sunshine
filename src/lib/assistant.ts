// Comunicación con el ayudante (Claude) a través del servidor de Sunshine.
import { refCopies } from '../domain/copies';
import type { AppState, Client, ContentPlan, MetaAdsPlan, PlanKind, PlanLabel, ShootScript, StoryBlock, StoryDesign, Task } from '../domain/types';
import type { AssistantContext } from '../domain/assistant';
import { capitalize, weekdayName, weekday, type ISODate } from '../domain/dates';
import { forUser, isPiece, kindLabel, pieceState } from '../domain/selectors';
import { apiFetch } from './notify';
import { adsBrief, pieceTitle } from '../domain/plans';
import { PLAN_EXAMPLE } from '../domain/planExamples';
import { ideasForPlan } from '../domain/ideas';
import { completeScript } from '../domain/script';
import { cloudEnabled } from './supabase';
import { withTags } from '../domain/copyStyle';

/** Recordatorio al final de cada petición de copys (las reglas completas van en las instrucciones de Banano). */
const COPY_REMINDER = 'Sigue «Cómo escribimos los copys»: escribe como los copys modelo de la marca (mismo largo, estructura, trato y emojis; nunca más corto), centrado en el tema de la publicación, como si lo hubieran escrito Jenni o Sergio, con el SEO solo si sale natural y con los datos que te damos';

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
      hashtags: c.hashtags, ctas: c.ctas, knowledge: [...(c.knowledge ?? []), ...(c.identity ? [`Identidad: ${c.identity}`] : []), ...(c.instructions ? [`Indicaciones: ${c.instructions}`] : []), ...(c.analysis ? [`Cómo escribir para ${c.name}: ${c.analysis.voice.slice(0, 300)} · SEO local: ${c.analysis.seo.slice(0, 5).join('; ')}`] : []), ...(c.autoKnowledge ?? []).slice(-15).map((k) => k.text)].slice(0, 40),
      lastCopies: (refCopies(c, state.posts).length ? refCopies(c, state.posts) : c.lastCopies ?? []).slice(0, 8).map((x) => x.text.slice(0, 600)),
      pillars: c.pillars?.filter((p) => p.name.trim()).map((p) => `${p.name}${p.desc ? ` (${p.desc})` : ''}${p.perMonth ? ` · ${p.perMonth} al mes` : ''}`),
      performance: c.performance ? [c.performance.summary, c.performance.works.length ? `funciona: ${c.performance.works.join('; ')}` : '', c.performance.avoid.length ? `funciona peor: ${c.performance.avoid.join('; ')}` : ''].filter(Boolean).join(' · ').slice(0, 900) : undefined,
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
  if (Array.isArray(j.content)) j.content = j.content.map((b: Block) => (b.type === 'tool_use' ? { ...b, input: unleak(b.input) } : b));
  return j;
}

/* A veces Banano mete dentro de un texto el cierre de ese campo y el siguiente campo entero
   («…</voice> <parameter name="words">[…]»). Se corta el texto ahí y se recupera el campo que se coló. */
const LEAK = /<\/[a-z_]+>|<\/?parameter\b|<\/?invoke\b/i;
const cutLeak = (s: string) => { const i = s.search(LEAK); return i < 0 ? s : s.slice(0, i).trim(); };
function cleanDeep(v: unknown): unknown {
  if (typeof v === 'string') return cutLeak(v);
  if (Array.isArray(v)) return v.map(cleanDeep);
  if (v && typeof v === 'object') return unleak(v as Record<string, unknown>);
  return v;
}
function unleak(x: unknown): any {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return cleanDeep(x);
  const out: Record<string, unknown> = {};
  const leaked: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(x as Record<string, unknown>)) {
    if (typeof v === 'string' && LEAK.test(v)) {
      const re = /<parameter\s+name="([A-Za-z_]+)">([\s\S]*?)(?=<\/?parameter\b|<\/?invoke\b|$)/g;
      for (let m = re.exec(v); m; m = re.exec(v)) {
        const raw = m[2].trim();
        try { leaked[m[1]] = JSON.parse(raw); } catch { leaked[m[1]] = raw; }
      }
    }
    out[k] = cleanDeep(v);
  }
  for (const [k, v] of Object.entries(leaked)) {
    const cur = out[k];
    if (cur === undefined || cur === '' || (Array.isArray(cur) && !cur.length)) out[k] = cleanDeep(v);
  }
  return out;
}

export interface PlanProposal {
  items: import('../domain/types').PlanItem[];
  stories?: import('../domain/types').StoryPack[];
  shootingIntro: string;
  shootingList: string[];
}

/** Propone (o revisa) el plan de contenido de una marca para un mes. */
export async function quickPlan(state: AppState, today: ISODate, opts: { clientId: string; month: string; count: number; stories?: number; perWeek?: number; hints?: string; current?: PlanProposal; change?: string; label?: PlanLabel; kind?: PlanKind; ads?: MetaAdsPlan }) {
  const c = state.clients.find((x) => x.id === opts.clientId);
  const mesNum = Number(opts.month.slice(5, 7)) - 1;
  const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const prev = state.plans
    .filter((p) => p.clientId === opts.clientId && p.month < opts.month)
    .sort((a, b) => b.month.localeCompare(a.month))[0];
  const onlyAds = opts.kind === 'ads';
  const onlyStories = opts.kind === 'historias';
  let ask = onlyStories
    ? `Plan de historias de ${meses[mesNum]} ${opts.month.slice(0, 4)} para ${c?.name} (id ${opts.clientId}, mes ${opts.month}). Este plan NO lleva publicaciones de feed: deja items vacío ([]) y haz solo los packs de historias.`
    : onlyAds
    ? `Plan de Meta Ads de ${meses[mesNum]} ${opts.month.slice(0, 4)} para ${c?.name} (id ${opts.clientId}, mes ${opts.month}). Es SOLO una campaña de anuncios, no feed orgánico: ${opts.count} piezas, una por anuncio (reels o carruseles pensados para anuncio: gancho en los 3 primeros segundos, oferta o motivo claro, llamada a la acción concreta), cada una con «cómo lo haremos» en pasos. En «pillar» pon el objetivo del anuncio.`
    : `Plan de contenido de ${meses[mesNum]} ${opts.month.slice(0, 4)} para ${c?.name} (id ${opts.clientId}, mes ${opts.month}). ${opts.count} piezas para el feed, cada una con «cómo lo haremos» en pasos.`;
  if (opts.label === 'Rodaje exprés') ask += '\nTipo: rodaje exprés. Se graba todo en una sesión corta (una mañana, un solo sitio): piezas sencillas de grabar, pocas localizaciones y pocos cambios de vestuario o montaje.';
  else if (opts.label === 'Campaña') ask += '\nTipo: campaña. Todo el plan gira alrededor de una campaña o fecha concreta (mira las pistas): las piezas cuentan la campaña desde varios ángulos y van creciendo hasta el día clave.';
  if (!onlyAds && opts.stories) ask += `\nAdemás, feed de historias: ${opts.stories} packs de historias elaboradas (unos ${opts.perWeek || 3} por semana, en orden de publicación). Cada pack son 1-4 historias (vídeos, fotos, textos o encuestas) que se suben el mismo día y cuentan algo juntas; que no repitan las ideas del feed.`;
  else ask += '\nSin feed de historias.';
  if (opts.ads) {
    const b = adsBrief(opts.ads);
    ask += onlyAds
      ? `\nDatos de la campaña: ${b || 'sin concretar todavía'}.`
      : `\nAdemás hay campaña de Meta Ads (${b || 'sin concretar'}). ${opts.ads.promote ? 'Ten en cuenta la pieza que se promociona' : 'Elige la pieza del feed que mejor funcione como anuncio y añade al final de su descripción «(Para anuncio)»'}; y en las necesidades de rodaje incluye lo que haga falta grabar para los anuncios.`;
  }
  if (opts.hints) ask += `\nPistas del cliente y nuestras: ${opts.hints}`;
  ask += `\nEjemplo real de cómo escribimos los planes (imita el estilo, el tono hacia el cliente y el nivel de detalle; NO copies las ideas${opts.clientId === PLAN_EXAMPLE.clientId ? ', que además ya se usaron en diciembre' : ''}):\n${PLAN_EXAMPLE.items.map((i, k) => `${k + 1}. ${i.format} · ${i.concept} · ${i.pillar} · ${i.description}`).join('\n')}\nNecesidades: ${PLAN_EXAMPLE.shootingIntro}\nLista: ${PLAN_EXAMPLE.shootingList.join(', ')}`;
  const ideas = ideasForPlan(state, opts.clientId, opts.month);
  if (ideas.length) {
    ask += `\nCaja de ideas de ${c?.name} (referencias que hemos guardado nosotros; tienen prioridad). Usa las que encajen en este mes, adaptadas a la marca, y pon su id en ideaId. Las de reel o carrusel van al feed; las de historia, a los packs de historias (si hay):\n${ideas.map((i) => `- id ${i.id} · ${i.kind ?? 'idea'} · ${i.title || i.text}${i.desc ? ` · Qué se ve: ${i.desc}` : ''}${i.caption ? ` · Texto del post: ${i.caption.slice(0, 280).replace(/\n+/g, ' / ')}` : ''}${i.ai ? ` · Qué es: ${i.ai.summary} · Cómo: ${i.ai.how.replace(/\n/g, ' / ')}` : ''}${i.ai?.season ? ` · Época: ${i.ai.season}` : ''}`).join('\n')}`;
  }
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
  if (!tu?.input?.items?.length && !(onlyStories && tu?.input?.stories?.length)) throw new Error('Banano no ha devuelto un plan. Prueba otra vez.');
  return {
    items: onlyStories ? [] : tu.input.items,
    stories: opts.stories ? (tu.input.stories ?? []).map((p: any) => ({ concept: p.concept ?? '', pillar: p.pillar ?? '', description: p.description ?? '', pieces: Array.isArray(p.pieces) ? p.pieces : [], how: p.how ?? '', ...(p.ideaId ? { ideaId: String(p.ideaId) } : {}) })) : undefined,
    shootingIntro: tu.input.shootingIntro ?? '',
    shootingList: tu.input.shootingList ?? [],
  } as PlanProposal;
}

/** Pide 3 copys directamente (sin conversación). */
export async function quickCopies(state: AppState, today: ISODate, clientId: string | undefined, brief: string, type: string) {
  const c = state.clients.find((x) => x.id === clientId);
  const ask = `Escribe 3 copys para ${type === 'STORY' ? 'una story' : type === 'REEL' ? 'un reel' : 'un post'} de Instagram${c ? ` de ${c.name} (id ${c.id})` : ''}. ${brief ? `Tema / idea: ${brief}` : 'Elige tú un tema adecuado a la marca y al día.'}${c ? `\n\n${brandDossier(c, state.posts)}` : ''}\n\n${COPY_REMINDER}`;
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

/* ---------- Guion de rodaje ---------- */
/** Banano ordena el rodaje del plan: jornadas, bloques en orden práctico e ideas de planos. */
export async function shootingScript(state: AppState, today: ISODate, plan: ContentPlan, opts: { days: number; notes?: string } = { days: 1 }) {
  const c = state.clients.find((x) => x.id === plan.clientId);
  const packs = plan.stories ?? [];
  const steps = (how?: string) => (how ?? '').split(/\n+/).map((x) => x.replace(/^\s*(\d+[.)]|[-•])\s*/, '').trim()).filter(Boolean);
  let ask = `Guion de rodaje del plan de contenido de ${c?.name} (id ${plan.clientId}, mes ${plan.month}). Es un documento para nosotros (la agencia) para el día de grabación.\n\nPublicaciones del feed (con su «cómo lo haremos» paso a paso):\n${plan.items
    .map((i, k) => (i.concept || i.description ? `P${k + 1}. ${i.format} · ${i.concept} · ${i.description}${steps(i.how).map((x, q) => `\n   paso ${q + 1}: ${x}`).join('')}` : ''))
    .filter(Boolean)
    .join('\n')}`;
  if (packs.length) ask += `\n\nPacks de historias (cada historia con su número: H5.2 es la historia 2 del pack 5):\n${packs.map((p, k) => `H${k + 1}. ${p.concept} · ${p.description}\n${p.pieces.map((x, j) => `   H${k + 1}.${j + 1} ${x.kind}: ${x.desc}`).join('\n')}${p.how ? `\n   Cómo: ${p.how.replace(/\n/g, ' / ')}` : ''}`).join('\n')}`;
  if (plan.shootingIntro) ask += `\n\nNecesidades de rodaje (lo que le dijimos al cliente): ${plan.shootingIntro}`;
  if (plan.shootingList?.length) ask += `\nLista: ${plan.shootingList.filter(Boolean).join(', ')}`;
  ask += `\n\nOrdena el rodaje para que sea lo más sensato posible:
- ${opts.days === 1 ? 'Se graba TODO en un solo día: devuelve una sola jornada (days con un único elemento), con los bloques en orden de la mañana a la noche. Si algo solo se puede grabar en otro momento del día (abrir, servicio, cierre), ponlo en su hora dentro de esa misma jornada.' : `Se graba en ${opts.days} días: devuelve exactamente ${opts.days} jornadas y reparte los bloques con sentido entre ellas.`}${opts.notes ? `\n- Notas nuestras para el rodaje (mandan sobre lo demás): ${opts.notes}` : ''}
- Dentro de cada jornada, los bloques van en el orden real en que pasan las cosas: primero se prepara o se hace todo (p. ej. hacer todas las pizzas), después las fotos de todo y al final lo que estropea el producto (cortar, comer, mezclar). No se puede cortar algo antes de hacerlo y fotografiarlo.
- Si viene alguien de fuera (una modelo, un invitado, un cliente), todo lo suyo seguido y lo antes posible, para que se vaya cuanto antes.
- Si a un plato o producto se le hacen fotos y también tiene vídeo, el vídeo va justo después de sus fotos; salvo que el vídeo junte varios platos distintos: entonces va al final, cuando estén todos.
- Lo que depende de un momento (abrir, servicio lleno, cierre) va en ese momento.
- Si un mismo plano sirve para varias piezas, dilo en tip para grabarlo una sola vez.
- Publicaciones: cada paso de su «cómo lo haremos» que haya que grabar o fotografiar tiene que aparecer como plano (shots) en el bloque que le toque, con la ref de la publicación («P8») y diciendo qué es en el texto («Reel de Rodri felicitando la Navidad: plano de sus manos preparando la pizza…»). No te dejes ningún paso; los pasos de edición (texto en pantalla, música, montaje) no son planos.
- Historias: cada historia de cada pack es una pieza propia («H4.1», «H4.2»…). Las de un mismo pack NO tienen por qué grabarse juntas: cada una va en el bloque donde tenga sentido según el orden del rodaje, y en el texto del plano se dice qué hace falta (p. ej. «Vídeo de las manos de Rodri tirando la masa» con refs H4.1; «Foto de la harina sobre la mesa de madera» con refs H4.2).
- Historias de texto: si piden una foto concreta (p. ej. «foto del árbol de Navidad hecho de pizzas»), esa foto es un plano; si solo es texto, va en noFilm como «texto sobre una foto que ya tengamos».
- Vídeos que se montan después (fondo con PNG de ingredientes, montajes, animaciones): van en noFilm como «se edita en Canva», salvo que necesiten grabar algo (entonces ese plano va en su bloque).
- Encuestas, cajas de preguntas, quizzes, reposts y resúmenes con lo grabado: noFilm, con su historia concreta (H2.2).
- Comprobación final antes de responder: cada publicación (P) y cada historia de cada pack (Hn.m) aparece en al menos un plano o en noFilm. No nos podemos dejar nada.
- Horas y duraciones orientativas. Ideas de planos cortas y orientativas: luego improvisamos.
- Qué tener listo: personas, comida o producto, material. Escribe en español de España, claro y práctico.`;
  const r = await callAssistant([{ role: 'user', content: ask }], buildContext(state, today), 'shooting_script');
  const tu = r.content.find((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use');
  const inp = tu?.input;
  if (!inp?.days?.length) throw new Error('Banano no ha devuelto el guion. Prueba otra vez.');
  const okRef = (x: unknown) => typeof x === 'string' && /^(P\d{1,2}|H\d{1,2}(\.\d)?)$/.test(x.trim().toUpperCase());
  const refsOf = (a: unknown) => (Array.isArray(a) ? a.filter(okRef).map((x: string) => x.trim().toUpperCase()) : []);
  const s: ShootScript = {
    at: new Date().toISOString(),
    days: inp.days.map((d: any) => ({
      title: String(d.title ?? ''), when: String(d.when ?? ''), time: d.time ? String(d.time) : undefined, intro: String(d.intro ?? ''),
      blocks: (d.blocks ?? []).map((b: any) => ({
        title: String(b.title ?? ''), time: b.time ? String(b.time) : undefined, dur: b.dur ? String(b.dur) : undefined, why: String(b.why ?? ''),
        refs: refsOf(b.refs),
        shots: (b.shots ?? []).map((x: any) => (typeof x === 'string' ? { text: x } : { text: String(x?.text ?? ''), refs: refsOf(x?.refs) })).filter((x: any) => x.text),
        need: b.need ? String(b.need) : undefined, tip: b.tip ? String(b.tip) : undefined,
      })),
    })),
    ready: (inp.ready ?? []).map((g: any) => ({ group: String(g.group ?? ''), items: (g.items ?? []).map(String) })).filter((g: any) => g.items.length),
    noFilm: (inp.noFilm ?? []).filter((x: any) => okRef(x.ref)).map((x: any) => ({ ref: String(x.ref).trim().toUpperCase(), why: String(x.why ?? '') })),
  };
  // Que no falte nada: lo que Banano se haya dejado se añade al final
  return completeScript(s, plan);
}

/* ---------- Caja de ideas ---------- */
export interface IdeaForAI { n: number; kind?: string; title?: string; desc?: string; link?: string; linkTitle?: string; image?: string; images?: string[]; caption?: string; hashtags?: string[] }
/** Banano mira las ideas nuevas (captura o miniatura y textos) y dice qué son, cómo se harían y en qué época encajan. */
export async function analyzeIdeas(state: AppState, today: ISODate, clientId: string, ideas: IdeaForAI[]) {
  const c = state.clients.find((x) => x.id === clientId);
  const content: Block[] = [{ type: 'text', text: `Ideas guardadas para ${c?.name} (id ${clientId}). Hoy es ${today}. Para cada una: qué es, cómo la haríamos para ${c?.name} con el móvil y si es de una época concreta (Navidad, verano, San Valentín…).` }];
  for (const i of ideas) {
    content.push({ type: 'text', text: `Idea ${i.n} · ${i.kind ?? 'sin tipo'}${i.title ? ` · ${i.title}` : ''}${i.desc ? ` · qué se ve: ${i.desc}` : ''}${i.linkTitle ? ` · ${i.linkTitle}` : ''}${i.caption ? ` · texto del post: «${i.caption.slice(0, 1200)}»` : ''}${i.hashtags?.length ? ` · hashtags: ${i.hashtags.slice(0, 25).join(' ')}` : ''}${i.link ? ` · ${i.link}` : ''}` });
    for (const im of [...(i.image ? [i.image] : []), ...(i.images ?? [])].slice(0, 4)) content.push(img(im));
  }
  const r = await callAssistant([{ role: 'user', content }], buildContext(state, today), 'analyze_ideas');
  const tu = r.content.find((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use');
  return ((tu?.input?.ideas ?? []) as { n: number; title?: string; summary: string; how: string; style?: string; season?: string; months?: number[] }[]).filter((x) => typeof x.n === 'number');
}

/** Banano lee un informe de resultados (texto de CSV/PDF o capturas) y apunta qué funciona. */
export async function learnPerformance(state: AppState, today: ISODate, clientId: string, input: { text?: string; images?: string[]; name: string }) {
  const c = state.clients.find((x) => x.id === clientId);
  const content: Block[] = [{ type: 'text', text: `Informe de resultados de ${c?.name} (${input.name}). Hoy es ${today}. Saca qué ha funcionado mejor y peor y por qué.${input.text ? `\n\n${input.text.slice(0, 24000)}` : ''}` }];
  for (const im of (input.images ?? []).slice(0, 6)) content.push(img(im));
  const r = await callAssistant([{ role: 'user', content }], buildContext(state, today), 'learn_performance');
  const tu = r.content.find((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use');
  const x = (tu?.input ?? {}) as { period?: string; summary?: string; top?: { what: string; why: string }[]; works?: string[]; avoid?: string[] };
  if (!x.summary) throw new Error('Banano no ha podido leer el informe. Probad con otro archivo o con capturas.');
  return { at: new Date().toISOString(), source: input.name, period: x.period, summary: x.summary, top: x.top ?? [], works: x.works ?? [], avoid: x.avoid ?? [] };
}

export interface ScoutResult {
  style: string;
  hashtags: { tag: string; why?: string }[];
  searches: { q: string; why?: string }[];
  ideas: { kind: 'Reel' | 'Carrusel'; title: string; summary: string; how: string; inspired?: string }[];
}
/** Banano repasa la biblioteca de una marca y propone qué buscar en Instagram e ideas en esa línea. */
export async function scoutLibrary(state: AppState, today: ISODate, clientId: string): Promise<ScoutResult> {
  const c = state.clients.find((x) => x.id === clientId);
  const refs = state.ideas.filter((i) => i.clientId === clientId && !i.inbox).slice(-40);
  const lines = refs.map((i, k) => `${k + 1}. ${i.kind ?? 'idea'} · ${i.title ?? i.text}${i.desc ? ` · qué se ve: ${i.desc}` : ''}${i.ai?.summary ? ` · ${i.ai.summary}` : ''}${i.ai?.style ? ` · estilo del copy: ${i.ai.style}` : ''}${i.caption ? ` · texto: ${i.caption.slice(0, 200).replace(/\n+/g, ' / ')}` : ''}${i.hashtags?.length ? ` · ${i.hashtags.slice(0, 8).join(' ')}` : ''}`);
  const content: Block[] = [{ type: 'text', text: `Biblioteca de referencias de ${c?.name} (id ${clientId}). Hoy es ${today}. Lo que tienen guardado:\n${lines.join('\n')}\n\nProponed dónde buscar más reels y carruseles de este estilo en Instagram (hashtags reales y búsquedas cortas, en español y, si encaja, en italiano o inglés) e ideas nuevas para ${c?.name} en esa línea.` }];
  const r = await callAssistant([{ role: 'user', content }], buildContext(state, today), 'library_scout');
  const tu = r.content.find((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use');
  const x = (tu?.input ?? {}) as Partial<ScoutResult>;
  return { style: x.style ?? '', hashtags: (x.hashtags ?? []).filter((h) => h?.tag), searches: (x.searches ?? []).filter((q) => q?.q), ideas: (x.ideas ?? []).filter((i) => i?.title) };
}

/* ---------- Subir publicaciones: repartir archivos ---------- */
export interface UploadTarget { id: string; client: string; date: string; time?: string; type: string; title: string; idea?: string }
export interface UploadPlan { assignments: { file: number; target: string; order: number }[]; unassigned: number[]; notes?: string }
/** Banano mira las miniaturas y el mensaje y dice a qué publicación va cada archivo. */
export async function assignUploads(state: AppState, today: ISODate, message: string, files: { n: number; video: boolean; secs?: number; thumb: string }[], targets: UploadTarget[]): Promise<UploadPlan> {
  const content: Block[] = [];
  files.forEach((f) => content.push({ type: 'text', text: `Archivo ${f.n}${f.video ? ` (vídeo${f.secs ? `, ${Math.round(f.secs)} s` : ''})` : ' (foto)'}:` }, img(f.thumb)));
  content.push({
    type: 'text',
    text: `Hoy es ${today}. Próximas publicaciones sin programar, por marca y fecha:\n${targets.map((t) => `- id ${t.id} · ${t.client} · ${t.date}${t.time ? ` ${t.time}` : ''} · ${t.type} · ${t.title}${t.idea ? ` · ${t.idea.slice(0, 160).replace(/\n+/g, ' / ')}` : ''}`).join('\n')}\n\nNuestro mensaje:\n${message.trim() || '(sin mensaje: repártelos por lo que se ve, en las publicaciones más próximas que encajen)'}\n\nReparte los archivos. «La próxima publicación de X» es la primera de la lista de esa marca. Las fotos del mismo tema van juntas en carrusel, en el orden más bonito (portada la mejor). Un reel lleva un vídeo. Si algo no está claro, déjalo sin colocar.`,
  });
  const r = await callAssistant([{ role: 'user', content }], buildContext(state, today), 'assign_uploads');
  const tu = r.content.find((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use');
  const x = (tu?.input ?? {}) as Partial<UploadPlan>;
  return { assignments: (x.assignments ?? []).filter((a) => a && targets.some((t) => t.id === a.target)), unassigned: x.unassigned ?? [], notes: x.notes };
}

/* ---------- Copys de «Subir publicaciones» ---------- */
export interface CopyPost { id: string; kind: string; date: string; title: string; idea?: string; thumbs: string[] }
export { analysisText, brandDossier } from '../domain/copies';
import { brandDossier } from '../domain/copies';


/** Banano escribe el copy de cada publicación mirando sus fotos. n = copys por publicación. */
export async function writeCopies(state: AppState, today: ISODate, clientId: string, posts: CopyPost[], n = 1, hint?: string) {
  const c = state.clients.find((x) => x.id === clientId);
  if (!c) return [];
  const content: Block[] = [{ type: 'text', text: `Marca: ${c.name} (id ${c.id}). Hoy es ${today}.\n\n${brandDossier(c, state.posts)}` }];
  for (const p of posts) {
    content.push({ type: 'text', text: `Publicación ${p.id} · ${p.kind} del ${p.date} · «${p.title}»${p.idea ? ` · idea: ${p.idea.slice(0, 900)}` : ''} · ${p.thumbs.length} foto(s)/vídeo(s):` });
    for (const t of p.thumbs.slice(0, 4)) content.push(img(t));
  }
  content.push({ type: 'text', text: `Escribe ${n === 1 ? 'el copy' : `${n} copys distintos`} de cada publicación, como lo escribiríamos nosotros para esta marca. Las fotos son para entender de qué va, no para describirlas.${hint ? ` Nos gustaría: ${hint}.` : ''}\n\n${COPY_REMINDER}` });
  const r = await callAssistant([{ role: 'user', content }], buildContext(state, today), 'write_copies');
  const tu = r.content.find((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use');
  const x = (tu?.input ?? {}) as { posts?: { id: string; options?: string[]; hashtags?: string[]; seen?: string }[] };
  // Los hashtags van dentro del copy, al final (todo junto para copiarlo de una vez)
  return (x.posts ?? [])
    .filter((p) => posts.some((q) => q.id === p.id) && p.options?.length)
    .map((p) => ({ ...p, options: (p.options ?? []).map((o) => withTags(o, p.hashtags)), hashtags: [] as string[] }));
}

export interface CopyTarget { id: string; brand: string; brandName: string; kind: string; date: string; title: string; idea?: string; seen?: string }
/** Banano decide a qué publicación va cada copy pegado. */
export async function matchCopies(state: AppState, today: ISODate, copies: string[], targets: CopyTarget[], brand?: string) {
  const content: Block[] = [{
    type: 'text',
    text: `Hoy es ${today}. Publicaciones próximas${brand ? ` de la marca ${brand}` : ''}:\n${targets.map((t) => `- id ${t.id} · ${t.brandName} (${t.brand}) · ${t.kind} del ${t.date} · «${t.title}»${t.idea ? ` · ${t.idea.slice(0, 160)}` : ''}${t.seen ? ` · en las fotos: ${t.seen}` : ''}`).join('\n')}\n\nCopys pegados:\n${copies.map((c, i) => `${i + 1}. ${c.slice(0, 900)}`).join('\n\n')}\n\nDi a qué publicación va cada copy. Si dudas entre varias, deja target vacío pero di la marca.`,
  }];
  const r = await callAssistant([{ role: 'user', content }], buildContext(state, today), 'match_copies');
  const tu = r.content.find((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use');
  const x = (tu?.input ?? {}) as { matches?: { copy: number; target?: string; brand?: string }[] };
  return (x.matches ?? []).map((m) => ({ i: m.copy - 1, target: targets.some((t) => t.id === m.target) ? m.target : undefined, brand: m.brand }));
}

/** Banano analiza a fondo la marca (ficha completa + copys) y lo deja guardado. */
export async function analyzeBrand(state: AppState, today: ISODate, c: Client): Promise<NonNullable<Client['analysis']>> {
  const content: Block[] = [{
    type: 'text',
    text: `Analiza a fondo la marca ${c.name} (id ${c.id}).\n\nFicha completa (lo escribimos nosotros):\n${(c.brief ?? '').slice(0, 20000) || '(vacía)'}\n\nLo más importante:\n${(c.knowledge ?? []).join('\n') || '(nada)'}\n\nCopys reales:\n${(c.lastCopies ?? []).slice(0, 25).map((x) => `«${x.text.slice(0, 700)}»`).join('\n') || '(ninguno)'}\n${c.pillars?.length ? `\nPilares: ${c.pillars.map((p) => p.name).join(', ')}` : ''}${c.performance ? `\nLo que ha funcionado: ${c.performance.summary}` : ''}\n\nQueremos entenderla tan bien que los copys parezcan escritos por alguien de dentro: cercanos, pensados para SEO local (Onda y la provincia de Castellón) y sin que suenen a IA.`,
  }];
  const r = await callAssistant([{ role: 'user', content }], buildContext(state, today), 'analyze_brand');
  const tu = r.content.find((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use');
  const x = (tu?.input ?? {}) as Partial<NonNullable<Client['analysis']>>;
  if (!x.summary || !x.voice) throw new Error('Banano no ha podido analizar la marca. Prueba otra vez.');
  return { at: new Date().toISOString(), summary: x.summary, personality: x.personality ?? '', audience: x.audience ?? '', voice: x.voice, words: x.words ?? [], avoid: x.avoid ?? [], facts: x.facts ?? [], seo: x.seo ?? [], hashtags: x.hashtags ?? [], gaps: x.gaps };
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
  return tu.input as { summary: string; intro?: any; title?: any; info?: any; color?: string; accent?: string; shade?: string; examples?: StoryDesign[]; rules?: string; fontsSeen?: string; layout?: string };
}

/** Banano separa las páginas de Canva: hechas (con texto encima) y sin usar (solo la foto). */
export async function sortStoryPages(state: AppState, today: ISODate, images: string[]): Promise<boolean[]> {
  const out: boolean[] = [];
  for (let s = 0; s < images.length; s += 20) {
    const batch = images.slice(s, s + 20);
    const content: Block[] = [];
    batch.forEach((d, i) => content.push({ type: 'text', text: `Imagen ${i + 1}:` }, img(d)));
    content.push({ type: 'text', text: 'Son páginas de un diseño de historias de Instagram. Para cada imagen, di si ya es una historia hecha (lleva texto, rótulos o el logo añadidos encima) o si es solo la foto, sin nada encima. El texto que forma parte de la foto (un cartel del local, la carta) no cuenta.' });
    const r = await callAssistant([{ role: 'user', content }], buildContext(state, today), 'sort_story_pages');
    const tu = r.content.find((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use');
    const pages = (tu?.input?.pages ?? []) as { i: number; done: boolean }[];
    batch.forEach((_, i) => out.push(!!pages.find((p) => p.i === i + 1)?.done));
  }
  return out;
}

/** Banano escribe los textos de cada historia nueva (tema y día ya decididos). */
export async function storyTexts(
  state: AppState, today: ISODate, clientId: string,
  kit: { examples: StoryDesign[]; rules?: string; summary?: string; keep?: string; vary?: string; lessons?: string[] },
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
${kit.keep ? `Lo que NO cambia nunca: ${kit.keep}\n` : ''}${kit.vary ? `Lo que sí tiene que variar: ${kit.vary}\n` : ''}${kit.lessons?.length ? `Correcciones que ya os hemos hecho (no repitáis estos fallos):\n- ${kit.lessons.slice(-20).join('\n- ')}\n` : ''}
Escribe una historia por cada una de estas, con el mismo tono, largo y composición que los ejemplos (mezcla las composiciones: titular arriba y logo abajo, logo arriba y titular abajo, saludo arriba y titular abajo…). No hace falta describir la foto. Usa el horario que te doy tal cual cuando lo haya y no pongas horario en las de comidas. Que no se repitan frases en días seguidos. Ningún bloque se queda pobre: si un bloque tiene texto, que lleve al menos dos partes (frase de entrada en cursiva + titular en negrita, o titular + línea pequeña); nunca un bloque con solo una frase suelta. Mira cada foto: si arriba es muy clara (plato blanco, pared, cielo), pon el texto principal abajo, y al revés.`,
  });
  items.forEach((p) => {
    content.push({ type: 'text', text: `Historia ${p.i} · ${p.weekday} ${p.date} · ${p.topic}${p.hours ? ` · horario: ${p.hours}` : ''}` });
    if (p.data) content.push(img(p.data));
  });
  const r = await callAssistant([{ role: 'user', content }], buildContext(state, today), 'story_texts');
  const tu = r.content.find((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use');
  return ((tu?.input?.stories ?? []) as (StoryDesign & { i: number })[]).filter((x) => typeof x.i === 'number');
}

/* ---------- Copys de todo el plan de una vez ---------- */
export interface PlanCopy { i: number; copy: string; cta?: string; hashtags: string[] }
export async function planCopies(state: AppState, today: ISODate, plan: ContentPlan): Promise<PlanCopy[]> {
  const c = state.clients.find((x) => x.id === plan.clientId);
  const refOf = (id?: string) => (id ? state.ideas.find((x) => x.id === id) : undefined);
  const items = plan.items
    .map((it, k) => {
      const ref = refOf(it.ideaId);
      const style = ref?.caption ? ` · Estilo de copy a imitar (el del post de referencia, adaptado a la marca, sin copiarlo): «${ref.caption.slice(0, 600).replace(/\n+/g, ' / ')}»${ref.hashtags?.length ? ` · Hashtags de la referencia: ${ref.hashtags.slice(0, 15).join(' ')}` : ''}` : '';
      return `${k + 1}. ${it.format} · ${it.concept} · ${it.pillar} · ${it.description}${style}`;
    })
    .join('\n');
  const ask = `Escribe el copy de cada publicación del plan de contenido de ${c?.name} (id ${plan.clientId}, mes ${plan.month}).
Publicaciones:
${items}

Un copy por publicación (las ${plan.items.length}), con el tono de la marca y variado entre sí: que no empiecen igual ni repitan estructura. Sin hashtags dentro del copy (van aparte).${c ? `\n\n${brandDossier(c, state.posts)}` : ''}\n\n${COPY_REMINDER}`;
  const r = await callAssistant([{ role: 'user', content: ask }], buildContext(state, today), 'plan_copies');
  const tu = r.content.find((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use');
  return ((tu?.input?.copies ?? []) as PlanCopy[])
    .filter((x) => x && typeof x.copy === 'string' && Number.isFinite(x.i))
    .map((x) => ({ ...x, copy: withTags(x.copy, x.hashtags), hashtags: [] }));
}

/* ---------- Memoria de marca que se llena sola ---------- */
export async function learnBrand(state: AppState, today: ISODate, clientId: string, material: string): Promise<string[]> {
  const c = state.clients.find((x) => x.id === clientId);
  const known = [...(c?.knowledge ?? []), ...(c?.autoKnowledge ?? []).map((k) => k.text)];
  const ask = `Marca: ${c?.name} (id ${clientId}).
Lo que ya sabemos (no lo repitas):
${known.map((k) => `- ${k}`).join('\n') || '(nada)'}

Material reciente:
${material.slice(0, 9000)}

Apunta solo lo nuevo que merezca la pena recordar (puede ser nada).`;
  const r = await callAssistant([{ role: 'user', content: ask }], buildContext(state, today), 'learn_brand');
  const tu = r.content.find((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use');
  return ((tu?.input?.facts ?? []) as string[]).map((x) => String(x).trim().slice(0, 180)).filter(Boolean);
}

/* ---------- Stories de reserva ---------- */
export async function storyBankIdeas(state: AppState, today: ISODate, clientId: string): Promise<{ text: string; kind: string }[]> {
  const c = state.clients.find((x) => x.id === clientId);
  const have = (c?.storyBank ?? []).map((s) => `- ${s.text}`).join('\n');
  const ask = `Propón stories de reserva para ${c?.name} (id ${clientId}), distintas de las que ya tenemos:\n${have || '(ninguna)'}`;
  const r = await callAssistant([{ role: 'user', content: ask }], buildContext(state, today), 'story_bank');
  const tu = r.content.find((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use');
  return (tu?.input?.ideas ?? []) as { text: string; kind: string }[];
}

/* ---------- «Esta no me gusta»: Banano corrige con los números marcados ---------- */
export interface StoryFixResult {
  top?: StoryDesign['top'] & { scale?: number; dy?: number };
  bottom?: StoryDesign['bottom'] & { scale?: number; dy?: number };
  logo?: StoryDesign['logo'];
  template?: { logoW?: number; top?: number; bottom?: number; introScale?: number; titleScale?: number; infoScale?: number; color?: string; accent?: string; shade?: 'ninguno' | 'bordes' | 'oscurecer' };
  changes: string;
  lesson?: string;
}
export async function fixStory(
  state: AppState, today: ISODate, clientId: string,
  shot: string, design: StoryDesign, tpl: { logoW: number; top: number; bottom: number; sizes: unknown; color: string; accent: string; shade: string },
  pins: { n: number; x: number; y: number; text: string }[], general: string, lessons: string[],
): Promise<StoryFixResult> {
  const c = state.clients.find((x) => x.id === clientId);
  const content: Block[] = [
    { type: 'text', text: `Historia de Instagram de ${c?.name ?? clientId} (1080×1920) que NO les gusta. Encima van círculos amarillos con números: cada número señala la parte de la que hablan.` },
    img(shot),
    {
      type: 'text',
      text: `Comentarios:\n${pins.map((p) => `${p.n}. (a ${Math.round(p.x * 100)}% del ancho y ${Math.round(p.y * 100)}% del alto) ${p.text || '(sin comentario: mira qué falla ahí)'}`).join('\n')}${general ? `\nEn general: ${general}` : ''}

Diseño actual de esta historia (JSON): ${JSON.stringify(design)}
Plantilla de la marca: logo ${tpl.logoW}px de ancho · línea de arriba ${tpl.top}px · línea de abajo ${tpl.bottom}px · tamaños ${JSON.stringify(tpl.sizes)} · texto ${tpl.color} · acento ${tpl.accent} · foto ${tpl.shade}.
${lessons.length ? `Ya aprendido antes:\n- ${lessons.slice(-15).join('\n- ')}\n` : ''}
Devuelve la historia corregida completa (top, bottom y logo, con los textos aunque no cambien). Si piden texto más grande, sube scale o el tamaño; si dicen que algo está muy abajo, mueve dy hacia arriba (negativo), etc. Si el fallo es de la plantilla, ponlo en template.`,
    },
  ];
  const r = await callAssistant([{ role: 'user', content }], buildContext(state, today), 'fix_story');
  const tu = r.content.find((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use');
  if (!tu?.input) throw new Error('Banano no ha podido corregirla. Prueba otra vez.');
  return tu.input as StoryFixResult;
}

/* ---------- Profesional: texto técnico dentro de cada foto ---------- */
const docCache = new Map<string, string>();
/** Lo que se puede leer de todos los PDFs técnicos de la marca (hasta ~50.000 letras en total, repartidas entre ellos). */
async function proDocsText(c: Client): Promise<string> {
  const docs = (c.pro?.docs ?? []).filter((d) => d.chars !== 0);
  if (!docs.length) return '';
  const { resolveMedia } = await import('./media');
  const { readPdfText } = await import('./pdfPoems');
  const out: string[] = [];
  for (const d of docs) {
    let txt = docCache.get(d.ref);
    if (txt === undefined) {
      try {
        const url = await resolveMedia(d.ref);
        const blob = url ? await (await fetch(url)).blob() : null;
        txt = blob ? (await readPdfText(new File([blob], d.name, { type: 'application/pdf' }), 40)).replace(/\s+/g, ' ').trim() : '';
      } catch { txt = ''; }
      docCache.set(d.ref, txt);
    }
    if (txt) out.push(`«${d.name}»:\n${txt.slice(0, Math.floor(50000 / docs.length))}`);
  }
  return out.join('\n\n');
}
export async function proTexts(
  state: AppState, today: ISODate, clientId: string,
  o: { topic: string; format: 'story' | 'carrusel'; count: number; idea?: string; current?: string[]; change?: string; only?: number; thumbs?: string[] },
): Promise<{ texts: string[]; topic?: string }> {
  const c = state.clients.find((x) => x.id === clientId);
  if (!c) throw new Error('Falta la marca');
  const docs = await proDocsText(c);
  const what = o.format === 'story' ? `${o.count} historia${o.count === 1 ? '' : 's'} seguidas` : o.count === 1 ? 'un post de una sola foto' : `un carrusel de ${o.count} fotos`;
  const content: Block[] = [{
    type: 'text',
    text: `Marca: ${c.name} (id ${c.id}). Hoy es ${today}.
${c.pro?.notes ? `Datos técnicos de la marca:\n${c.pro.notes.slice(0, 6000)}\n` : ''}${docs ? `Documentos técnicos de la marca (la fuente de verdad: no digas nada que los contradiga):\n${docs}\n` : ''}${c.brief ? `Ficha de la marca:\n${c.brief.slice(0, 4000)}\n` : ''}
Pieza: ${what}. Tema: ${o.topic || '(sin tema: elige uno útil para la marca y dilo en topic)'}.${o.idea ? `\nIdea de la pieza: ${o.idea.slice(0, 1500)}` : ''}

Escribe el texto que va escrito dentro de cada ${o.format === 'story' ? 'historia' : 'foto del carrusel'} (lo ponemos encima en Canva). No es el copy (va aparte).

Antes de escribir, entiende qué queremos conseguir con ESTA pieza (el tema y la idea que te damos) y escribe lo que mejor sirva para eso, como lo haría un buen profesional de redes que conoce la marca y su sector. No es un resumen de los documentos.
- Si el tema o la idea ya dicen cómo enfocarlo o qué va en cada foto, síguelo tal cual.
- Si no, elige tú el enfoque que más sentido tenga para ese tema (explicar algo, desmontar un mito, consejos, un paso a paso, qué se siente o qué se nota, problemas con los que la gente se identifica y cómo se solucionan, un antes y un después…). Que lo lea alguien de la calle y le aporte algo o le dé curiosidad.
- ${o.format === 'story' ? 'Historias: cortas (1 a 3 frases cada una), que se lean en 3 segundos y sigan un mismo hilo.' : o.count === 1 ? 'Una sola foto: un titular que enganche + 2-3 líneas con lo esencial.' : 'Carrusel: la 1 es la portada (el tema con gancho, corto); en medio, una idea por foto (título corto + 1-3 líneas) que vaya contando algo con hilo; la última cierra (una conclusión útil o una invitación natural, si encaja).'}
- Cuando encaje, di qué hace ${c.name} en eso (un servicio o prueba concreta), sin convertirlo en un anuncio.
- Los documentos y los datos técnicos son la base para no decir nada falso y para saber qué hace la marca: explícalo con tus palabras. No copies sus frases, no hagas listas de términos ni de síntomas y no llenes de cifras (como mucho un dato si sorprende de verdad, dicho fácil).
- Relaciones causa-efecto solo si tienen base (los documentos o lo que está bien establecido); dilo con prudencia («puede venir de», «muchas veces»). Nada inventado.
- Segunda persona, frases cortas, lenguaje de la calle con los términos justos. Sin emojis ni hashtags.
- Exactamente ${o.count} texto${o.count === 1 ? '' : 's'}, uno por ${o.format === 'story' ? 'historia' : 'foto'}, en orden, sin numerarlos.${o.thumbs?.length ? '\n- Te paso las fotos en orden: que cada texto encaje con su foto.' : ''}${o.current?.some((x) => x.trim()) ? `\n\nTextos actuales:\n${o.current.map((x, i) => `${i + 1}. ${x}`).join('\n')}` : ''}${o.change ? `\n\nCambia esto: ${o.change}${o.only ? ` (solo el texto ${o.only}; los demás, igual que están)` : ''}` : ''}`,
  }];
  (o.thumbs ?? []).slice(0, o.count).forEach((t, i) => content.push({ type: 'text', text: `Foto ${i + 1}:` }, img(t)));
  const r = await callAssistant([{ role: 'user', content }], buildContext(state, today), 'pro_texts');
  const tu = r.content.find((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use');
  const x = (tu?.input ?? {}) as { texts?: string[]; topic?: string };
  const texts = (x.texts ?? []).map((t) => String(t).replace(/^\s*\d+[.)-]\s*/, '').trim());
  if (!texts.length) throw new Error('Banano no ha podido escribirlos. Prueba otra vez.');
  while (texts.length < o.count) texts.push('');
  return { texts: texts.slice(0, o.count), topic: x.topic };
}

/** Cambia el copy que ya hay según lo que digáis («4 frases más largo», «2 párrafos más», «más cercano»…). */
export async function rewriteCopy(state: AppState, today: ISODate, clientId: string, copy: string, change: string, ctx: { kind?: string; title?: string; idea?: string }): Promise<string> {
  const c = state.clients.find((x) => x.id === clientId);
  if (!c) throw new Error('Falta la marca');
  const words = copy.trim().split(/\s+/).filter(Boolean).length;
  const content: Block[] = [{
    type: 'text',
    text: `Marca: ${c.name} (id ${c.id}). Hoy es ${today}.\n\n${brandDossier(c, state.posts)}\n\nPublicación: ${ctx.kind ?? 'post'} · «${ctx.title ?? ''}»${ctx.idea ? ` · idea: ${ctx.idea.slice(0, 1200)}` : ''}

Copy actual (${words} palabras):
«${copy.trim()}»

Cambio que piden: ${change}

Reescríbelo haciendo EXACTAMENTE ese cambio. Si piden «más largo» con una cantidad (frases, párrafos, líneas), añade justo esa cantidad, con contenido de verdad (no relleno ni repetir lo mismo). Si piden más largo sin cantidad, que tenga al menos un 50 % más. Mantén lo que funciona, el tema, el tono de la marca, los emojis con la misma medida y la llamada a la acción. Si añades texto, que siga hablando del tema de la publicación, con los datos que te damos. Que parezca escrito por Jenni o Sergio. Si el copy lleva hashtags al final, déjalos al final tal cual (salvo que pidan cambiarlos).`,
  }];
  const r = await callAssistant([{ role: 'user', content }], buildContext(state, today), 'rewrite_copy');
  const tu = r.content.find((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use');
  const out = String((tu?.input as { copy?: string } | undefined)?.copy ?? '').trim();
  if (!out) throw new Error('Banano no ha podido cambiarlo. Prueba otra vez.');
  return out;
}

/* ---------------- «Hablar con Banano de esta pieza» (conversación como con ChatGPT) ---------------- */
export interface PieceChatTurn { who: 'me' | 'banano'; text: string; texts?: string[]; copy?: string }
export interface PieceChatState { msgs: Msg[]; turns: PieceChatTurn[] }
export const emptyChat = (): PieceChatState => ({ msgs: [], turns: [] });

/** Manda un mensaje y devuelve la conversación con la respuesta de Banano (texto y, si la hay, la propuesta). */
export async function pieceChatSend(
  state: AppState, today: ISODate, clientId: string, mode: 'pro_chat' | 'copy_chat' | 'piece_chat', chat: PieceChatState, text: string,
  piece: { kind: string; title?: string; topic?: string; idea?: string; format?: 'story' | 'carrusel'; count?: number; current?: string[] | string; currentCopy?: string; thumbs?: string[] },
): Promise<PieceChatState> {
  if (!cloudEnabled) throw new Error('Banano solo funciona en la app real (con sesión iniciada).');
  const c = state.clients.find((x) => x.id === clientId);
  if (!c) throw new Error('Falta la marca');
  const now = [
    Array.isArray(piece.current) && piece.current.some((x) => x.trim()) ? `Textos que hay ahora en las fotos:\n${piece.current.map((x, i) => `${i + 1}. ${x || '(vacío)'}`).join('\n')}` : '',
    typeof piece.current === 'string' && piece.current.trim() ? `Copy que hay ahora:\n«${piece.current.trim()}»` : '',
    piece.currentCopy?.trim() ? `Copy que hay ahora:\n«${piece.currentCopy.trim()}»` : '',
  ].filter(Boolean).join('\n\n');
  const content: Block[] = [];
  const last = chat.msgs[chat.msgs.length - 1];
  // La propuesta anterior se da por vista (la API pide responder a cada herramienta)
  if (last?.role === 'assistant' && Array.isArray(last.content))
    for (const b of last.content) if (b.type === 'tool_use') content.push({ type: 'tool_result', tool_use_id: b.id, content: 'Propuesta mostrada en la app.' });
  if (!chat.msgs.length) {
    const docs = mode === 'pro_chat' || (mode === 'piece_chat' && c.pro?.on) ? await proDocsText(c) : '';
    const brand = mode === 'piece_chat'
      ? [`Marca: ${c.name}${c.kind ? ` (${c.kind})` : ''}.`, brandDossier(c, state.posts), c.pro?.on && c.pro.notes ? `Datos técnicos de la marca:\n${c.pro.notes.slice(0, 5000)}` : '', docs ? `Documentos de la marca (referencia para no decir nada falso):\n${docs.slice(0, 40000)}` : ''].filter(Boolean).join('\n\n')
      : mode === 'pro_chat'
      ? [`Marca: ${c.name}.`, c.brief ? `Ficha de la marca:\n${c.brief.slice(0, 5000)}` : '', c.pro?.notes ? `Datos técnicos de la marca:\n${c.pro.notes.slice(0, 5000)}` : '', docs ? `Documentos de la marca (referencia para no decir nada falso):\n${docs.slice(0, 40000)}` : ''].filter(Boolean).join('\n\n')
      : `Marca: ${c.name}.\n\n${brandDossier(c, state.posts)}`;
    content.push({ type: 'text', text: brand });
    const what = mode === 'piece_chat'
      ? `Publicación: ${piece.kind}${piece.format === 'carrusel' && (piece.count ?? 0) > 1 ? ` (carrusel de ${piece.count} fotos)` : piece.format === 'story' ? ` (${piece.count ?? 1} historia${(piece.count ?? 1) === 1 ? '' : 's'})` : ''}${piece.title ? ` · «${piece.title}»` : ''}${piece.topic && piece.topic !== piece.title ? ` · tema: ${piece.topic}` : ''}${piece.idea ? `\nLo que pone el plan de contenido sobre esta publicación:\n${piece.idea.slice(0, 3000)}` : ''}`
      : mode === 'pro_chat'
      ? `Pieza: ${piece.format === 'story' ? `${piece.count ?? 1} historias seguidas` : `carrusel de ${piece.count ?? 1} fotos`}${piece.topic ? ` · tema: ${piece.topic}` : ''}${piece.idea ? `\nIdea que tenemos apuntada: ${piece.idea.slice(0, 1200)}` : ''}`
      : `Publicación: ${piece.kind}${piece.title ? ` · «${piece.title}»` : ''}${piece.idea ? `\nIdea: ${piece.idea.slice(0, 1200)}` : ''}`;
    content.push({ type: 'text', text: what });
    (piece.thumbs ?? []).slice(0, 10).forEach((t, i) => content.push({ type: 'text', text: `Foto ${i + 1}:` }, img(t)));
  }
  content.push({ type: 'text', text: `${now ? `${now}\n\n` : ''}${text}` });
  const msgs: Msg[] = [...chat.msgs, { role: 'user', content }];
  const r = await apiFetch('/api/assistant', { messages: msgs, context: buildContext(state, today), mode });
  if (!r) throw new Error('Inicia sesión para usar a Banano.');
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `Error ${r.status}`);
  const blocks: Block[] = Array.isArray(j.content) ? j.content : [];
  const reply = blocks.filter((b): b is Extract<Block, { type: 'text' }> => b.type === 'text').map((b) => b.text).join('\n').trim();
  const input = blocks
    .filter((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use')
    .reduce((acc, b) => ({ ...acc, ...(unleak(b.input) as object) }), {} as { texts?: string[]; copy?: string });
  const texts = input.texts?.map((t) => String(t).replace(/^\s*\d+[.)-]\s*/, '').trim());
  const turn: PieceChatTurn = { who: 'banano', text: reply || (texts || input.copy ? 'Aquí lo tienes.' : 'No he podido responder; prueba otra vez.'), texts, copy: input.copy?.trim() };
  return { msgs: [...msgs, { role: 'assistant', content: blocks }], turns: [...chat.turns, { who: 'me', text }, turn] };
}
