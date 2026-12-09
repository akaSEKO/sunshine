// Leer un post público de Instagram sin pagar nada: las etiquetas «og:» que Instagram da a los
// previsualizadores de enlaces (texto del post, autor y portada) y, si no, la página «embed».
// Instagram puede negarse algunas veces: entonces se guarda solo el enlace (y la captura si la hay).

export interface IgInfo { caption?: string; hashtags?: string[]; author?: string; cover?: string; title?: string }

const UA = ['facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)', 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'];

const decode = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

const meta = (html: string, prop: string) => {
  const m = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']*)["']`, 'i').exec(html) ?? new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${prop}["']`, 'i').exec(html);
  return m ? decode(m[1]) : undefined;
};

/** Separa el texto y los hashtags. */
export function splitCaption(raw: string): { caption: string; hashtags: string[] } {
  const seen = new Set<string>();
  const hashtags = (raw.match(/#[\p{L}\p{N}_]+/gu) ?? []).filter((h) => !seen.has(h.toLowerCase()) && !!seen.add(h.toLowerCase()));
  const caption = raw.replace(/(\s*#[\p{L}\p{N}_]+)+\s*$/u, '').trim();
  return { caption, hashtags };
}

/** El código del post (…/p/<código>/ o …/reel/<código>/). */
export const igCode = (url: string) => /instagram\.com\/(?:[\w.]+\/)?(?:p|reel|reels|tv)\/([\w-]+)/i.exec(url)?.[1];

export async function igInfo(url: string): Promise<IgInfo> {
  const code = igCode(url);
  if (!code) return {};
  const out: IgInfo = {};
  for (const ua of UA) {
    try {
      const r = await fetch(`https://www.instagram.com/p/${code}/`, { headers: { 'User-Agent': ua, 'Accept-Language': 'es-ES,es;q=0.9' }, redirect: 'follow' });
      if (!r.ok) continue;
      const html = await r.text();
      const desc = meta(html, 'og:description') ?? meta(html, 'description');
      const title = meta(html, 'og:title');
      const img = meta(html, 'og:image');
      // «123 likes, 4 comments - autor on March 3, 2025: "texto…"»
      const q = desc ? /:\s*["“](.*)["”]\s*\.?\s*$/s.exec(desc) : null;
      const text = q?.[1] ?? (title ? /on Instagram:\s*["“](.*)["”]/s.exec(title)?.[1] : undefined);
      if (text) Object.assign(out, splitCaption(text));
      out.author = /-\s*([\w.]+)\s+(?:on|el)\s/.exec(desc ?? '')?.[1] ?? /^(.+?) (?:on|en) Instagram/.exec(title ?? '')?.[1];
      if (img) out.cover = img;
      out.title = title;
      if (out.caption || out.cover) break;
    } catch {
      /* siguiente intento */
    }
  }
  if (!out.caption) {
    try {
      const r = await fetch(`https://www.instagram.com/p/${code}/embed/captioned/`, { headers: { 'User-Agent': UA[0] } });
      if (r.ok) {
        const html = await r.text();
        const m = /class="Caption"[^>]*>([\s\S]*?)<div class="CaptionComments/i.exec(html);
        if (m) {
          const text = decode(m[1].replace(/<br\s*\/?>/gi, '\n').replace(/<a[^>]*class="CaptionUsername"[^>]*>[\s\S]*?<\/a>/i, '').replace(/<[^>]+>/g, '')).trim();
          if (text) Object.assign(out, splitCaption(text));
        }
        if (!out.cover) {
          const im = /<img[^>]+class="EmbeddedMediaImage"[^>]+src="([^"]+)"/i.exec(html);
          if (im) out.cover = decode(im[1]);
        }
      }
    } catch {
      /* nada */
    }
  }
  return out;
}

/** Descarga una imagen (máx. 1,5 MB) como data URL. */
export async function imageDataUrl(src?: string): Promise<string | undefined> {
  if (!src) return undefined;
  const t = await fetch(src, { headers: { 'User-Agent': UA[0] } }).catch(() => null);
  if (!t?.ok) return undefined;
  const buf = new Uint8Array(await t.arrayBuffer());
  if (buf.byteLength > 1_500_000) return undefined;
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return `data:${t.headers.get('content-type') || 'image/jpeg'};base64,${btoa(bin)}`;
}
