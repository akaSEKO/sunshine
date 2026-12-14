// Proxy del ayudante: la app manda la conversación y el contexto; aquí se añade el
// prompt de sistema, las herramientas y la clave (secreto ANTHROPIC_API_KEY).
import { CREATOR_TOOLS, TOOLS, systemPrompt, type AssistantContext } from '../src/domain/assistant';
import { modelFor } from '../src/domain/aiModels';
import { chatSystem, toolsFor, type ChatMode } from '../src/domain/pieceChat';

/** Por si algo antiguo lo importa: el modelo por defecto del chat. */
export const ASSISTANT_MODEL = modelFor(undefined);

/** Quita trozos sueltos de emojis (medio emoji al recortar un texto): Anthropic rechaza esa petición
 * con «The request body is not valid JSON: unexpected end of hex escape». */
const LONE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
export function clean<T>(v: T): T {
  if (typeof v === 'string') return v.replace(LONE, '') as T;
  if (Array.isArray(v)) return v.map(clean) as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x)])) as T;
  return v;
}

/** Lo que ha gastado cada llamada (modelo y tokens), para el aviso del 95 % del saldo. */
export type Spent = { model: string; usage: any }[];

export async function assistant(key: string | undefined, body: any): Promise<{ status: number; data: unknown; spent?: Spent }> {
  if (!key) return { status: 503, data: { error: 'Falta el secreto ANTHROPIC_API_KEY en Cloudflare.' } };
  const ctx = clean(body?.context) as AssistantContext | undefined;
  const all: any[] = clean(Array.isArray(body?.messages) ? body.messages : []);
  // Recorta conversaciones largas empezando siempre por un mensaje del usuario sin resultados de herramientas
  let start = Math.max(0, all.length - 30);
  const plainUser = (m: any) => m?.role === 'user' && (typeof m.content === 'string' || !m.content.some((b: any) => b?.type === 'tool_result'));
  while (start < all.length && !plainUser(all[start])) start++;
  const messages = all.slice(start);
  if (!ctx || !messages.length) return { status: 400, data: { error: 'Petición incompleta' } };
  // «Hablar con Banano de esta pieza»: conversación libre con el modelo potente (como ChatGPT)
  if (body?.mode === 'pro_chat' || body?.mode === 'copy_chat' || body?.mode === 'piece_chat') return pieceChat(key, body.mode, ctx, messages, body?.models);
  // Herramientas del creador: solo se ofrecen cuando se piden (con fotos)
  const creator = CREATOR_TOOLS.find((t) => t.name === body.force);
  const forced = typeof body.force === 'string' ? (creator ?? TOOLS.find((t) => t.name === body.force)) : undefined;
  // Sonnet 5.5 y Opus 5.5 ya no aceptan «forzar» una herramienta (tool_choice tool/any → error 400).
  // En su lugar: solo se manda esa herramienta y se pide en las instrucciones que responda con ella.
  const tools = forced ? [forced] : TOOLS;
  const model = modelFor(typeof body.force === 'string' ? body.force : undefined, body?.models);
  const big = !/haiku/.test(model);
  // Caché de prompts: lo que se repite en cada petición (herramientas, instrucciones y la ficha de la marca)
  // se guarda 5 minutos en Anthropic y las siguientes lo leen a una fracción del precio.
  const cachedTools = tools.map((t, i) => (i === tools.length - 1 ? { ...t, cache_control: { type: 'ephemeral' } } : t));
  const system = splitSystem(systemPrompt(ctx));
  if (forced) system.push({ type: 'text', text: `Ahora responde SOLO llamando a la herramienta ${forced.name}, con todo lo que se te pide dentro de ella. No escribas texto aparte.` });
  const call = (msgs: any[]) =>
    fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model,
        // Que no se corte a medias (Sonnet/Opus piensan antes de escribir y eso también cuenta)
        max_tokens: body.force === 'propose_plan' ? 24000 : forced ? (big ? 16000 : 8000) : big ? 8000 : 4000,
        // Sonnet/Opus: pensar lo justo (por defecto piensan muchísimo: más lento y más caro)
        ...(big ? { output_config: { effort: forced ? 'medium' : 'low' } } : {}),
        system,
        tools: cachedTools,
        messages: cacheFirstBlock(msgs),
      }),
    });
  const spent: Spent = [];
  let r = await call(messages);
  let data = (await r.json().catch(() => ({}))) as any;
  if (data?.usage) spent.push({ model, usage: data.usage });
  // Si ha contestado con texto en vez de con la herramienta, se le pide otra vez (una sola)
  if (r.ok && forced && !data?.content?.some((b: any) => b?.type === 'tool_use' && b.name === forced.name)) {
    const again = [...messages, { role: 'assistant', content: data.content }, { role: 'user', content: `Usa ahora la herramienta ${forced.name} con todo lo que te he pedido.` }];
    const r2 = await call(again);
    const d2 = (await r2.json().catch(() => ({}))) as any;
    if (d2?.usage) spent.push({ model, usage: d2.usage });
    if (r2.ok) { r = r2; data = d2; }
  }
  if (!r.ok) {
    const msg: string = data?.error?.message ?? `Error ${r.status}`;
    if (/credit balance|billing|purchase credits|too low/i.test(msg))
      return { status: 402, data: { error: 'Se han acabado los créditos de Banano. Recargad en la consola de Anthropic (platform.claude.com → Billing) y vuelve a funcionar al momento.', credits: true } };
    return { status: 502, data: { error: r.status === 401 ? 'La clave ANTHROPIC_API_KEY no es válida.' : r.status === 429 ? 'Demasiadas peticiones; prueba en un momento.' : r.status === 529 || r.status === 503 ? 'Claude está saturado ahora mismo; prueba en un minuto.' : msg } };
  }
  return { status: 200, data: { content: data.content, stop_reason: data.stop_reason }, spent };
}

/** Marca para caché el primer bloque largo de la primera petición (suele ser la ficha de la marca). */
function cacheFirstBlock(messages: any[]): any[] {
  const i = messages.findIndex((m) => m.role === 'user');
  if (i < 0) return messages;
  const m = messages[i];
  if (typeof m.content === 'string') {
    if (m.content.length < 4000) return messages;
    const out = [...messages];
    out[i] = { ...m, content: [{ type: 'text', text: m.content, cache_control: { type: 'ephemeral' } }] };
    return out;
  }
  const k = m.content.findIndex((b: any) => b?.type === 'text' && typeof b.text === 'string' && b.text.length >= 4000);
  if (k < 0) return messages;
  const out = [...messages];
  out[i] = { ...m, content: m.content.map((b: any, j: number) => (j === k ? { ...b, cache_control: { type: 'ephemeral' } } : b)) };
  return out;
}

/** Instrucciones en dos trozos: lo fijo (se guarda en caché) y lo que cambia a cada rato (pantalla y tareas de hoy). */
function splitSystem(full: string): { type: 'text'; text: string; cache_control?: { type: 'ephemeral' } }[] {
  const screen = full.match(/ Pantalla actual: [^\n]*/)?.[0] ?? '';
  const base = full.replace(screen, '');
  const i = base.indexOf('\nTareas de hoy (id');
  const fixed = i >= 0 ? base.slice(0, i) : base;
  const live = `${screen.trim()}${i >= 0 ? base.slice(i) : ''}`.trim();
  return [
    { type: 'text' as const, text: fixed, cache_control: { type: 'ephemeral' as const } },
    ...(live ? [{ type: 'text' as const, text: live }] : []),
  ];
}

async function pieceChat(key: string, mode: ChatMode, ctx: AssistantContext, messages: any[], prefs: unknown): Promise<{ status: number; data: unknown; spent?: Spent }> {
  const model = modelFor(mode === 'copy_chat' ? 'write_copies' : 'pro_texts', prefs as any);
  const who = ctx.me === 'sergio' ? 'Sergio' : 'Jenni';
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      max_tokens: 12000,
      ...(/haiku/.test(model) ? {} : { output_config: { effort: 'medium' } }),
      system: [{ type: 'text', text: chatSystem(mode, who), cache_control: { type: 'ephemeral' } }],
      tools: toolsFor(mode).map((t, i, a) => (i === a.length - 1 ? { ...t, cache_control: { type: 'ephemeral' } } : t)),
      messages: cacheFirstBlock(messages),
    }),
  });
  const data = (await r.json().catch(() => ({}))) as any;
  const spent: Spent = data?.usage ? [{ model, usage: data.usage }] : [];
  if (!r.ok) {
    const msg: string = data?.error?.message ?? `Error ${r.status}`;
    if (/credit balance|billing|purchase credits|too low/i.test(msg))
      return { status: 402, data: { error: 'Se han acabado los créditos de Banano. Recargad en la consola de Anthropic (platform.claude.com → Billing) y vuelve a funcionar al momento.', credits: true } };
    return { status: 502, data: { error: r.status === 429 ? 'Demasiadas peticiones; prueba en un momento.' : r.status === 529 || r.status === 503 ? 'Claude está saturado ahora mismo; prueba en un minuto.' : msg } };
  }
  return { status: 200, data: { content: data.content, stop_reason: data.stop_reason }, spent };
}
