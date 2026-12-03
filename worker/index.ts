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

interface Env {
  ASSETS: { fetch: (req: Request) => Promise<Response> };
  SUPABASE_URL: string;
  SUPABASE_SECRET_KEY?: string;
  SITE_URL: string;
}

interface Ctx {
  waitUntil(p: Promise<unknown>): void;
}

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
  const sb = db(env);
  if (path === '/api/health') return json({ ok: true });
  if (path === '/api/push/key') return json({ publicKey: (await vapid(sb)).publicKey });

  const me = await whoIs(req, sb);
  if (!me) return json({ error: 'No autorizado' }, 401);
  const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};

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
    if (!p) return json({ ok: true, skipped: true });
    return json(await sendTo(env, sb, [other], p));
  }
  return json({ error: 'No encontrado' }, 404);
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
  const [members, prefs, tasks, clients, holidays, projects] = await Promise.all([
    sb.from('members').select('name').then((r) => (r.data ?? []).map((m) => m.name as UserId)),
    getPrefs(sb),
    rows(sb, 'tasks', (q) => q.gte('date', addDays(date, -45)).lte('date', addDays(date, 40))),
    rows(sb, 'clients'),
    rows(sb, 'holidays'),
    rows(sb, 'projects'),
  ]);
  const state: AppState = {
    ...seedState(),
    clients: clients.map((r) => r.data),
    holidays: holidays.map((r) => r.data),
    projects: projects.map((r) => r.data),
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
    ctx.waitUntil(runSchedule(env).then((r) => console.log('avisos', JSON.stringify(r))).catch((e) => console.error('avisos', e)));
  },
};
