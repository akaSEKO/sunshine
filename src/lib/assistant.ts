// Comunicación con el ayudante (Claude) a través del servidor de Sunshine.
import type { AppState, Task } from '../domain/types';
import type { AssistantContext } from '../domain/assistant';
import { capitalize, weekdayName, weekday, type ISODate } from '../domain/dates';
import { forUser, isPiece, kindLabel, pieceState } from '../domain/selectors';
import { apiFetch } from './notify';
import { cloudEnabled } from './supabase';

export type Block =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: any }
  | { type: 'tool_result'; tool_use_id: string; content: string; is_error?: boolean };
export interface Msg { role: 'user' | 'assistant'; content: string | Block[] }

export function taskLine(state: AppState, t: Task) {
  const c = state.clients.find((x) => x.id === t.clientId)?.name;
  const st = isPiece(t) ? pieceState(t) : t.status;
  return `${t.id} · ${c ? c + ' · ' : ''}${t.title} (${kindLabel(t)}) · ${t.assignee} · ${st}${t.time ? ` · ${t.time}` : ''}`;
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
