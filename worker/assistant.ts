// Proxy del ayudante: la app manda la conversación y el contexto; aquí se añade el
// prompt de sistema, las herramientas y la clave (secreto ANTHROPIC_API_KEY).
import { CREATOR_TOOLS, TOOLS, systemPrompt, type AssistantContext } from '../src/domain/assistant';

export const ASSISTANT_MODEL = 'claude-haiku-5-5';

/** Quita trozos sueltos de emojis (medio emoji al recortar un texto): Anthropic rechaza esa petición
 * con «The request body is not valid JSON: unexpected end of hex escape». */
const LONE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
export function clean<T>(v: T): T {
  if (typeof v === 'string') return v.replace(LONE, '') as T;
  if (Array.isArray(v)) return v.map(clean) as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x)])) as T;
  return v;
}

export async function assistant(key: string | undefined, body: any): Promise<{ status: number; data: unknown }> {
  if (!key) return { status: 503, data: { error: 'Falta el secreto ANTHROPIC_API_KEY en Cloudflare.' } };
  const ctx = clean(body?.context) as AssistantContext | undefined;
  const all: any[] = clean(Array.isArray(body?.messages) ? body.messages : []);
  // Recorta conversaciones largas empezando siempre por un mensaje del usuario sin resultados de herramientas
  let start = Math.max(0, all.length - 30);
  const plainUser = (m: any) => m?.role === 'user' && (typeof m.content === 'string' || !m.content.some((b: any) => b?.type === 'tool_result'));
  while (start < all.length && !plainUser(all[start])) start++;
  const messages = all.slice(start);
  if (!ctx || !messages.length) return { status: 400, data: { error: 'Petición incompleta' } };
  // Herramientas del creador: solo se ofrecen cuando se piden (con fotos)
  const creator = CREATOR_TOOLS.find((t) => t.name === body.force);
  const tools = creator ? [creator] : TOOLS;
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: ASSISTANT_MODEL,
      // Que no se corte a medias (un copy por pieza de un plan entero necesita espacio)
      max_tokens: body.force === 'propose_plan' ? 12000 : creator || body.force ? 8000 : 4000,
      system: systemPrompt(ctx),
      tools,
      ...(typeof body.force === 'string' && tools.some((t) => t.name === body.force) ? { tool_choice: { type: 'tool', name: body.force } } : {}),
      messages,
    }),
  });
  const data = (await r.json().catch(() => ({}))) as any;
  if (!r.ok) {
    const msg = data?.error?.message ?? `Error ${r.status}`;
    return { status: 502, data: { error: r.status === 401 ? 'La clave ANTHROPIC_API_KEY no es válida.' : r.status === 429 ? 'Demasiadas peticiones; prueba en un momento.' : msg } };
  }
  return { status: 200, data: { content: data.content, stop_reason: data.stop_reason } };
}
