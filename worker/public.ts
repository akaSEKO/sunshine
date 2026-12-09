// Páginas y entradas públicas (sin sesión), protegidas por un enlace secreto:
// - /aprobar/<token>: el cliente ve sus próximas piezas y dice «Me gusta» o pide cambios (llega como nota a la pieza).
// - /api/inbox?k=<token>: el atajo del iPhone «Enviar a Sunshine» guarda un post de Instagram en la biblioteca
//   (con su texto, hashtags, portada y la captura si la manda), o un texto suelto en Ideas Flash.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Client, ContentIdea, FlashNote, Note, PostCard, Task, UserId } from '../src/domain/types';
import { igInfo, imageDataUrl } from './instagram';
import { addDays } from '../src/domain/dates';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const okToken = (t: string) => /^[A-Za-z0-9_-]{16,64}$/.test(t);
const isVideo = (ref: string) => /^data:video|\.(mp4|mov|m4v|webm)(\?|$)/i.test(ref);

async function clientByToken(sb: SupabaseClient, token: string): Promise<Client | null> {
  if (!okToken(token)) return null;
  const { data } = await sb.from('clients').select('id,data').eq('data->>approvalToken', token).limit(1);
  const c = data?.[0]?.data as Client | undefined;
  return c && !c.archived && c.approvalToken === token ? c : null;
}

/** Piezas del cliente que se enseñan: de ayer a 3 semanas vista, sin las quitadas. */
async function piecesOf(sb: SupabaseClient, clientId: string, today: string) {
  const { data } = await sb.from('tasks').select('id,data').eq('client_id', clientId).gte('date', addDays(today, -1)).lte('date', addDays(today, 21));
  const tasks = (data ?? []).map((r) => r.data as Task).filter((t) => t.action === 'subir' && (t.kind === 'post' || t.kind === 'story') && t.status !== 'omitida');
  const ids = tasks.map((t) => t.id);
  const cards = new Map<string, PostCard>();
  for (let i = 0; i < ids.length; i += 150) {
    const { data: p } = await sb.from('posts').select('id,data').in('id', ids.slice(i, i + 150));
    for (const r of p ?? []) cards.set(r.id, r.data as PostCard);
  }
  // Solo lo que tiene algo que enseñar (título, idea, copy o archivo)
  return tasks
    .map((t) => ({ t, c: cards.get(t.id) }))
    .filter(({ c }) => c && (c.title || c.idea || c.copy || c.media?.length || c.image))
    .sort((a, b) => (a.t.date + (a.t.time ?? '')).localeCompare(b.t.date + (b.t.time ?? '')));
}

async function signed(sb: SupabaseClient, refs: string[]): Promise<string[]> {
  const out: string[] = [];
  for (const r of refs.slice(0, 10)) {
    if (r.startsWith('sb:')) {
      const { data } = await sb.storage.from('media').createSignedUrl(r.slice(3), 6 * 3600);
      if (data?.signedUrl) out.push(data.signedUrl);
    } else if (/^https?:|^data:image|^data:video/.test(r)) out.push(r);
  }
  return out;
}

const DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const fmt = (d: string) => {
  const x = new Date(d + 'T12:00:00Z');
  return `${DAYS[x.getUTCDay()]} ${x.getUTCDate()} de ${MONTHS[x.getUTCMonth()]}`;
};

export async function approvalPage(sb: SupabaseClient, token: string, today: string): Promise<Response> {
  const client = await clientByToken(sb, token);
  const head = (title: string) =>
    `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(title)}</title><style>${CSS}</style></head>`;
  if (!client)
    return new Response(`${head('Enlace no válido')}<body><main class="wrap"><h1>Este enlace ya no funciona</h1><p>Pedid a la agencia uno nuevo.</p></main></body></html>`, {
      status: 404, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
    });
  const list = await piecesOf(sb, client.id, today);
  const color = client.planColor || '#1d5a2d';
  const cards = await Promise.all(
    list.map(async ({ t, c }) => {
      const media = await signed(sb, c!.media?.length ? c!.media : c!.image ? [c!.image] : []);
      const kind = t.kind === 'story' ? 'Story' : c!.format || 'Post';
      const a = c!.approval;
      return `<article class="piece" data-id="${esc(t.id)}">
  <div class="ph"><span class="kind">${esc(kind)}</span><span class="date">${esc(fmt(t.date))}</span></div>
  <h2>${esc(c!.title || kind)}</h2>
  ${media.length ? `<div class="media">${media.map((u, i) => (isVideo(c!.media?.[i] ?? '') ? `<video src="${esc(u)}" controls playsinline preload="metadata"></video>` : `<img src="${esc(u)}" alt="" loading="lazy">`)).join('')}</div>` : ''}
  ${c!.idea && !media.length ? `<p class="idea">${esc(c!.idea)}</p>` : ''}
  ${c!.copy ? `<div class="copy"><small>Texto</small>${esc(c!.copy)}${c!.hashtagsText ? `<span class="tags">${esc(c!.hashtagsText)}</span>` : ''}</div>` : ''}
  <div class="acts">
    <button class="ok${a?.state === 'ok' ? ' on' : ''}" data-v="ok">👍 Me gusta</button>
    <button class="ch${a?.state === 'cambios' ? ' on' : ''}" data-v="cambios">✏️ Pedir cambios</button>
  </div>
  <form class="ask" hidden><textarea maxlength="1000" placeholder="¿Qué cambiaríais?"></textarea><button type="submit">Enviar</button></form>
  <p class="state">${a ? (a.state === 'ok' ? '✓ Aprobado' : `✓ Cambios enviados${a.comment ? `: «${esc(a.comment)}»` : ''}`) : ''}</p>
</article>`;
    }),
  );
  const html = `${head(`${client.name} · para aprobar`)}
<body style="--c:${esc(color)}">
<main class="wrap">
  <header><p class="k">Contenido para revisar</p><h1>${esc(client.name)}</h1><p class="sub">Lo que publicaremos en las próximas semanas. Decidnos si os gusta o qué cambiaríais: nos llega al momento.</p></header>
  ${cards.length ? cards.join('\n') : '<p class="empty">Ahora mismo no hay nada pendiente de revisar. ¡Volved más adelante!</p>'}
  <footer>Hecho con cariño por Banano Marketing ☀️</footer>
</main>
<script>
document.querySelectorAll('.piece').forEach(function (p) {
  var id = p.dataset.id, form = p.querySelector('.ask'), st = p.querySelector('.state');
  function send(v, comment) {
    st.textContent = 'Enviando…';
    fetch(location.pathname.replace('/aprobar/', '/api/aprobar/'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ taskId: id, state: v, comment: comment || '' }) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Error'); }); })
      .then(function () {
        st.textContent = v === 'ok' ? '✓ ¡Gracias! Aprobado' : '✓ ¡Gracias! Nos ponemos con los cambios';
        p.querySelectorAll('.acts button').forEach(function (b) { b.classList.toggle('on', b.dataset.v === v); });
        form.hidden = true;
      })
      .catch(function (e) { st.textContent = 'No se ha podido enviar: ' + e.message; });
  }
  p.querySelector('.ok').onclick = function () { send('ok'); };
  p.querySelector('.ch').onclick = function () { form.hidden = !form.hidden; if (!form.hidden) form.querySelector('textarea').focus(); };
  form.onsubmit = function (e) { e.preventDefault(); var t = form.querySelector('textarea').value.trim(); if (t) send('cambios', t); };
});
</script>
</body></html>`;
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
}

/** El cliente ha dicho «Me gusta» o ha pedido cambios: se guarda en la ficha y como nota de la pieza. */
export async function approvalVerdict(sb: SupabaseClient, token: string, body: any, today: string): Promise<{ status: number; data: unknown; notify?: { title: string; body: string; url: string } }> {
  const client = await clientByToken(sb, token);
  if (!client) return { status: 404, data: { error: 'Enlace no válido' } };
  const taskId = String(body?.taskId ?? '');
  const state = body?.state === 'cambios' ? 'cambios' : body?.state === 'ok' ? 'ok' : null;
  const comment = String(body?.comment ?? '').trim().slice(0, 1000);
  if (!state || (state === 'cambios' && !comment)) return { status: 400, data: { error: 'Falta el comentario' } };
  const pieces = await piecesOf(sb, client.id, today);
  const hit = pieces.find(({ t }) => t.id === taskId);
  if (!hit) return { status: 404, data: { error: 'Esa pieza ya no está para revisar' } };
  const at = new Date().toISOString();
  const card: PostCard = { ...hit.c!, approval: { state, comment: comment || undefined, at } };
  const { error } = await sb.from('posts').upsert({ id: taskId, data: card }, { onConflict: 'id' });
  if (error) return { status: 500, data: { error: error.message } };
  const author: UserId = client.owner === 'sergio' ? 'sergio' : 'jenni';
  const note: Note = {
    id: rid(), kind: 'temporal', taskId, author, byClient: client.name, createdAt: at, readBy: [],
    text: state === 'ok' ? '👍 Me gusta: aprobado' : `✏️ Cambios: ${comment}`,
  };
  await sb.from('notes').insert({ id: note.id, data: note });
  const what = `${hit.t.kind === 'story' ? 'Story' : hit.c!.format || 'Post'} «${hit.c!.title ?? ''}»`;
  return {
    status: 200, data: { ok: true },
    notify: {
      title: state === 'ok' ? `👍 ${client.name} aprueba ${what}` : `✏️ ${client.name} pide cambios en ${what}`,
      body: state === 'ok' ? `Para el ${fmt(hit.t.date)}.` : comment,
      url: `/#tarea-${encodeURIComponent(taskId)}`,
    },
  };
}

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
  return { status: 200, data: { ok: true, message: `Guardado en Sunshine ✓${got.length ? ` (${got.join(', ')})` : ''}. Al abrir la app eliges la marca.` } };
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

const CSS = `
*{box-sizing:border-box}body{margin:0;font:16px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f4f2ee;color:#151515}
.wrap{max-width:640px;margin:0 auto;padding:28px 16px 60px}
header{margin-bottom:18px}.k{margin:0;font-size:13px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--c)}
h1{margin:4px 0 6px;font-size:32px;line-height:1.1;letter-spacing:-.02em}.sub{margin:0;color:#666;font-size:15px}
.piece{background:#fff;border-radius:22px;padding:16px;margin:14px 0;box-shadow:0 1px 2px rgba(0,0,0,.04),0 8px 24px rgba(0,0,0,.05)}
.ph{display:flex;justify-content:space-between;gap:8px;font-size:13px;color:#666}.kind{font-weight:700;color:var(--c);text-transform:uppercase;letter-spacing:.06em}
h2{margin:6px 0 10px;font-size:20px;line-height:1.2}
.media{display:flex;gap:8px;overflow-x:auto;scroll-snap-type:x mandatory;margin:0 -4px 10px;padding:0 4px}
.media img,.media video{flex:none;width:78%;max-width:340px;border-radius:14px;background:#eee;scroll-snap-align:start;object-fit:cover;aspect-ratio:4/5}
.idea{margin:0 0 10px;color:#333}.copy{white-space:pre-wrap;background:#f6f5f2;border-radius:14px;padding:12px;font-size:15px}
.copy small{display:block;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#888;margin-bottom:4px}
.tags{display:block;margin-top:8px;color:#4a6aa8}
.acts{display:flex;gap:8px;margin-top:12px}.acts button{flex:1;border:0;border-radius:999px;padding:12px;font:inherit;font-weight:700;background:#efede8;cursor:pointer}
.acts button.on.ok{background:#2fbf8a;color:#fff}.acts button.on.ch{background:#ff9f43;color:#fff}
.ask{margin-top:10px;display:grid;gap:8px}.ask textarea{font:inherit;border:1px solid #ddd;border-radius:14px;padding:10px;min-height:90px}
.ask button{border:0;border-radius:999px;padding:11px;font:inherit;font-weight:700;background:var(--c);color:#fff}
.state{margin:8px 0 0;font-size:14px;font-weight:600;color:#2c7a52;min-height:1em}.empty{color:#666;text-align:center;padding:40px 0}
footer{margin-top:30px;text-align:center;color:#999;font-size:13px}
`;
