// Servidor de Sunshine en Cloudflare Workers:
// - sirve la app (carpeta dist)
// - /api/*: suscripciones push, preferencias, avisos inmediatos
// - cada 15 minutos: avisos programados (resumen, recordatorios, felicitaciones, poema…)
//
// Variables: SUPABASE_URL, SITE_URL (en wrangler.jsonc) y el secreto SUPABASE_SECRET_KEY
// (se añade en Cloudflare → sunshine → Settings → Variables and Secrets; nunca va en el código).

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AppState, UserId } from '../src/domain/types';
import { seedState } from '../src/domain/seed';
import { addDays } from '../src/domain/dates';
import { generateVapidKeys, sendPush, type PushSubscriptionJSON, type VapidKeys } from './webpush';
import { CATEGORIES, plan, type Category, type Notif, type Prefs } from './jobs';
import { assistant } from './assistant';
import { brands, removePost, schedule, scheduleBody, type McEnv } from './metricool';
import { connectFinish, connectStart, connected as mcpConnected, disconnect as mcpDisconnect, mcpBestHour, mcpBrands, mcpCapabilities, mcpDelete, mcpInstagram, mcpScheduled, mcpSchedule } from './mcp';
import { inbox, shortcutToken } from './public';
import { igInfo, imageDataUrl } from './instagram';
import { snapshotBackup, weeklyBackup } from './backup';
import { weeklyStats } from './stats';

interface Env extends McEnv, CanvaEnv, R2Env {
  ASSETS: { fetch: (req: Request) => Promise<Response> };
  SUPABASE_URL: string;
  SUPABASE_SECRET_KEY?: string;
  ANTHROPIC_API_KEY?: string;
  SITE_URL: string;
  AI?: { run: (model: string, input: unknown) => Promise<any> };
}

interface Ctx {
  waitUntil(p: Promise<unknown>): void;
}

import { r2Api, r2Serve, r2SignedUrl, type R2Env } from './r2';
import { canvaConfigured, canvaConnected, canvaConnectFinish, canvaConnectStart, canvaDesign, canvaDesigns, canvaDisconnect, canvaExport, canvaFile, designIdOf, type CanvaEnv } from './canva';

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

function db(env: Env): SupabaseClient {
  if (!env.SUPABASE_SECRET_KEY) throw new Error('Falta el secreto SUPABASE_SECRET_KEY en Cloudflare');
  return createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function vapid(sb: SupabaseClient): Promise<VapidKeys> {
  const read = async () => (await sb.from('app_secrets').select('value').eq('key', 'vapid').maybeSingle()).data?.value as VapidKeys | undefined;
  const have = await read();
  if (have) return have;
  const keys = await generateVapidKeys();
  await sb.from('app_secrets').upsert({ key: 'vapid', value: keys }, { onConflict: 'key', ignoreDuplicates: true });
  return (await read()) ?? keys;
}

async function whoIs(req: Request, sb: SupabaseClient): Promise<UserId | null> {
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data } = await sb.auth.getUser(token);
  if (!data.user) return null;
  const { data: m } = await sb.from('members').select('name').eq('user_id', data.user.id).maybeSingle();
  return (m?.name as UserId) ?? null;
}

async function getPrefs(sb: SupabaseClient): Promise<Record<string, Prefs>> {
  const { data } = await sb.from('notify_prefs').select('member,prefs');
  const out: Record<string, Prefs> = {};
  for (const r of data ?? []) out[r.member] = r.prefs ?? {};
  return out;
}

interface Payload {
  title: string;
  body: string;
  url: string;
  tag?: string;
}

async function sendTo(env: Env, sb: SupabaseClient, users: UserId[], p: Payload) {
  if (!users.length) return { sent: 0, failed: 0 };
  const { data: subs } = await sb.from('push_subscriptions').select('id,member,subscription').in('member', users);
  if (!subs?.length) return { sent: 0, failed: 0 };
  const keys = await vapid(sb);
  let sent = 0;
  let failed = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        const r = await sendPush(s.subscription as PushSubscriptionJSON, { ...p, url: new URL(p.url, env.SITE_URL).toString() }, keys, env.SITE_URL);
        if (r.ok) {
          sent++;
          await sb.from('push_subscriptions').update({ last_ok: new Date().toISOString() }).eq('id', s.id);
        } else {
          failed++;
          if (r.gone) await sb.from('push_subscriptions').delete().eq('id', s.id);
          console.warn('push fallido', r.status, s.member);
        }
      } catch (e) {
        failed++;
        console.warn('push error', String(e));
      }
    }),
  );
  return { sent, failed };
}

async function sha256(s: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 40);
}

const OTHER: Record<UserId, UserId> = { jenni: 'sergio', sergio: 'jenni' };
const NAME: Record<UserId, string> = { jenni: 'Jenni', sergio: 'Sergio' };
const clip = (s: string, n = 180) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

async function api(req: Request, env: Env, path: string): Promise<Response> {
  if (path === '/api/health') return json(await health(env));
  const sb = db(env);
  if (path === '/api/push/key') return json({ publicKey: (await vapid(sb)).publicKey });
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });

  // Entradas públicas protegidas por un enlace secreto (sin sesión)
  if (path === '/api/metricool/callback') {
    const u = new URL(req.url);
    const r = await connectFinish(sb, u).catch((e) => ({ ok: false, message: (e as Error).message }));
    return Response.redirect(`${u.origin}/?metricool=${r.ok ? 'ok' : encodeURIComponent(r.message)}#ajustes`, 302);
  }
  if (path.startsWith('/api/r2/f/')) return r2Serve(sb, env, req, path.slice('/api/r2/f/'.length));
  if (path === '/api/canva/callback') {
    const u = new URL(req.url);
    const r = await canvaConnectFinish(sb, env, u).catch((e) => ({ ok: false, message: (e as Error).message }));
    return Response.redirect(`${u.origin}/?canva=${r.ok ? 'ok' : encodeURIComponent(r.message)}#creador`, 302);
  }
  if (path === '/api/inbox' && req.method === 'POST') {
    const body = await req.json().catch(async () => ({ text: await req.text().catch(() => '') }));
    const key = new URL(req.url).searchParams.get('k') ?? String(body?.k ?? '');
    const r = await inbox(sb, key, body);
    // El atajo del iPhone enseña la respuesta tal cual: solo el mensaje, en texto
    if (!(req.headers.get('accept') ?? '').includes('application/json')) {
      const d = r.data as { message?: string; error?: string };
      return new Response(d.message ?? d.error ?? '', { status: r.status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
    }
    return json(r.data, r.status);
  }

  const me = await whoIs(req, sb);
  if (!me) return json({ error: 'No autorizado' }, 401);
  const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};

  const r2 = await r2Api(sb, env, req, path, body);
  if (r2) return r2;
  const r2Sign = env.MEDIA ? (key: string) => r2SignedUrl(sb, env.SITE_URL || new URL(req.url).origin, key, 7 * 86400) : undefined;

  if (path === '/api/backup/now' && req.method === 'POST') {
    return json({ ok: true, ...(await snapshotBackup(sb, String(body.label ?? ''))) });
  }
  if (path === '/api/push/subscribe') {
    const sub = body.subscription as PushSubscriptionJSON | undefined;
    if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) return json({ error: 'Suscripción no válida' }, 400);
    const id = await sha256(sub.endpoint);
    const { error } = await sb.from('push_subscriptions').upsert({ id, member: me, subscription: sub, device: String(body.device ?? '').slice(0, 80) }, { onConflict: 'id' });
    return error ? json({ error: error.message }, 500) : json({ ok: true });
  }
  if (path === '/api/push/unsubscribe') {
    if (body.endpoint) await sb.from('push_subscriptions').delete().eq('id', await sha256(body.endpoint));
    return json({ ok: true });
  }
  if (path === '/api/push/test') {
    const r = await sendTo(env, sb, [me], { title: 'Sunshine ☀️', body: `¡Hola, ${NAME[me]}! Las notificaciones funcionan en este dispositivo.`, url: '/#ajustes', tag: 'prueba' });
    return json(r);
  }
  if (path === '/api/push/devices') {
    const { data } = await sb.from('push_subscriptions').select('device,created_at,last_ok').eq('member', me);
    return json({ devices: data ?? [] });
  }
  if (path === '/api/prefs') {
    if (req.method === 'POST') {
      const prefs: Prefs = {};
      for (const c of CATEGORIES) if (typeof body.prefs?.[c.id] === 'boolean') prefs[c.id] = body.prefs[c.id];
      await sb.from('notify_prefs').upsert({ member: me, prefs }, { onConflict: 'member' });
      return json({ ok: true, prefs });
    }
    return json({ prefs: (await getPrefs(sb))[me] ?? {}, categories: CATEGORIES });
  }
  if (path === '/api/notify') {
    const other = OTHER[me];
    const prefs = (await getPrefs(sb))[other] ?? {};
    const allowed = (c: Category) => prefs[c] !== false;
    const url = body.taskId ? `/#tarea-${encodeURIComponent(body.taskId)}` : '/#ideas';
    const title = clip(String(body.taskTitle ?? ''), 70);
    const text = clip(String(body.text ?? ''));
    let p: Payload | null = null;
    if (body.type === 'nota' && allowed('notas')) p = { title: `${NAME[me]} ha escrito en «${title}»`, body: text, url, tag: `nota-${body.taskId}` };
    if (body.type === 'permanente' && allowed('notas')) p = { title: `${NAME[me]} ha fijado una nota en «${title}»`, body: `📌 ${text}`, url, tag: `perm-${body.taskId}` };
    if (body.type === 'asignada' && allowed('asignaciones') && (body.to === other || body.to === 'ambos'))
      p = { title: `${NAME[me]} te ha asignado una tarea`, body: title, url };
    if (body.type === 'idea' && allowed('ideas')) p = { title: `💡 Idea flash de ${NAME[me]}`, body: text, url: '/#ideas' };
    if (body.type === 'estado' && allowed('estados') && Array.isArray(body.items) && body.items.length) {
      const items = (body.items as { id: string; title: string; client?: string; mark: string }[]).slice(0, 40);
      const VERB: Record<string, string> = { terminado: 'terminado', programado: 'programado', subido: 'subido' };
      const marks = [...new Set(items.map((i) => i.mark))];
      const line = (i: (typeof items)[number]) => `${i.client ? i.client + ' · ' : ''}${clip(String(i.title), 60)}`;
      const head =
        items.length === 1
          ? `${NAME[me]} ha ${VERB[items[0].mark] ?? 'actualizado'}`
          : marks.length === 1
            ? `${NAME[me]} ha ${VERB[marks[0]] ?? 'actualizado'} ${items.length} piezas`
            : `${NAME[me]} ha actualizado ${items.length} piezas`;
      const bodyText =
        marks.length === 1
          ? items.slice(0, 5).map(line).join('\n') + (items.length > 5 ? `\n… y ${items.length - 5} más` : '')
          : marks.map((m) => `${VERB[m] ?? m}: ${items.filter((i) => i.mark === m).length}`).join(' · ');
      const icon = marks.length === 1 ? ({ terminado: '✅', programado: '🗓️', subido: '🚀' } as Record<string, string>)[marks[0]] ?? '' : '✨';
      // Etiqueta distinta cada vez: en el iPhone, un aviso con la misma etiqueta sustituía al anterior sin sonar
      p = { title: `${icon} ${head}`, body: bodyText, url: items.length === 1 ? `/#tarea-${encodeURIComponent(items[0].id)}` : '/#inicio', tag: `estado-${me}-${Date.now()}` };
    }
    // Algo ya programado en Metricool se ha cambiado en Sunshine: aviso a los dos con el detalle
    if (body.type === 'mc-cambio') {
      const what = (Array.isArray(body.what) ? body.what : []).map((x: unknown) => clip(String(x), 40)).slice(0, 8);
      const pm: Payload = {
        title: `⚠️ Cambiar también en Metricool · ${clip(String(body.client ?? ''), 30)}`,
        body: `${NAME[me]} ha cambiado ${what.join(', ') || 'algo'} de «${title}»${body.when ? ` (${clip(String(body.when), 30)})` : ''}. En Metricool sigue la versión anterior: cambiadlo allí.`,
        url,
        tag: `mc-${body.taskId}`,
      };
      return json(await sendTo(env, sb, [me, other], pm));
    }
    if (!p) return json({ ok: true, skipped: true });
    return json(await sendTo(env, sb, [other], p));
  }
  if (path === '/api/link') return json(await linkInfo(String(body.url ?? '')));
  if (path === '/api/shortcut-token') return json({ token: await shortcutToken(sb, me, !!body.renew) });
  if (path === '/api/transcribe') {
    // Dictado: audio (WAV 16 kHz en base64) → texto, con Whisper en Cloudflare (céntimos al mes)
    if (!env.AI) return json({ error: 'El dictado no está activado en Cloudflare (falta Workers AI).' }, 503);
    const audio = typeof body?.audio === 'string' ? body.audio : '';
    if (!audio || audio.length > 25_000_000) return json({ error: 'Audio vacío o demasiado largo (máx. unos 10 minutos).' }, 400);
    try {
      const r = await env.AI.run('@cf/openai/whisper-large-v3-turbo', {
        audio,
        language: 'es',
        vad_filter: true,
        initial_prompt: 'Jenni, Sergio, Banano, Sunshine, Equilibri, Yokai, Sultán, 4 Cantons, Sabor a Colombia, Onda, Vila-real, Castellón, carrusel, reel, story, copy, Metricool, Canva, podología.',
      });
      return json({ text: String(r?.text ?? '').trim() });
    } catch (e) {
      return json({ error: `No se ha podido pasar a texto: ${(e as Error).message}` }, 502);
    }
  }
  if (path === '/api/assistant') {
    // Qué modelo usa cada grupo (Ajustes → Conexiones → Banano); se guarda en el servidor para los dos móviles
    const models = (await sb.from('app_secrets').select('value').eq('key', 'ai_models').maybeSingle()).data?.value ?? undefined;
    const r = await assistant(env.ANTHROPIC_API_KEY, { ...body, models });
    if (r.spent?.length) await recordSpend(env, sb, r.spent).catch((e) => console.error('gasto', e));
    return json(r.data, r.status);
  }
  if (path === '/api/ai/spend') {
    // Saldo de Banano: lo recargado (en $, como en la consola de Anthropic) y lo gastado desde entonces
    if (body?.set) {
      const budget = Number(body.set.budget);
      if (!(budget > 0 && budget < 100000)) return json({ error: 'Cantidad no válida' }, 400);
      const v: SpendState = { spent: 0, budget, since: new Date().toISOString(), warned: false };
      await sb.from('app_secrets').upsert({ key: 'ai_spend', value: v }, { onConflict: 'key' });
      return json(v);
    }
    const v = (await sb.from('app_secrets').select('value').eq('key', 'ai_spend').maybeSingle()).data?.value as SpendState | undefined;
    return json(v ?? { spent: 0 });
  }
  if (path === '/api/ai/models') {
    const ok = (v: unknown) => v === 'haiku' || v === 'sonnet' || v === 'opus';
    if (body?.set?.escribir === 'haiku') body.set.escribir = 'sonnet'; // para escribir, nunca Haiku
    if (body?.set) {
      if (!ok(body.set.escribir) || !ok(body.set.resto)) return json({ error: 'Modelo no válido' }, 400);
      const v = { escribir: body.set.escribir, resto: body.set.resto };
      await sb.from('app_secrets').upsert({ key: 'ai_models', value: v }, { onConflict: 'key' });
      return json(v);
    }
    const v = (await sb.from('app_secrets').select('value').eq('key', 'ai_models').maybeSingle()).data?.value as { escribir?: string; resto?: string } | undefined;
    return json({ escribir: v?.escribir && v.escribir !== 'haiku' ? v.escribir : 'sonnet', resto: v?.resto ?? 'haiku' });
  }
  // Metricool: con la API (plan Advanced) si hay token; si no, por su MCP (cualquier plan) si está conectado
  const viaApi = !!(env.METRICOOL_TOKEN && env.METRICOOL_USER_ID);
  const mcpErr = (e: unknown) => json({ error: (e as Error).message ?? 'Error de Metricool' }, 502);
  // Canva: páginas de un diseño de historias para el Creador
  if (path.startsWith('/api/canva/')) {
    const fail = (e: unknown) => json({ error: (e as Error).message ?? 'Error de Canva' }, 502);
    try {
      if (path === '/api/canva/status') return json({ configured: canvaConfigured(env), connected: canvaConfigured(env) && (await canvaConnected(sb)) });
      if (path === '/api/canva/connect') return json({ url: await canvaConnectStart(sb, env, new URL(req.url).origin, me) });
      if (path === '/api/canva/disconnect') { await canvaDisconnect(sb); return json({ ok: true }); }
      if (path === '/api/canva/designs') return json({ designs: await canvaDesigns(sb, env, String(body?.query ?? '')) });
      if (path === '/api/canva/design') {
        const id = designIdOf(String(body?.link ?? ''));
        if (!id) return json({ error: 'Ese enlace no es de un diseño de Canva.' }, 400);
        return json(await canvaDesign(sb, env, id));
      }
      if (path === '/api/canva/export') {
        const id = designIdOf(String(body?.id ?? ''));
        if (!id) return json({ error: 'Falta el diseño.' }, 400);
        const pages = Array.isArray(body?.pages) ? (body.pages as unknown[]).map(Number).filter((n) => n > 0).slice(0, 200) : undefined;
        return json({ urls: await canvaExport(sb, env, id, pages) });
      }
      if (path === '/api/canva/file') return canvaFile(String(body?.url ?? ''));
    } catch (e) {
      return fail(e);
    }
  }
  if (path === '/api/metricool/status') return json({ api: viaApi, mcp: await mcpConnected(sb) });
  if (path === '/api/metricool/connect') {
    try {
      return json({ url: await connectStart(sb, new URL(req.url).origin, me) });
    } catch (e) {
      return mcpErr(e);
    }
  }
  if (path === '/api/metricool/disconnect') {
    await mcpDisconnect(sb);
    return json({ ok: true });
  }
  if (path === '/api/metricool/brands') {
    if (viaApi) {
      const r = await brands(env);
      return json(r.data, r.status);
    }
    if (!(await mcpConnected(sb))) return json({ error: 'Metricool sin conectar: Ajustes → Conexiones → Conectar Metricool.' }, 503);
    try {
      return json({ brands: await mcpBrands(sb), via: 'mcp' });
    } catch (e) {
      return mcpErr(e);
    }
  }
  if (path === '/api/metricool/schedule') {
    if (viaApi) {
      const r = await schedule(env, sb, body, r2Sign);
      return json(r.data, r.status);
    }
    if (!(await mcpConnected(sb))) return json({ error: 'Metricool sin conectar: Ajustes → Conexiones → Conectar Metricool.' }, 503);
    const prep = await scheduleBody(sb, body, r2Sign);
    if ('error' in prep) return json({ error: prep.error }, 400);
    try {
      return json(await mcpSchedule(sb, String(body.blogId), prep.body));
    } catch (e) {
      return mcpErr(e);
    }
  }
  if (path === '/api/metricool/delete') {
    const id = String(body?.id ?? '');
    const blogId = String(body?.blogId ?? '');
    const date = String(body?.date ?? '');
    if (!id || !blogId || !/^\d{4}-\d{2}-\d{2}/.test(date)) return json({ error: 'Faltan la marca, la publicación o el día' }, 400);
    if (viaApi) {
      const r = await removePost(env, blogId, id);
      return json(r.data, r.status);
    }
    if (!(await mcpConnected(sb))) return json({ error: 'Metricool sin conectar: Ajustes → Conexiones → Conectar Metricool.' }, 503);
    try {
      return json({ ok: true, ...(await mcpDelete(sb, blogId, id, date)) });
    } catch (e) {
      return mcpErr(e);
    }
  }
  if (path === '/api/metricool/capabilities') {
    if (!(await mcpConnected(sb))) return json({ error: 'Metricool sin conectar' }, 503);
    try {
      return json(await mcpCapabilities(sb));
    } catch (e) {
      return mcpErr(e);
    }
  }
  if (path === '/api/metricool/besttime') {
    if (!(await mcpConnected(sb))) return json({ hour: null });
    try {
      return json({ hour: await mcpBestHour(sb, String(body.blogId), String(body.date)) });
    } catch {
      return json({ hour: null });
    }
  }
  if (path === '/api/metricool/scheduled') {
    if (!(await mcpConnected(sb))) return json({ posts: [], off: true });
    const ok = (d: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(d));
    if (!body?.blogId || !ok(body.from) || !ok(body.to)) return json({ error: 'Faltan la marca o las fechas' }, 400);
    try {
      return json({ posts: await mcpScheduled(sb, String(body.blogId), String(body.from), String(body.to)) });
    } catch (e) {
      return mcpErr(e);
    }
  }
  if (path === '/api/metricool/feed') {
    if (!(await mcpConnected(sb))) return json({ error: 'Metricool sin conectar' }, 503);
    try {
      const posts = await mcpInstagram(sb, String(body.blogId), String(body.from), String(body.to));
      if (body.clientId && /^[\w-]+$/.test(String(body.clientId))) {
        const file = new TextEncoder().encode(JSON.stringify({ at: new Date().toISOString(), from: body.from, to: body.to, posts }));
        await sb.storage.from('media').upload(`feeds/${body.clientId}.json`, file, { contentType: 'application/json', upsert: true }).catch(() => undefined);
      }
      return json({ posts });
    } catch (e) {
      return mcpErr(e);
    }
  }
  return json({ error: 'No encontrado' }, 404);
}

/** Diagnóstico: qué está configurado y si la base de datos responde (sin revelar valores). */
async function health(env: Env) {
  const out: Record<string, unknown> = {
    ok: true,
    secrets: {
      SUPABASE_SECRET_KEY: !!env.SUPABASE_SECRET_KEY,
      ANTHROPIC_API_KEY: !!env.ANTHROPIC_API_KEY,
      METRICOOL_TOKEN: !!env.METRICOOL_TOKEN,
      METRICOOL_USER_ID: !!env.METRICOOL_USER_ID,
    },
  };
  if (!env.SUPABASE_SECRET_KEY) return { ...out, ok: false, db: 'Falta SUPABASE_SECRET_KEY' };
  try {
    const sb = db(env);
    const checks = await Promise.all([
      sb.from('members').select('name', { count: 'exact', head: true }),
      sb.from('tasks').select('id', { count: 'exact', head: true }),
      sb.from('push_subscriptions').select('id', { count: 'exact', head: true }),
      sb.from('app_secrets').select('key,value').in('key', ['last_cron']),
      sb.from('personal').select('id', { count: 'exact', head: true }),
    ]);
    const err = checks.find((c) => c.error)?.error;
    if (err) return { ...out, ok: false, db: `Error: ${err.message}${/permission|denied/i.test(err.message) ? ' → ejecuta 0004 en Supabase' : ''}` };
    return {
      ...out,
      db: 'ok',
      members: checks[0].count,
      devices: checks[2].count,
      devicesBy: await sb.from('push_subscriptions').select('member').then((r) => {
        const by: Record<string, number> = {};
        for (const x of (r.data ?? []) as { member: string }[]) by[x.member] = (by[x.member] ?? 0) + 1;
        return by;
      }),
      lastCron: (checks[3].data ?? []).find((r: any) => r.key === 'last_cron')?.value ?? null,
    };
  } catch (e) {
    return { ...out, ok: false, db: String((e as Error).message ?? e) };
  }
}

function madridNow(d = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

async function rows(sb: SupabaseClient, table: string, filter?: (q: any) => any) {
  const out: { id: string; data: any }[] = [];
  for (let from = 0; ; from += 1000) {
    let q = sb.from(table).select('id,data').order('id').range(from, from + 999);
    if (filter) q = filter(q);
    const { data, error } = await q;
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export async function runSchedule(env: Env, when = new Date()) {
  const sb = db(env);
  const { date, minutes } = madridNow(when);
  // Lunes entre las 6:15 y las 7:15: copia de seguridad semanal (una vez)
  if (new Date(`${date}T12:00:00Z`).getUTCDay() === 1 && minutes >= 375 && minutes < 435) {
    await weeklyBackup(sb, date).catch((e) => console.error('copia', e));
  }
  // Lunes entre las 6:45 y las 7:45: estadísticas de Instagram desde Metricool (una vez)
  if (new Date(`${date}T12:00:00Z`).getUTCDay() === 1 && minutes >= 405 && minutes < 465) {
    await weeklyStats(sb, date).catch((e) => console.error('estadísticas', e));
  }
  const [members, prefs, tasks, clients, holidays, projects, personal, finance, library] = await Promise.all([
    sb.from('members').select('name').then((r) => (r.data ?? []).map((m) => m.name as UserId)),
    getPrefs(sb),
    rows(sb, 'tasks', (q) => q.gte('date', addDays(date, -45)).lte('date', addDays(date, 40))),
    rows(sb, 'clients'),
    rows(sb, 'holidays'),
    rows(sb, 'projects'),
    rows(sb, 'personal').catch(() => []),
    rows(sb, 'finance').catch(() => []),
    // Los poemas solo hacen falta para el poema del día (8:30); el resto del día no se descargan
    minutes >= 8 * 60 + 30 && minutes < 8 * 60 + 30 + 45 ? rows(sb, 'library').catch(() => []) : Promise.resolve([]),
  ]);
  const state: AppState = {
    ...seedState(),
    clients: clients.map((r) => r.data),
    holidays: holidays.map((r) => r.data),
    projects: projects.map((r) => r.data),
    personal: personal.map((r) => r.data),
    finance: finance.map((r) => r.data),
    library: library.map((r) => r.data),
    tasks: Object.fromEntries(tasks.map((r) => [r.id, r.data])),
  };
  const notifs = plan({ date, minutes, state, users: members, prefs, now: when.getTime() });
  if (!notifs.length) return { date, minutes, sent: 0 };

  // Idempotencia: solo se envía lo que se registra por primera vez
  const { data: fresh } = await sb
    .from('notification_log')
    .upsert(notifs.map((n) => ({ key: n.key })), { onConflict: 'key', ignoreDuplicates: true })
    .select('key');
  const ok = new Set((fresh ?? []).map((r) => r.key));
  const toSend = notifs.filter((n) => ok.has(n.key));

  // Las tareas completadas por el compañero se agrupan en un solo aviso por persona
  const grouped: Notif[] = toSend.filter((n) => n.category !== 'companero');
  const comp = toSend.filter((n) => n.category === 'companero');
  for (const u of members) {
    const mine = comp.filter((n) => n.to.includes(u));
    if (!mine.length) continue;
    grouped.push({
      ...mine[0],
      to: [u],
      title: mine.length === 1 ? `${mine[0].title} una tarea ✅` : `${mine[0].title} ${mine.length} tareas ✅`,
      body: mine.slice(0, 4).map((n) => n.body).join('\n') + (mine.length > 4 ? '\n…' : ''),
      url: mine.length === 1 ? mine[0].url : '/#inicio',
    });
  }
  let sent = 0;
  for (const n of grouped) sent += (await sendTo(env, sb, n.to, { title: n.title, body: n.body, url: n.url, tag: n.tag })).sent;

  // Limpieza del registro una vez al día
  if (minutes >= 3 * 60 && minutes < 3 * 60 + 15) await sb.from('notification_log').delete().lt('created_at', new Date(when.getTime() - 60 * 86400000).toISOString());
  return { date, minutes, sent };
}

/** Datos de un enlace de TikTok o YouTube (título y miniatura) para la caja de ideas.
 * Instagram no deja leer sus publicaciones desde fuera: para esas hace falta la captura de pantalla. */
async function linkInfo(raw: string): Promise<{ platform: string; title?: string; author?: string; thumb?: string; caption?: string; hashtags?: string[]; error?: string }> {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return { platform: 'otro', error: 'Enlace no válido' };
  }
  const host = u.hostname.replace(/^www\.|^m\./, '');
  const platform = /tiktok\.com$/.test(host) ? 'tiktok' : /(youtube\.com|youtu\.be)$/.test(host) ? 'youtube' : /instagram\.com$/.test(host) ? 'instagram' : 'otro';
  if (platform === 'instagram') {
    const ig = await igInfo(u.href);
    if (!ig.caption && !ig.cover) return { platform, error: 'Instagram no ha dejado leerlo esta vez' };
    return { platform, author: ig.author, caption: ig.caption, hashtags: ig.hashtags, title: ig.caption?.split('\n')[0]?.slice(0, 120), thumb: await imageDataUrl(ig.cover) };
  }
  if (platform === 'otro') return { platform };
  const api = platform === 'tiktok' ? `https://www.tiktok.com/oembed?url=${encodeURIComponent(u.href)}` : `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(u.href)}`;
  try {
    const r = await fetch(api, { headers: { 'User-Agent': 'Mozilla/5.0 Sunshine' } });
    if (!r.ok) return { platform, error: `No se ha podido leer (${r.status})` };
    const d = (await r.json()) as { title?: string; author_name?: string; thumbnail_url?: string };
    let thumb: string | undefined;
    if (d.thumbnail_url) {
      const t = await fetch(d.thumbnail_url).catch(() => null);
      if (t?.ok) {
        const buf = new Uint8Array(await t.arrayBuffer());
        if (buf.byteLength < 1_500_000) {
          let bin = '';
          for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
          thumb = `data:${t.headers.get('content-type') || 'image/jpeg'};base64,${btoa(bin)}`;
        }
      }
    }
    return { platform, title: d.title?.slice(0, 500), author: d.author_name, thumb };
  } catch (e) {
    return { platform, error: String((e as Error).message ?? e) };
  }
}

/* ---------- Gasto de Banano (aviso del 95 %) ---------- */
// No se puede leer el saldo de Anthropic con la clave de la API: Sunshine suma lo que cuesta cada respuesta.
interface SpendState { spent: number; budget?: number; since?: string; warned?: boolean }
// $ por millón de tokens (entrada, salida). Escribir en la caché cuesta 1,25× la entrada; leerla, 0,1×.
const PRICES: [RegExp, number, number][] = [[/haiku/, 0.1, 0.5], [/opus/, 4, 20], [/sonnet/, 2, 10]];
function costOf(model: string, u: any): number {
  const [, i, o] = PRICES.find(([re]) => re.test(model)) ?? PRICES[2];
  const inTok = (u?.input_tokens ?? 0) + 1.25 * (u?.cache_creation_input_tokens ?? 0) + 0.1 * (u?.cache_read_input_tokens ?? 0);
  return (inTok * i + (u?.output_tokens ?? 0) * o) / 1e6;
}
async function recordSpend(env: Env, sb: SupabaseClient, spent: { model: string; usage: any }[]) {
  const add = spent.reduce((n, x) => n + costOf(x.model, x.usage), 0);
  if (!add) return;
  const cur = ((await sb.from('app_secrets').select('value').eq('key', 'ai_spend').maybeSingle()).data?.value as SpendState | undefined) ?? { spent: 0 };
  const next: SpendState = { ...cur, spent: Math.round(((cur.spent ?? 0) + add) * 1e6) / 1e6 };
  const over = !!next.budget && next.spent >= next.budget * 0.95;
  if (over && !cur.warned) next.warned = true;
  await sb.from('app_secrets').upsert({ key: 'ai_spend', value: next }, { onConflict: 'key' });
  if (over && !cur.warned) {
    const members = ((await sb.from('members').select('name')).data ?? []).map((m) => m.name as UserId);
    await sendTo(env, sb, members, { title: '⚠️ Saldo de Banano', body: 'Habéis gastado el 95 % de Banano. Acordaos de recargarlo.', url: '/#inicio', tag: 'ai-spend' });
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await api(req, env, url.pathname);
      } catch (e) {
        console.error(e);
        return json({ error: String((e as Error).message ?? e) }, 500);
      }
    }
    return env.ASSETS.fetch(req);
  },
  async scheduled(_c: unknown, env: Env, ctx: Ctx) {
    const mark = (value: unknown) =>
      env.SUPABASE_SECRET_KEY
        ? db(env).from('app_secrets').upsert({ key: 'last_cron', value }, { onConflict: 'key' }).then(() => undefined)
        : Promise.resolve();
    ctx.waitUntil(
      runSchedule(env)
        .then((r) => {
          console.log('avisos', JSON.stringify(r));
          return mark({ at: new Date().toISOString(), ok: true, sent: r.sent });
        })
        .catch((e) => {
          console.error('avisos', e);
          return mark({ at: new Date().toISOString(), ok: false, error: String((e as Error)?.message ?? e).slice(0, 200) });
        }),
    );
  },
};
