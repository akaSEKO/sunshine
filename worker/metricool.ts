// Programar en Metricool desde Sunshine.
// Secretos en Cloudflare: METRICOOL_TOKEN (Ajustes de la cuenta → API) y METRICOOL_USER_ID.
// La API de Metricool solo está en los planes Advanced y Custom.
import type { SupabaseClient } from '@supabase/supabase-js';

const BASE = 'https://app.metricool.com/api';

export interface McEnv {
  METRICOOL_TOKEN?: string;
  METRICOOL_USER_ID?: string;
}

export interface ScheduleInput {
  blogId: string;
  networks: ('instagram' | 'tiktok')[];
  type: 'POST' | 'REEL' | 'STORY';
  text: string;
  media: string[]; // "sb:<ruta>" o URLs públicas
  dateTime: string; // 'YYYY-MM-DDTHH:MM'
  collaborators?: string[];
  showReelOnFeed?: boolean;
  firstComment?: string;
  autoPublish?: boolean;
  draft?: boolean;
}

function headers(env: McEnv) {
  return { 'X-Mc-Auth': env.METRICOOL_TOKEN ?? '', 'Content-Type': 'application/json' };
}

const explain = (status: number, raw: string) => {
  if (status === 401 || status === 403) return 'Metricool no acepta el token: revisa METRICOOL_TOKEN y METRICOOL_USER_ID, y que el plan sea Advanced.';
  return raw.slice(0, 300) || `Metricool respondió ${status}`;
};

export async function brands(env: McEnv) {
  if (!env.METRICOOL_TOKEN || !env.METRICOOL_USER_ID) return { status: 503, data: { error: 'Falta conectar Metricool (secretos METRICOOL_TOKEN y METRICOOL_USER_ID).' } };
  const r = await fetch(`${BASE}/admin/simpleProfiles?userId=${encodeURIComponent(env.METRICOOL_USER_ID)}`, { headers: headers(env) });
  const raw = await r.text();
  if (!r.ok) return { status: 502, data: { error: explain(r.status, raw) } };
  let list: any[] = [];
  try {
    const j = JSON.parse(raw);
    list = Array.isArray(j) ? j : j.data ?? [];
  } catch {
    /* */
  }
  return {
    status: 200,
    data: {
      brands: list.map((b) => ({
        blogId: String(b.id ?? b.blogId),
        name: b.label ?? b.title ?? b.name ?? String(b.id),
        instagram: b.instagram ?? b.instagramUsername ?? undefined,
        picture: b.picture ?? undefined,
      })),
    },
  };
}

/** Comprueba y prepara la publicación (archivos firmados incluidos); lo usan la API y el MCP. */
export async function scheduleBody(sb: SupabaseClient, inp: ScheduleInput): Promise<{ error: string } | { body: Record<string, unknown> }> {
  if (!inp.blogId) return { error: 'Esta marca no tiene su marca de Metricool asociada (Ajustes → Marcas).' };
  if (!inp.networks?.length) return { error: 'Elige al menos una red.' };
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(inp.dateTime ?? '')) return { error: 'Fecha y hora no válidas.' };
  const media: string[] = [];
  for (const m of inp.media ?? []) {
    if (m.startsWith('sb:')) {
      const { data, error } = await sb.storage.from('media').createSignedUrl(m.slice(3), 7 * 86400);
      if (error || !data) return { error: 'No se ha podido preparar un archivo: ' + (error?.message ?? '') };
      media.push(data.signedUrl);
    } else if (/^https:\/\//.test(m)) media.push(m);
  }
  if (inp.networks.includes('tiktok') && !media.length) return { error: 'TikTok necesita un vídeo.' };
  if (media.length === 0) return { error: 'Falta el archivo.' };
  const collaborators = (inp.collaborators ?? []).map((u) => u.replace(/^@/, '').trim()).filter(Boolean);
  const body: Record<string, unknown> = {
    publicationDate: { dateTime: `${inp.dateTime}:00`, timezone: 'Europe/Madrid' },
    text: inp.text ?? '',
    providers: inp.networks.map((network) => ({ network })),
    autoPublish: inp.autoPublish !== false,
    draft: !!inp.draft,
    saveExternalMediaFiles: true,
    media,
  };
  if (inp.firstComment) body.firstCommentText = inp.firstComment;
  if (inp.networks.includes('instagram')) {
    body.instagramData = {
      type: inp.type,
      ...(inp.type === 'REEL' ? { showReelOnFeed: inp.showReelOnFeed !== false } : {}),
      ...(collaborators.length ? { collaborators: collaborators.map((username) => ({ username, deleted: false })) } : {}),
    };
  }
  if (inp.networks.includes('tiktok')) body.tiktokData = { privacyOption: 'PUBLIC_TO_EVERYONE' };
  return { body };
}

export async function schedule(env: McEnv, sb: SupabaseClient, inp: ScheduleInput) {
  if (!env.METRICOOL_TOKEN || !env.METRICOOL_USER_ID) return { status: 503, data: { error: 'Falta conectar Metricool (secretos METRICOOL_TOKEN y METRICOOL_USER_ID).' } };
  if (!inp.blogId) return { status: 400, data: { error: 'Esta marca no tiene su marca de Metricool asociada (Ajustes → Clientes).' } };
  if (!inp.networks?.length) return { status: 400, data: { error: 'Elige al menos una red.' } };
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(inp.dateTime ?? '')) return { status: 400, data: { error: 'Fecha y hora no válidas.' } };

  // Los archivos de Sunshine son privados: se firman por 7 días y Metricool los copia en el momento.
  const media: string[] = [];
  for (const m of inp.media ?? []) {
    if (m.startsWith('sb:')) {
      const { data, error } = await sb.storage.from('media').createSignedUrl(m.slice(3), 7 * 86400);
      if (error || !data) return { status: 500, data: { error: 'No se ha podido preparar un archivo: ' + (error?.message ?? '') } };
      media.push(data.signedUrl);
    } else if (/^https:\/\//.test(m)) media.push(m);
  }
  if (inp.networks.includes('tiktok') && !media.length) return { status: 400, data: { error: 'TikTok necesita un vídeo.' } };
  if (inp.type !== 'POST' && media.length === 0) return { status: 400, data: { error: 'Falta el archivo.' } };

  const collaborators = (inp.collaborators ?? []).map((u) => u.replace(/^@/, '').trim()).filter(Boolean);
  const body: Record<string, unknown> = {
    publicationDate: { dateTime: `${inp.dateTime}:00`, timezone: 'Europe/Madrid' },
    text: inp.text ?? '',
    providers: inp.networks.map((network) => ({ network })),
    autoPublish: inp.autoPublish !== false,
    draft: !!inp.draft,
    saveExternalMediaFiles: true,
    media,
  };
  if (inp.firstComment) body.firstCommentText = inp.firstComment;
  if (inp.networks.includes('instagram')) {
    body.instagramData = {
      type: inp.type,
      ...(inp.type === 'REEL' ? { showReelOnFeed: inp.showReelOnFeed !== false } : {}),
      ...(collaborators.length ? { collaborators: collaborators.map((username) => ({ username, deleted: false })) } : {}),
    };
  }
  if (inp.networks.includes('tiktok')) body.tiktokData = { privacyOption: 'PUBLIC_TO_EVERYONE' };

  const url = `${BASE}/v2/scheduler/posts?blogId=${encodeURIComponent(inp.blogId)}&userId=${encodeURIComponent(env.METRICOOL_USER_ID)}`;
  const r = await fetch(url, { method: 'POST', headers: headers(env), body: JSON.stringify(body) });
  const raw = await r.text();
  if (!r.ok) return { status: 502, data: { error: explain(r.status, raw) } };
  let id: string | undefined;
  try {
    const j = JSON.parse(raw);
    id = String(j?.data?.id ?? j?.id ?? '') || undefined;
  } catch {
    /* */
  }
  return { status: 200, data: { ok: true, id } };
}
