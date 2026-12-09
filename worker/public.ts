// Entrada pública (sin sesión), protegida por un enlace secreto de cada uno:
// - /api/inbox?k=<token>: el atajo del iPhone «Enviar a Sunshine» guarda un post de Instagram en la biblioteca
//   (con su texto, hashtags, portada y la captura si la manda), o un texto suelto en Ideas Flash.
// Sunshine es solo para el equipo: no hay ninguna página para clientes.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ContentIdea, FlashNote, UserId } from '../src/domain/types';
import { igCode, igInfo, imageDataUrl } from './instagram';

const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const okToken = (t: string) => /^[A-Za-z0-9_-]{16,64}$/.test(t);

/** Sube una imagen (data URL o base64) al almacén de archivos y devuelve su referencia «sb:…». */
async function storeImage(sb: SupabaseClient, raw: string): Promise<string | undefined> {
  const m = /^data:([^;]+);base64,(.*)$/s.exec(raw);
  const type = m?.[1] ?? 'image/jpeg';
  const b64 = (m?.[2] ?? raw).replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/=]+$/.test(b64) || b64.length > 2_800_000) return undefined;
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const d = new Date();
  const path = `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${crypto.randomUUID()}.${type === 'image/png' ? 'png' : 'jpg'}`;
  const { error } = await sb.storage.from('media').upload(path, bytes, { contentType: type, upsert: false });
  return error ? undefined : `sb:${path}`;
}

const firstUrl = (s: string) => /https?:\/\/[^\s"'<>]+/i.exec(s)?.[0];

/** Atajo del iPhone: un post de Instagram (o cualquier enlace o captura) va a la biblioteca, sin marca todavía;
 *  al abrir Sunshine se elige la marca y si es reel o carrusel. Un texto suelto va a Ideas Flash. */
export async function inbox(sb: SupabaseClient, key: string, body: any): Promise<{ status: number; data: unknown }> {
  if (!okToken(key)) return { status: 401, data: { error: 'Atajo no válido' } };
  const { data } = await sb.from('app_secrets').select('key,value').like('key', 'atajo:%');
  const row = (data ?? []).find((r: any) => r.value?.token === key);
  if (!row) return { status: 401, data: { error: 'Atajo no válido: créalo de nuevo en Sunshine → Ajustes → Atajos del iPhone' } };
  const member = String(row.key).slice(6) as UserId;
  const raw = [body?.url, body?.text, body?.input].map((x) => (typeof x === 'string' ? x.trim() : Array.isArray(x) ? x.join('\n') : '')).filter(Boolean).join('\n').slice(0, 4000);
  const image = typeof body?.image === 'string' && body.image.length > 100 ? body.image : undefined;
  const link = firstUrl(raw);
  if (!link && !image) {
    if (!raw) return { status: 400, data: { error: 'No ha llegado nada' } };
    const f: FlashNote = { id: rid(), text: `📲 ${raw}`, createdAt: new Date().toISOString(), createdBy: member, attachments: [] };
    const { error } = await sb.from('flash').insert({ id: f.id, data: f });
    if (error) return { status: 500, data: { error: error.message } };
    return { status: 200, data: { ok: true, message: 'Guardado en Ideas Flash ✓' } };
  }
  // El mismo post enviado dos veces no se duplica
  const code = link ? igCode(link) : undefined;
  if (link && !image) {
    const { data: dup } = await sb.from('ideas').select('id').ilike('data->>link', code ? `%/${code}%` : link.split('?')[0] + '%').limit(1);
    if (dup?.length) return { status: 200, data: { ok: true, message: 'Ya estaba guardado en Sunshine ✓' } };
  }
  const isIg = !!link && /instagram\.com/i.test(link);
  const ig = isIg ? await igInfo(link!).catch(() => ({}) as Awaited<ReturnType<typeof igInfo>>) : {};
  const cover = ig.cover ? await imageDataUrl(ig.cover).catch(() => undefined) : undefined;
  const [thumb, shot] = await Promise.all([cover ? storeImage(sb, cover) : undefined, image ? storeImage(sb, image) : undefined]);
  const kind: ContentIdea['kind'] = link && /\/(reel|reels|tv)\//i.test(link) ? 'Reel' : link && /\/p\//i.test(link) ? 'Carrusel' : undefined;
  const idea: ContentIdea = {
    id: rid(), clientId: '', text: '', createdAt: new Date().toISOString(), createdBy: member, inbox: true,
    kind, link, caption: ig.caption, hashtags: ig.hashtags?.length ? ig.hashtags : undefined, thumb, shot,
    linkTitle: ig.author ? `@${ig.author}` : undefined,
  };
  const { error } = await sb.from('ideas').insert({ id: idea.id, data: idea });
  if (error) return { status: 500, data: { error: error.message } };
  const got = [ig.caption ? 'texto' : '', thumb ? 'portada' : '', shot ? 'captura' : ''].filter(Boolean);
  return { status: 200, data: { ok: true, message: `Guardado en Sunshine ✓${got.length ? ` (${got.join(', ')})` : ''}` } };
}

/** Crea (o cambia) el enlace secreto del atajo de una persona. */
export async function shortcutToken(sb: SupabaseClient, me: UserId, renew: boolean): Promise<string> {
  const key = `atajo:${me}`;
  if (!renew) {
    const { data } = await sb.from('app_secrets').select('value').eq('key', key).maybeSingle();
    if (data?.value?.token) return data.value.token as string;
  }
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  const token = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  await sb.from('app_secrets').upsert({ key, value: { token } }, { onConflict: 'key' });
  return token;
}
