// Metricool por su MCP (la conexión que Metricool ofrece en cualquier plan, también Starter).
// Sunshine se conecta como un cliente más: una vez entráis en Metricool desde Ajustes y aceptáis el permiso
// (OAuth con PKCE), el servidor guarda el acceso en app_secrets y lo renueva solo. Nunca pasa una contraseña.
import type { SupabaseClient } from '@supabase/supabase-js';

export const MCP_URL = 'https://ai.metricool.com/mcp';
const K_CLIENT = 'mc_mcp_client';
const K_PENDING = 'mc_mcp_pending';
const K_TOKENS = 'mc_mcp_tokens';

interface AsMeta { authorization_endpoint: string; token_endpoint: string; registration_endpoint?: string; scopes?: string[] }
interface Tokens { access_token: string; refresh_token?: string; expires_at?: number; token_endpoint: string; client_id: string; client_secret?: string; resource: string }

const get = async <T>(sb: SupabaseClient, key: string): Promise<T | null> => {
  const { data } = await sb.from('app_secrets').select('value').eq('key', key).maybeSingle();
  return (data?.value as T) ?? null;
};
const put = (sb: SupabaseClient, key: string, value: unknown) => sb.from('app_secrets').upsert({ key, value }, { onConflict: 'key' });
const del = (sb: SupabaseClient, key: string) => sb.from('app_secrets').delete().eq('key', key);

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomStr = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));
const sha256 = async (s: string) => b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))));

async function json<T>(r: Response): Promise<T | null> {
  try {
    return (await r.json()) as T;
  } catch {
    return null;
  }
}

/** Dónde se autoriza: metadatos del recurso (RFC 9728) y del servidor de autorización (RFC 8414). */
async function discover(): Promise<AsMeta> {
  const u = new URL(MCP_URL);
  let asUrl: string | undefined;
  let scopes: string[] | undefined;
  // 1) La respuesta 401 del propio MCP suele decir dónde están los metadatos del recurso
  const probe = await fetch(MCP_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 0, method: 'ping' }) }).catch(() => null);
  const www = probe?.headers.get('www-authenticate') ?? '';
  const rm = /resource_metadata="([^"]+)"/i.exec(www)?.[1];
  for (const url of [rm, `${u.origin}/.well-known/oauth-protected-resource${u.pathname}`, `${u.origin}/.well-known/oauth-protected-resource`].filter(Boolean) as string[]) {
    const r = await fetch(url).catch(() => null);
    if (!r?.ok) continue;
    const m = await json<{ authorization_servers?: string[]; scopes_supported?: string[] }>(r);
    if (m?.authorization_servers?.[0]) {
      asUrl = m.authorization_servers[0];
      scopes = m.scopes_supported;
      break;
    }
  }
  const base = new URL(asUrl ?? u.origin);
  const path = base.pathname === '/' ? '' : base.pathname.replace(/\/$/, '');
  for (const url of [`${base.origin}/.well-known/oauth-authorization-server${path}`, `${base.origin}/.well-known/openid-configuration${path}`, `${base.origin}${path}/.well-known/openid-configuration`]) {
    const r = await fetch(url).catch(() => null);
    if (!r?.ok) continue;
    const m = await json<AsMeta & { scopes_supported?: string[] }>(r);
    if (m?.authorization_endpoint && m.token_endpoint) return { ...m, scopes: scopes ?? m.scopes_supported };
  }
  throw new Error('No se encuentra cómo conectar con Metricool (puede que hayan cambiado su conexión).');
}

/** Paso 1: prepara la autorización y devuelve la dirección de Metricool a la que hay que ir. */
export async function connectStart(sb: SupabaseClient, origin: string, by: string): Promise<string> {
  const meta = await discover();
  const redirect = `${origin}/api/metricool/callback`;
  let client = await get<{ client_id: string; client_secret?: string; redirect: string; reg: string }>(sb, K_CLIENT);
  if (!client || client.redirect !== redirect || client.reg !== (meta.registration_endpoint ?? '')) {
    if (!meta.registration_endpoint) throw new Error('Metricool no permite registrar Sunshine automáticamente.');
    const r = await fetch(meta.registration_endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_name: 'Sunshine (Banano Marketing)', redirect_uris: [redirect], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' }),
    });
    const j = await json<{ client_id?: string; client_secret?: string; error_description?: string }>(r);
    if (!r.ok || !j?.client_id) throw new Error(`Metricool no ha aceptado el registro: ${j?.error_description ?? r.status}`);
    client = { client_id: j.client_id, client_secret: j.client_secret, redirect, reg: meta.registration_endpoint };
    await put(sb, K_CLIENT, client);
  }
  const verifier = randomStr(48);
  const state = randomStr(24);
  await put(sb, K_PENDING, { state, verifier, redirect, by, at: Date.now(), token_endpoint: meta.token_endpoint, client_id: client.client_id, client_secret: client.client_secret });
  const q = new URLSearchParams({
    response_type: 'code',
    client_id: client.client_id,
    redirect_uri: redirect,
    code_challenge: await sha256(verifier),
    code_challenge_method: 'S256',
    state,
    resource: MCP_URL,
  });
  if (meta.scopes?.length) q.set('scope', meta.scopes.join(' '));
  return `${meta.authorization_endpoint}?${q}`;
}

/** Paso 2: Metricool vuelve aquí con el código; se cambia por el acceso y se guarda. */
export async function connectFinish(sb: SupabaseClient, url: URL): Promise<{ ok: boolean; message: string }> {
  const p = await get<{ state: string; verifier: string; redirect: string; at: number; token_endpoint: string; client_id: string; client_secret?: string }>(sb, K_PENDING);
  const err = url.searchParams.get('error');
  if (err) return { ok: false, message: url.searchParams.get('error_description') ?? 'Se ha cancelado el permiso.' };
  if (!p || p.state !== url.searchParams.get('state') || Date.now() - p.at > 15 * 60_000) return { ok: false, message: 'El enlace ha caducado: volved a darle a «Conectar Metricool».' };
  const body = new URLSearchParams({ grant_type: 'authorization_code', code: url.searchParams.get('code') ?? '', redirect_uri: p.redirect, client_id: p.client_id, code_verifier: p.verifier, resource: MCP_URL });
  if (p.client_secret) body.set('client_secret', p.client_secret);
  const r = await fetch(p.token_endpoint, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body });
  const t = await json<{ access_token?: string; refresh_token?: string; expires_in?: number; error_description?: string }>(r);
  await del(sb, K_PENDING);
  if (!r.ok || !t?.access_token) return { ok: false, message: `Metricool no ha dado acceso: ${t?.error_description ?? r.status}` };
  const tokens: Tokens = { access_token: t.access_token, refresh_token: t.refresh_token, expires_at: t.expires_in ? Date.now() + t.expires_in * 1000 : undefined, token_endpoint: p.token_endpoint, client_id: p.client_id, client_secret: p.client_secret, resource: MCP_URL };
  await put(sb, K_TOKENS, tokens);
  return { ok: true, message: 'Metricool conectado' };
}

export async function disconnect(sb: SupabaseClient) {
  await del(sb, K_TOKENS);
}

export const connected = async (sb: SupabaseClient) => !!(await get<Tokens>(sb, K_TOKENS));

async function token(sb: SupabaseClient, force = false): Promise<Tokens> {
  const t = await get<Tokens>(sb, K_TOKENS);
  if (!t) throw new Error('Metricool no está conectado (Ajustes → Conexiones → Conectar Metricool).');
  if (!force && (!t.expires_at || t.expires_at - Date.now() > 60_000)) return t;
  if (!t.refresh_token) throw new Error('El acceso a Metricool ha caducado: volved a conectarlo en Ajustes → Conexiones.');
  const body = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t.refresh_token, client_id: t.client_id, resource: t.resource });
  if (t.client_secret) body.set('client_secret', t.client_secret);
  const r = await fetch(t.token_endpoint, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body }).catch(() => null);
  const j = r ? await json<{ access_token?: string; refresh_token?: string; expires_in?: number; error?: string }>(r) : null;
  if (!r?.ok || !j?.access_token) {
    // Puede que otra petición a la vez ya lo haya renovado: entonces se usa ese
    const again = await get<Tokens>(sb, K_TOKENS);
    if (again && again.access_token !== t.access_token) return again;
    // Solo se desconecta si Metricool dice de verdad que el permiso ya no vale (no por un fallo de red)
    if (r && (r.status === 400 || r.status === 401) && /invalid_grant|invalid_token|expired|revoked/i.test(JSON.stringify(j ?? {}))) await del(sb, K_TOKENS);
    throw new Error(r && r.status < 500 ? 'El acceso a Metricool ha caducado: volved a conectarlo en Ajustes → Conexiones.' : 'Metricool no responde ahora mismo. Probad en un rato.');
  }
  const n: Tokens = { ...t, access_token: j.access_token, refresh_token: j.refresh_token ?? t.refresh_token, expires_at: j.expires_in ? Date.now() + j.expires_in * 1000 : undefined };
  await put(sb, K_TOKENS, n);
  return n;
}

/** La respuesta del MCP puede venir en JSON o como flujo de eventos (SSE). */
async function rpcResult(r: Response, id: number): Promise<any> {
  const type = r.headers.get('content-type') ?? '';
  const text = await r.text();
  const msgs: any[] = [];
  if (type.includes('text/event-stream')) {
    for (const block of text.split(/\n\n+/)) {
      const data = block.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n');
      if (data) try { msgs.push(JSON.parse(data)); } catch { /* */ }
    }
  } else if (text) {
    try {
      const j = JSON.parse(text);
      msgs.push(...(Array.isArray(j) ? j : [j]));
    } catch {
      throw new Error(`Metricool respondió algo raro (${r.status})`);
    }
  }
  const m = msgs.find((x) => x?.id === id) ?? msgs[msgs.length - 1];
  if (m?.error) throw new Error(m.error.message ?? 'Error de Metricool');
  return m?.result;
}

/** Una sesión con el MCP de Metricool (vale para varias llamadas seguidas). */
export class Metricool {
  private session?: string;
  private n = 1;
  private t?: Tokens;
  constructor(private sb: SupabaseClient) {}

  private async post(body: unknown, retry = true): Promise<Response> {
    this.t ??= await token(this.sb);
    const r = await fetch(MCP_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${this.t.access_token}`,
        'MCP-Protocol-Version': '2025-06-18',
        ...(this.session ? { 'Mcp-Session-Id': this.session } : {}),
      },
      body: JSON.stringify(body),
    });
    if (r.status === 401 && retry) {
      this.t = await token(this.sb, true);
      return this.post(body, false);
    }
    return r;
  }

  private starting?: Promise<void>;
  private init() {
    // Una sola sesión aunque se hagan dos llamadas a la vez
    this.starting ??= this.open().catch((e) => {
      this.starting = undefined;
      throw e;
    });
    return this.starting;
  }

  private async open() {
    const id = this.n++;
    const r = await this.post({ jsonrpc: '2.0', id, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'Sunshine', version: '1.2' } } });
    if (!r.ok) throw new Error(`Metricool no deja entrar (${r.status}).`);
    this.session = r.headers.get('mcp-session-id') ?? '';
    await rpcResult(r, id);
    await this.post({ jsonrpc: '2.0', method: 'notifications/initialized' }).catch(() => undefined);
  }

  async tools(): Promise<{ name: string; description?: string; inputSchema?: any }[]> {
    await this.init();
    const id = this.n++;
    const r = await this.post({ jsonrpc: '2.0', id, method: 'tools/list', params: {} });
    return (await rpcResult(r, id))?.tools ?? [];
  }

  /** Llama a una herramienta y devuelve su resultado (en JSON si se puede). */
  async call(name: string, args: Record<string, unknown>): Promise<any> {
    await this.init();
    const id = this.n++;
    const r = await this.post({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } });
    if (!r.ok) throw new Error(`Metricool (${name}): ${r.status}`);
    const res = await rpcResult(r, id);
    if (res?.structuredContent) return res.structuredContent.result ?? res.structuredContent;
    const text = (res?.content ?? []).filter((c: any) => c?.type === 'text').map((c: any) => c.text).join('\n');
    if (res?.isError) throw new Error(text.slice(0, 300) || `Metricool no ha podido hacer «${name}»`);
    try {
      return JSON.parse(text);
    } catch {
      if (/^(error|failed)/i.test(text.trim())) throw new Error(text.slice(0, 300));
      return text;
    }
  }
}

/* ───────── Lo que usa Sunshine ───────── */

export async function mcpBrands(sb: SupabaseClient) {
  const m = new Metricool(sb);
  const res = await m.call('get_brands', {});
  const list: any[] = Array.isArray(res) ? res : res?.data ?? res?.brands ?? [];
  return list.map((b) => ({
    blogId: String(b.id ?? b.blogId ?? b.blog_id),
    name: b.label ?? b.title ?? b.name ?? String(b.id),
    instagram: b.instagram ?? b.instagramUsername ?? undefined,
    timezone: b.timezone ?? b.timeZone ?? 'Europe/Madrid',
  }));
}

/** Programa una publicación con el mismo cuerpo que la API (lo prepara metricool.ts). */
export async function mcpSchedule(sb: SupabaseClient, blogId: string, body: Record<string, unknown>) {
  const m = new Metricool(sb);
  const pd = body.publicationDate as { dateTime: string };
  const info = {
    autoPublish: true, descendants: [], draft: false, firstCommentText: '', hasNotReadNotes: false, mediaAltText: [], shortener: false, smartLinkData: { ids: [] },
    ...body,
  };
  let res: any;
  try {
    res = await m.call('post_schedule_post', { date: pd.dateTime, blog_id: Number(blogId), info });
  } catch (e) {
    // Algunas versiones esperan «info» como texto
    if (/info|json|string/i.test((e as Error).message)) res = await m.call('post_schedule_post', { date: pd.dateTime, blog_id: Number(blogId), info: JSON.stringify(info) });
    else throw e;
  }
  const id = String(res?.data?.id ?? res?.id ?? '') || undefined;
  return { ok: true, id };
}

/** La mejor hora de ese día para publicar (según los datos de Metricool), entre las 9 y las 22. */
export async function mcpBestHour(sb: SupabaseClient, blogId: string, date: string): Promise<string | null> {
  const m = new Metricool(sb);
  const res = await m.call('get_best_time_to_post', { start: date, end: date, blog_id: Number(blogId), provider: 'instagram', timezone: 'Europe%2FMadrid' });
  const rows: any[] = res?.data ?? (Array.isArray(res) ? res : []);
  let best: { h: number; v: number } | null = null;
  for (const r of rows) {
    const h = Number(r.hour ?? r.hourOfDay);
    const v = Number(r.value ?? r.score ?? 0);
    if (!Number.isFinite(h) || h < 9 || h > 22) continue;
    if (!best || v > best.v) best = { h, v };
  }
  return best ? `${String(best.h).padStart(2, '0')}:00` : null;
}

export interface RealPost { id: string; date: string; type: 'POST' | 'REEL' | 'CAROUSEL'; image?: string; url?: string; text?: string; likes?: number; comments?: number; saves?: number; reach?: number; views?: number; shares?: number }

/** Lo publicado en Instagram (posts y reels) entre dos fechas, con sus números. */
export async function mcpInstagram(sb: SupabaseClient, blogId: string, from: string, to: string): Promise<RealPost[]> {
  const m = new Metricool(sb);
  const pick = (res: any) => (Array.isArray(res) ? res : res?.data ?? []) as any[];
  const [posts, reels] = await Promise.all([
    m.call('get_instagram_posts', { init_date: from, end_date: to, blog_id: Number(blogId) }).then(pick).catch(() => []),
    m.call('get_instagram_reels', { init_date: from, end_date: to, blog_id: Number(blogId) }).then(pick).catch(() => []),
  ]);
  const num = (...xs: unknown[]) => { for (const x of xs) { const n = Number(x); if (Number.isFinite(n)) return n; } return undefined; };
  const norm = (p: any, reel: boolean): RealPost => ({
    id: String(p.postId ?? p.id ?? p.reelId ?? p.url ?? Math.random()),
    date: String(p.publishedAt?.dateTime ?? p.publishedAt ?? p.created ?? p.date ?? '').slice(0, 10),
    type: reel ? 'REEL' : /carousel/i.test(String(p.type ?? '')) ? 'CAROUSEL' : 'POST',
    image: p.imageUrl ?? p.thumbnailUrl ?? p.picture ?? p.image ?? undefined,
    url: p.url ?? p.permalink ?? undefined,
    text: typeof p.content === 'string' ? p.content.slice(0, 400) : typeof p.text === 'string' ? p.text.slice(0, 400) : undefined,
    likes: num(p.likes),
    comments: num(p.comments),
    saves: num(p.saved, p.saves),
    reach: num(p.reach),
    views: num(p.views, p.videoViews, p.plays),
    shares: num(p.shares),
  });
  return [...posts.map((p) => norm(p, false)), ...reels.map((p) => norm(p, true))].filter((p) => p.date).sort((a, b) => a.date.localeCompare(b.date));
}

/** Qué deja enviar Metricool desde fuera (se mira en la descripción de sus herramientas). */
export async function mcpCapabilities(sb: SupabaseClient) {
  const m = new Metricool(sb);
  const tools = await m.tools();
  const sched = tools.find((t) => t.name === 'post_schedule_post');
  const txt = JSON.stringify(sched ?? {}).toLowerCase();
  const has = (re: RegExp) => re.test(txt);
  return {
    tools: tools.map((t) => t.name),
    fields: {
      location: has(/location|ubicaci/),
      music: has(/audio|music|song|track/),
      trial: has(/trial/),
      cover: has(/cover|thumbnail/),
      aiLabel: has(/ai[_ -]?generated|aigenerated|aiLabel|ia generad/i),
      paid: has(/paid|branded|partnership/),
      userTags: has(/usertags|user_tags|carouseltags|tags/),
      firstComment: has(/firstcomment/),
      collaborators: has(/collaborator/),
    },
    canUpdate: tools.some((t) => t.name === 'update_schedule_post'),
    canDelete: tools.some((t) => /delete/.test(t.name)),
  };
}
