// Memoria de marca automática: una vez a la semana por marca, Banano repasa lo nuevo (planes, copys,
// la biblioteca de Instagram, lo que dice el cliente en su enlace y las notas) y apunta lo que merece la pena recordar.
import type { AppState, Client } from '../domain/types';
import type { ISODate } from '../domain/dates';
import { learnBrand } from './assistant';

const WEEK = 7 * 86400_000;
const DAY_KEY = 'sunshine.memoria.auto';

export function materialFor(state: AppState, c: Client, since?: string): string {
  const after = (iso?: string) => !since || (!!iso && iso > since);
  const out: string[] = [];
  for (const p of state.plans.filter((p) => p.clientId === c.id && after(p.createdAt))) {
    out.push(`Plan de ${p.month}: ${p.items.map((i) => `${i.format} «${i.concept}» (${i.pillar})`).join('; ')}`);
  }
  for (const x of (c.lastCopies ?? []).filter((x) => after(x.at)).slice(0, 8)) out.push(`Copy publicado: ${x.text.slice(0, 500)}`);
  for (const i of state.ideas.filter((i) => i.clientId === c.id && !i.inbox && after(i.createdAt)).slice(0, 15)) {
    out.push(`Referencia guardada (${i.kind ?? 'idea'}): ${i.title ?? i.text}${i.desc ? ` · qué se ve: ${i.desc}` : ''}${i.caption ? ` · texto: ${i.caption.slice(0, 240)}` : ''}${i.hashtags?.length ? ` · ${i.hashtags.slice(0, 10).join(' ')}` : ''}`);
  }
  const taskIds = new Set(Object.values(state.tasks).filter((t) => t.clientId === c.id).map((t) => t.id));
  for (const n of state.notes.filter((n) => n.taskId && taskIds.has(n.taskId) && after(n.createdAt)).slice(-20)) {
    out.push(`${n.byClient ? 'El cliente dice' : 'Nota del equipo'}: ${n.text.slice(0, 300)}`);
  }
  return out.join('\n');
}

/** ¿Toca aprender de esta marca? (hay material nuevo y hace más de una semana) */
export const dueToLearn = (state: AppState, c: Client, now = Date.now()) =>
  !c.archived && (!c.learnedAt || now - Date.parse(c.learnedAt) > WEEK) && materialFor(state, c, c.learnedAt).length > 40;

export async function learnNow(state: AppState, today: ISODate, c: Client): Promise<{ text: string; at: string }[]> {
  const material = materialFor(state, c, c.learnedAt);
  if (!material) return [];
  const facts = await learnBrand(state, today, c.id, material);
  const at = new Date().toISOString();
  const have = new Set([...(c.knowledge ?? []), ...(c.autoKnowledge ?? []).map((k) => k.text)].map((x) => x.toLowerCase()));
  return facts.filter((f) => !have.has(f.toLowerCase())).map((text) => ({ text, at }));
}

/** Una vez al día y por dispositivo: repasa las marcas que tocan (de una en una, sin prisa). */
export async function autoLearn(state: AppState, today: ISODate, save: (id: string, p: Partial<Client>) => void): Promise<number> {
  try {
    if (localStorage.getItem(DAY_KEY) === today) return 0;
    localStorage.setItem(DAY_KEY, today);
  } catch {
    return 0;
  }
  let n = 0;
  for (const c of state.clients.filter((c) => dueToLearn(state, c))) {
    try {
      const add = await learnNow(state, today, c);
      save(c.id, { autoKnowledge: [...(c.autoKnowledge ?? []), ...add].slice(-40), learnedAt: new Date().toISOString() });
      n += add.length;
    } catch {
      break; // sin conexión o sin ayudante: otro día
    }
  }
  return n;
}
