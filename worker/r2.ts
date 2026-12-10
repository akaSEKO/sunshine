// Vídeos grandes en Cloudflare R2 (solo si el cubo está enlazado como MEDIA en wrangler.jsonc).
// Subida en trozos desde el móvil, enlaces firmados que caducan (para la app y para Metricool) y borrado.
import type { SupabaseClient } from '@supabase/supabase-js';

// Lo mínimo de R2 que se usa (así no hace falta el paquete de tipos de Cloudflare)
interface R2Obj { body: ReadableStream; size: number; httpMetadata?: { contentType?: string }; range?: { offset?: number; length?: number } }
interface R2Multi { uploadPart(n: number, body: ReadableStream | ArrayBuffer): Promise<{ partNumber: number; etag: string }>; complete(parts: { partNumber: number; etag: string }[]): Promise<unknown>; abort(): Promise<void> }
export interface R2Bucket {
  get(key: string, opts?: { range?: { offset: number; length?: number } }): Promise<R2Obj | null>;
  head(key: string): Promise<{ size: number; httpMetadata?: { contentType?: string } } | null>;
  delete(keys: string | string[]): Promise<void>;
  createMultipartUpload(key: string, opts?: { httpMetadata?: { contentType?: string } }): Promise<{ key: string; uploadId: string }>;
  resumeMultipartUpload(key: string, uploadId: string): R2Multi;
}
export interface R2Env { MEDIA?: R2Bucket; MEDIA_MAX_MB?: string }

const K_SIGN = 'r2_sign_key';
const enc = new TextEncoder();
const b64url = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function signKey(sb: SupabaseClient): Promise<CryptoKey> {
  let raw = (await sb.from('app_secrets').select('value').eq('key', K_SIGN).maybeSingle()).data?.value as string | undefined;
  if (!raw) {
    raw = b64url(crypto.getRandomValues(new Uint8Array(32)));
    await sb.from('app_secrets').upsert({ key: K_SIGN, value: raw }, { onConflict: 'key', ignoreDuplicates: true });
    raw = ((await sb.from('app_secrets').select('value').eq('key', K_SIGN).maybeSingle()).data?.value as string | undefined) ?? raw;
  }
  return crypto.subtle.importKey('raw', enc.encode(raw), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
const sig = async (k: CryptoKey, key: string, exp: number) => b64url(await crypto.subtle.sign('HMAC', k, enc.encode(`${key}|${exp}`)));
const okKey = (k: string) => /^\d{4}\/\d{2}\/[0-9a-f-]{36}\.[a-z0-9]{2,5}$/.test(k);

/** Enlace que se puede abrir sin sesión hasta que caduca (la app: 1 hora; Metricool: 7 días). */
export async function r2SignedUrl(sb: SupabaseClient, origin: string, key: string, seconds = 3600): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + seconds;
  return `${origin}/api/r2/f/${key}?e=${exp}&s=${await sig(await signKey(sb), key, exp)}`;
}

/** GET público con firma (admite Range para que los vídeos se puedan adelantar). */
export async function r2Serve(sb: SupabaseClient, env: R2Env, req: Request, key: string): Promise<Response> {
  if (!env.MEDIA || !okKey(key)) return new Response('No encontrado', { status: 404 });
  const u = new URL(req.url);
  const exp = Number(u.searchParams.get('e'));
  if (!exp || exp < Date.now() / 1000 || u.searchParams.get('s') !== (await sig(await signKey(sb), key, exp))) return new Response('Enlace caducado', { status: 403 });
  const range = req.headers.get('Range')?.match(/bytes=(\d+)-(\d*)/);
  const head = await env.MEDIA.head(key);
  if (!head) return new Response('No encontrado', { status: 404 });
  const type = head.httpMetadata?.contentType ?? 'application/octet-stream';
  if (range) {
    const start = Number(range[1]);
    const end = range[2] ? Math.min(Number(range[2]), head.size - 1) : head.size - 1;
    const obj = await env.MEDIA.get(key, { range: { offset: start, length: end - start + 1 } });
    if (!obj) return new Response('No encontrado', { status: 404 });
    return new Response(obj.body, { status: 206, headers: { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${head.size}`, 'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=3600' } });
  }
  const obj = await env.MEDIA.get(key);
  if (!obj) return new Response('No encontrado', { status: 404 });
  return new Response(obj.body, { headers: { 'Content-Type': type, 'Content-Length': String(head.size), 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=3600' } });
}

const extOf = (name: string, type: string) => (/\.([a-z0-9]{2,5})$/i.exec(name)?.[1] ?? (type.split('/')[1] || 'bin')).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin';

/** Rutas con sesión: empezar, subir un trozo, terminar, firmar y borrar. */
export async function r2Api(sb: SupabaseClient, env: R2Env, req: Request, path: string, body: any): Promise<Response | null> {
  const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  if (path === '/api/media/limits') return json({ r2: !!env.MEDIA, maxMB: Number(env.MEDIA_MAX_MB) || 50 });
  if (!path.startsWith('/api/r2/')) return null;
  if (!env.MEDIA) return json({ error: 'Los vídeos grandes todavía no están activados.' }, 400);
  const B = env.MEDIA;
  if (path === '/api/r2/start') {
    const type = String(body?.type ?? 'application/octet-stream').slice(0, 80);
    const now = new Date();
    const key = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${crypto.randomUUID()}.${extOf(String(body?.name ?? ''), type)}`;
    const m = await B.createMultipartUpload(key, { httpMetadata: { contentType: type } });
    return json({ key, uploadId: m.uploadId });
  }
  if (path === '/api/r2/part') {
    const u = new URL(req.url);
    const key = u.searchParams.get('key') ?? '';
    const n = Number(u.searchParams.get('n'));
    if (!okKey(key) || !n || !req.body) return json({ error: 'Trozo no válido' }, 400);
    const part = await B.resumeMultipartUpload(key, u.searchParams.get('uploadId') ?? '').uploadPart(n, req.body);
    return json(part);
  }
  if (path === '/api/r2/finish') {
    const key = String(body?.key ?? '');
    if (!okKey(key)) return json({ error: 'Archivo no válido' }, 400);
    const m = B.resumeMultipartUpload(key, String(body?.uploadId ?? ''));
    if (body?.abort) { await m.abort(); return json({ ok: true }); }
    await m.complete((body?.parts ?? []) as { partNumber: number; etag: string }[]);
    return json({ ref: `r2:${key}` });
  }
  if (path === '/api/r2/sign') {
    const key = String(body?.key ?? '');
    if (!okKey(key)) return json({ error: 'Archivo no válido' }, 400);
    return json({ url: await r2SignedUrl(sb, new URL(req.url).origin, key) });
  }
  if (path === '/api/r2/delete') {
    const keys = ((body?.keys ?? []) as string[]).filter(okKey).slice(0, 200);
    if (keys.length) await B.delete(keys);
    return json({ ok: true, deleted: keys.length });
  }
  return json({ error: 'No encontrado' }, 404);
}
