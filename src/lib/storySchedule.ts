// Historias hechas en el Creador → directas a Metricool (una por día, a la hora de la marca).
import type { AppState, Client, Rule, StoryTemplate } from '../domain/types';
import type { StoryFixResult } from './assistant';
import { apiFetch } from './notify';
import { uploadMedia } from './media';
import { marksOf, toggleMark } from './marks';

const pad = (n: number) => String(n).padStart(2, '0');

/** Hora a la que se programan las historias de una marca: la de su regla («antes de las 10» → 9:00). */
export function storyTimeOf(rule?: Rule): string {
  const t = rule?.time;
  if (!t || !/^\d{1,2}:\d{2}$/.test(t)) return '09:00';
  if (rule?.timeMode !== 'antes') return t.padStart(5, '0');
  const [h, m] = t.split(':').map(Number);
  const x = Math.max(7 * 60, h * 60 + m - 60);
  return `${pad(Math.floor(x / 60))}:${pad(x % 60)}`;
}

export const storyRuleOf = (state: AppState, clientId: string) =>
  state.rules.find((r) => r.clientId === clientId && r.type === 'story' && r.active);

/** Sube una historia ya hecha y la programa en Metricool. Devuelve el id o lanza el motivo. */
export async function scheduleStory(client: Client, image: Blob, date: string, time: string): Promise<string> {
  if (!client.metricoolBlogId) throw new Error(`${client.name} no está en Metricool`);
  const ref = await uploadMedia(new File([image], `historia-${date}.jpg`, { type: 'image/jpeg' }), 2160, true);
  const r = await apiFetch('/api/metricool/schedule', {
    blogId: client.metricoolBlogId, networks: ['instagram', 'facebook'], type: 'STORY', fbType: 'STORY', text: '',
    media: [ref], dateTime: `${date}T${time}`, autoPublish: true, draft: false,
  });
  if (!r) throw new Error('Inicia sesión para programar.');
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `Error ${r.status}`);
  return j.id ?? 'ok';
}

/** Marca como programada la tarea de historia de ese día (para que Sunshine lo sepa). */
export function markStoryDone(api: any, state: AppState, clientId: string, date: string, id: string, time: string) {
  const t = Object.values(state.tasks).find((x) => x.clientId === clientId && x.kind === 'story' && x.action === 'subir' && x.date === date && x.status === 'pendiente');
  if (!t) return;
  api.patchPost(t.id, { metricool: { at: new Date().toISOString(), by: state.currentUser, ok: true, id, when: `${date}T${time}` } });
  if (!marksOf(t).programado) toggleMark(api, state, t, 'programado', true);
}

/** Aplica a la plantilla lo que Banano ha corregido (cuando el fallo era de todas). */
export function applyTemplateFix(t: StoryTemplate, f: NonNullable<StoryFixResult['template']>): StoryTemplate {
  const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  const sc = (v: number | undefined) => (typeof v === 'number' && v > 0 ? clamp(v, 0.5, 2) : 1);
  const [i, ti, n] = [sc(f.introScale), sc(f.titleScale), sc(f.infoScale)];
  const sizes = Object.fromEntries(Object.entries(t.sizes).map(([k, [a, b, c]]) => [k, [Math.round(a * i), Math.round(b * ti), Math.round(c * n)]])) as StoryTemplate['sizes'];
  return {
    ...t,
    sizes,
    logoW: typeof f.logoW === 'number' ? clamp(Math.round(f.logoW), 100, 600) : t.logoW,
    top: typeof f.top === 'number' ? clamp(Math.round(f.top), 0, 700) : t.top,
    bottom: typeof f.bottom === 'number' ? clamp(Math.round(f.bottom), 1200, 1920) : t.bottom,
    color: /^#[0-9a-f]{3,8}$/i.test(f.color ?? '') ? f.color! : t.color,
    accent: /^#[0-9a-f]{3,8}$/i.test(f.accent ?? '') ? f.accent! : t.accent,
    shade: f.shade ?? t.shade,
  };
}
