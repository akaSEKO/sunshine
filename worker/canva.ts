// Canva (Connect API): traer las páginas de un diseño de historias para el Creador.
// Hace falta una integración de Canva (Canva Developers → Your integrations) con sus dos claves como secretos
// de Cloudflare: CANVA_CLIENT_ID y CANVA_CLIENT_SECRET. Nada de esto va en el código.
import type { SupabaseClient } from '@supabase/supabase-js';

export interface CanvaEnv {
  CANVA_CLIENT_ID?: string;
  CANVA_CLIENT_SECRET?: string;
}

const API = 'https://api.canva.com/rest/v1';
const AUTH = 'https://www.canva.com/api/oauth/authorize';
const SCOPES = 'design:meta:read design:content:read';
const K_PENDING = 'canva_pending';
const K_TOKENS = 'canva_tokens';

interface Tokens { access_token: string; refresh_token?: string; expires_at?: number }

const get = async <T>(sb: SupabaseClient, key: string): Promise<T | null> =>
  ((await sb.from('app_secrets').select('value').eq('key', key).maybeSingle()).data?.value as T | undefined) ?? null;
const put = (sb: SupabaseClient, key: string, value: unknown) => sb.from('app_secrets').upsert({ key, value }, { onConflict: 'key' });
const del = (sb: SupabaseClient, key: string) => sb.from('app_secrets').delete().eq('key', key);
const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomStr = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));
const sha256 = async (s: string) => b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))));

export const canvaConfigured = (env: CanvaEnv) => !!(env.CANVA_CLIENT_ID && env.CANVA_CLIENT_SECRET);
export const canvaConnected = async (sb: SupabaseClient) => !!(await get<Tokens>(sb, K_TOKENS));
export const canvaDisconnect = (sb: SupabaseClient) => del(sb, K_TOKENS);

const basic = (env: CanvaEnv) => `Basic ${btoa(`${env.CANVA_CLIENT_ID}:${env.CANVA_CLIENT_SECRET}`)}`;

export async function canvaConnectStart(sb: SupabaseClient, env: CanvaEnv, origin: string, by: string): Promise<string> {
  if (!canvaConfigured(env)) throw new Error('Falta crear la integración de Canva (CANVA_CLIENT_ID y CANVA_CLIENT_SECRET en Cloudflare).');
  const verifier = randomStr(64);
  const state = randomStr(24);
  const redirect = `${origin}/api/canva/callback`;
  await put(sb, K_PENDING, { state, verifier, redirect, by, at: Date.now() });
  const q = new URLSearchParams({
    code_challenge_method: 's256', response_type: 'code', client_id: env.CANVA_CLIENT_ID!, redirect_uri: redirect,
    scope: SCOPES, code_challenge: await sha256(verifier), state,
  });
  return `${AUTH}?${q}`;
}

export async function canvaConnectFinish(sb: SupabaseClient, env: CanvaEnv, url: URL): Promise<{ ok: boolean; message: string }> {
  const p = await get<{ state: string; verifier: string; redirect: string; at: number }>(sb, K_PENDING);
  if (url.searchParams.get('error')) return { ok: false, message: url.searchParams.get('error_description') ?? 'Se ha cancelado el permiso.' };
  if (!p || p.state !== url.searchParams.get('state') || Date.now() - p.at > 15 * 60_000) return { ok: false, message: 'El enlace ha caducado: volved a darle a «Conectar Canva».' };
  const r = await fetch(`${API}/oauth/token`, {
    method: 'POST',
    headers: { Authorization: basic(env), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code: url.searchParams.get('code') ?? '', code_verifier: p.verifier, redirect_uri: p.redirect }),
  });
  const t = (await r.json().catch(() => null)) as { access_token?: string; refresh_token?: string; expires_in?: number; error_description?: string } | null;
  await del(sb, K_PENDING);
  if (!r.ok || !t?.access_token) return { ok: false, message: `Canva no ha dado acceso: ${t?.error_description ?? r.status}` };
  await put(sb, K_TOKENS, { access_token: t.access_token, refresh_token: t.refresh_token, expires_at: t.expires_in ? Date.now() + t.expires_in * 1000 : undefined });
  return { ok: true, message: 'Canva conectado' };
}

async function token(sb: SupabaseClient, env: CanvaEnv): Promise<string> {
  const t = await get<Tokens>(sb, K_TOKENS);
  if (!t) throw new Error('Canva no está conectado.');
  if (!t.expires_at || t.expires_at - Date.now() > 60_000) return t.access_token;
  if (!t.refresh_token) throw new Error('El acceso a Canva ha caducado: volved a conectarlo.');
  const r = await fetch(`${API}/oauth/token`, {
    method: 'POST',
    headers: { Authorization: basic(env), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t.refresh_token }),
  }).catch(() => null);
  const j = r ? ((await r.json().catch(() => null)) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string } | null) : null;
  if (!r?.ok || !j?.access_token) {
    const again = await get<Tokens>(sb, K_TOKENS);
    if (again && again.access_token !== t.access_token) return again.access_token;
    if (r && (r.status === 400 || r.status === 401) && /invalid_grant|revoked|expired/i.test(JSON.stringify(j ?? {}))) await del(sb, K_TOKENS);
    throw new Error(r && r.status < 500 ? 'El acceso a Canva ha caducado: volved a conectarlo.' : 'Canva no responde ahora mismo.');
  }
  await put(sb, K_TOKENS, { access_token: j.access_token, refresh_token: j.refresh_token ?? t.refresh_token, expires_at: j.expires_in ? Date.now() + j.expires_in * 1000 : undefined });
  return j.access_token;
}

async function call<T>(sb: SupabaseClient, env: CanvaEnv, path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${API}${path}`, { ...init, headers: { ...(init?.headers ?? {}), Authorization: `Bearer ${await token(sb, env)}`, 'Content-Type': 'application/json' } });
  const j = (await r.json().catch(() => null)) as any;
  if (!r.ok) throw new Error(`Canva: ${j?.message ?? j?.error?.message ?? r.status}`);
  return j as T;
}

/** Saca el id de un enlace de diseño (canva.com/design/DAF…/…) o lo devuelve tal cual. */
export const designIdOf = (s: string) => s.match(/canva\.com\/design\/([A-Za-z0-9_-]{8,})/)?.[1] ?? (/^[A-Za-z0-9_-]{8,}$/.test(s.trim()) ? s.trim() : '');

export async function canvaDesigns(sb: SupabaseClient, env: CanvaEnv, query: string) {
  const q = new URLSearchParams({ ownership: 'any', sort_by: 'modified_descending', limit: '30' });
  if (query.trim()) q.set('query', query.trim());
  const j = await call<{ items?: any[] }>(sb, env, `/designs?${q}`);
  return (j.items ?? []).map((d) => ({ id: d.id as string, title: (d.title as string) || 'Sin título', pages: d.page_count as number | undefined, thumb: d.thumbnail?.url as string | undefined, updated: d.updated_at as number | undefined }));
}

export async function canvaDesign(sb: SupabaseClient, env: CanvaEnv, id: string) {
  const j = await call<{ design?: any }>(sb, env, `/designs/${encodeURIComponent(id)}`);
  return { id, title: (j.design?.title as string) || 'Sin título', pages: j.design?.page_count as number | undefined };
}

/** Exporta las páginas (todas o las pedidas) como JPG y devuelve sus enlaces (valen 24 h). */
export async function canvaExport(sb: SupabaseClient, env: CanvaEnv, id: string, pages?: number[]): Promise<string[]> {
  const body: Record<string, unknown> = { design_id: id, format: { type: 'jpg', quality: 92, ...(pages?.length ? { pages } : {}) } };
  let job = (await call<{ job: { id: string; status: string; urls?: string[]; error?: { message?: string } } }>(sb, env, '/exports', { method: 'POST', body: JSON.stringify(body) })).job;
  for (let i = 0; i < 40 && job.status === 'in_progress'; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    job = (await call<{ job: typeof job }>(sb, env, `/exports/${job.id}`)).job;
  }
  if (job.status !== 'success') throw new Error(job.error?.message ?? 'Canva no ha terminado de exportar. Probad otra vez.');
  return job.urls ?? [];
}

/** Descarga una página exportada (solo de Canva) para que la app la pueda abrir. */
export async function canvaFile(u: string): Promise<Response> {
  let url: URL;
  try { url = new URL(u); } catch { return new Response('Enlace no válido', { status: 400 }); }
  if (url.protocol !== 'https:' || !/(^|\.)canva\.com$/.test(url.hostname)) return new Response('Solo enlaces de Canva', { status: 400 });
  const r = await fetch(url.toString());
  if (!r.ok || !r.body) return new Response('No se ha podido descargar', { status: 502 });
  return new Response(r.body, { headers: { 'Content-Type': r.headers.get('Content-Type') ?? 'image/jpeg', 'Cache-Control': 'no-store' } });
}
