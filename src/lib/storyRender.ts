// Creador de historias: dibuja una historia de 1080×1920 con la foto, los bloques de texto y el logo,
// siguiendo la plantilla de la marca (tipografías, tamaños, líneas de arriba y de abajo).
import type { StoryBlock, StoryDesign, StoryFont, StorySize, StoryTemplate } from '../domain/types';

export const STORY_W = 1080;
export const STORY_H = 1920;

/** Tipografías incluidas en la app (para el canvas). */
export const STORY_FONTS: { family: string; label: string; weights: number[]; italic?: boolean }[] = [
  { family: 'Fraunces', label: 'Fraunces', weights: [400, 700], italic: true },
  { family: 'Montserrat', label: 'Montserrat', weights: [400, 700, 800] },
  { family: 'Outfit', label: 'Outfit', weights: [300, 400] },
  { family: 'Bebas Neue', label: 'Bebas Neue', weights: [400] },
  { family: 'Anton', label: 'Anton', weights: [400] },
  { family: 'Playfair Display', label: 'Playfair', weights: [700], italic: true },
  { family: 'Caveat', label: 'Caveat (a mano)', weights: [700] },
  { family: 'Pacifico', label: 'Pacifico', weights: [400] },
];

export const DEFAULT_TEMPLATE: StoryTemplate = {
  intro: { family: 'Fraunces', weight: 400, italic: true, ls: -0.01 },
  title: { family: 'Montserrat', weight: 800, upper: true, ls: -0.02 },
  info: { family: 'Outfit', weight: 400 },
  color: '#ffffff',
  accent: '#f6cf04',
  sizes: { grande: [48, 78, 30], normal: [42, 50, 30], pequeño: [34, 36, 27] },
  top: 250,
  bottom: 1780,
  logoW: 230,
  shade: 'bordes',
};

const hex = (x: unknown, d: string) => (typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x) ? x : d);
const fixFont = (f: Partial<StoryFont> | undefined, d: StoryFont): StoryFont => {
  const known = STORY_FONTS.find((x) => x.family === f?.family);
  if (!known) return d;
  const w = known.weights.includes(Number(f?.weight)) ? Number(f!.weight) : known.weights[known.weights.length - 1];
  return { family: known.family, weight: w, italic: !!f?.italic && !!known.italic, upper: !!f?.upper, ls: typeof f?.ls === 'number' ? Math.max(-0.08, Math.min(0.3, f.ls)) : 0 };
};
/** Normaliza una plantilla (de Banano, de una versión anterior o a medio rellenar). */
export function fixTemplate(t?: Partial<StoryTemplate>): StoryTemplate {
  const d = DEFAULT_TEMPLATE;
  const sz = (k: StorySize) => {
    const v = t?.sizes?.[k];
    return Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && n > 8 && n < 260) ? (v as [number, number, number]) : d.sizes[k];
  };
  return {
    intro: fixFont(t?.intro, d.intro),
    title: fixFont(t?.title, d.title),
    info: fixFont(t?.info, d.info),
    color: hex(t?.color, d.color),
    accent: hex(t?.accent, d.accent),
    sizes: { grande: sz('grande'), normal: sz('normal'), pequeño: sz('pequeño') },
    top: typeof t?.top === 'number' ? Math.max(60, Math.min(600, t.top)) : d.top,
    bottom: typeof t?.bottom === 'number' ? Math.max(1300, Math.min(1880, t.bottom)) : d.bottom,
    logo: t?.logo,
    logoW: typeof t?.logoW === 'number' ? Math.max(80, Math.min(600, t.logoW)) : d.logoW,
    shade: t?.shade === 'ninguno' || t?.shade === 'oscurecer' ? t.shade : 'bordes',
  };
}

const css = (f: StoryFont, px: number) => `${f.italic ? 'italic ' : ''}${f.weight} ${Math.round(px * 10) / 10}px "${f.family}"`;

/** Carga las tipografías antes de dibujar (si no, el lienzo usaría la de sistema). */
/* Cualquier tipografía: las de serie van dentro de la app; las de Google Fonts se piden por nombre;
   las demás (de Canva, compradas) se suben como archivo y se cargan desde vuestro almacén. */
const BUNDLED = new Set(STORY_FONTS.map((f) => f.family));
const linked = new Set<string>();
const added = new Set<string>();
async function ensureFont(f: StoryFont) {
  if (f.src) {
    const key = `${f.family}|${f.src}`;
    if (added.has(key)) return;
    added.add(key);
    const { resolveMedia } = await import('./media');
    const url = await resolveMedia(f.src);
    if (!url) return;
    try {
      const face = new FontFace(f.family, `url(${url})`, { weight: String(f.weight || 400), style: f.italic ? 'italic' : 'normal' });
      await face.load();
      document.fonts.add(face);
    } catch { added.delete(key); }
    return;
  }
  if (BUNDLED.has(f.family) || typeof document === 'undefined') return;
  const spec = `${f.family}|${f.weight}|${f.italic ? 1 : 0}`;
  if (linked.has(spec)) return;
  linked.add(spec);
  const fam = encodeURIComponent(f.family).replace(/%20/g, '+');
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${fam}:ital,wght@${f.italic ? 1 : 0},${f.weight || 400}&display=swap`;
  await new Promise<void>((ok) => { link.onload = () => ok(); link.onerror = () => ok(); document.head.appendChild(link); setTimeout(ok, 4000); });
}
/** ¿Se ha cargado de verdad esa tipografía? (para avisar si el nombre no existe) */
export async function fontAvailable(f: StoryFont): Promise<boolean> {
  await ensureFont(f);
  await document.fonts.load(css(f, 40), 'Abc').catch(() => []);
  return document.fonts.check(css(f, 40), 'Abc');
}
export async function loadStoryFonts(t: StoryTemplate) {
  await Promise.all([t.intro, t.title, t.info].map((f) => ensureFont(f).catch(() => undefined)));
  await Promise.all([t.intro, t.title, t.info].map((f) => document.fonts.load(css(f, 60), 'ÁÑáñ¿?¡!').catch(() => [])));
}

type Ctx = CanvasRenderingContext2D;
function setFont(ctx: Ctx, f: StoryFont, px: number) {
  ctx.font = css(f, px);
  (ctx as any).letterSpacing = `${(f.ls ?? 0) * px}px`;
}
function wrap(ctx: Ctx, text: string, max: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const w of para.split(/\s+/).filter(Boolean)) {
      const t = line ? `${line} ${w}` : w;
      if (ctx.measureText(t).width > max && line) {
        out.push(line);
        line = w;
      } else line = t;
    }
    if (line) out.push(line);
  }
  return out;
}
/** Reparte las líneas para que queden equilibradas (no una larga y otra de una palabra). */
function balance(ctx: Ctx, lines: string[], max: number): string[] {
  if (lines.length !== 2) return lines;
  const words = lines.join(' ').split(' ');
  let best = lines;
  let score = Infinity;
  for (let k = 1; k < words.length; k++) {
    const a = words.slice(0, k).join(' ');
    const b = words.slice(k).join(' ');
    const wa = ctx.measureText(a).width;
    const wb = ctx.measureText(b).width;
    if (wa > max || wb > max) continue;
    const sc = Math.abs(wa - wb);
    if (sc < score) {
      score = sc;
      best = [a, b];
    }
  }
  return best;
}

/** Dónde ha quedado cada cosa (en px de la historia), para tocarla y arrastrarla en el editor */
export interface LineBox { role: 'intro' | 'title' | 'info'; y0: number; y1: number; x0: number; x1: number }
export interface BlockBox { y0: number; y1: number; lines: LineBox[] }
export interface StoryLayout { top?: BlockBox; bottom?: BlockBox; logo?: { x0: number; y0: number; x1: number; y1: number }; topY: number; botY: number }

interface Line { text: string; role: 'intro' | 'title' | 'info'; px: number; h: number; w: number; gapBefore: number }

/** Prepara las líneas de un bloque (tamaños, saltos de línea y huecos). */
function layoutBlock(ctx: Ctx, b: StoryBlock, t: StoryTemplate): Line[] {
  const k = Math.max(0.5, Math.min(1.6, b.scale ?? 1));
  const [pi, pt, pf] = t.sizes[b.size ?? 'grande'].map((x) => x * k) as [number, number, number];
  const out: Line[] = [];
  const add = (role: Line['role'], raw: string | undefined, px0: number, max: number, maxLines: number, lh: number) => {
    if (!raw?.trim()) return;
    const f = t[role];
    const text = f.upper ? raw.toLocaleUpperCase('es-ES') : raw;
    let px = px0;
    setFont(ctx, f, px);
    let lines = wrap(ctx, text, max);
    while (lines.length > maxLines && px > px0 * 0.6) {
      px *= 0.93;
      setFont(ctx, f, px);
      lines = wrap(ctx, text, max);
    }
    lines = balance(ctx, lines, max);
    const gapFirst = !out.length ? 0 : role === 'title' ? px * 0.1 : px * 0.45;
    lines.forEach((l, i) => out.push({ text: l, role, px, h: px * lh, w: ctx.measureText(l).width, gapBefore: i ? 0 : gapFirst }));
  };
  add('intro', b.intro, pi, 940, 2, 1.18);
  // Titular: como en las vuestras, en una línea siempre que quepa a buen tamaño; si no, en dos equilibradas
  if (b.title?.trim()) {
    const f = t.title;
    const text = f.upper ? b.title.toLocaleUpperCase('es-ES') : b.title;
    const MAXW = 870;
    setFont(ctx, f, pt);
    const w1 = ctx.measureText(text).width;
    const one = (pt * MAXW) / w1;
    let lines: string[];
    let px: number;
    const minOne = Math.max(26, pt * 0.5);
    if (one >= minOne) {
      px = Math.min(pt, one);
      lines = [text];
    } else {
      px = pt * 0.86;
      for (let n = 2; ; n++) {
        setFont(ctx, f, px);
        lines = balance(ctx, wrap(ctx, text, (w1 * px) / pt / n + px * 2.2), MAXW);
        const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
        if (widest > MAXW) px *= MAXW / widest;
        if (lines.length <= n || n >= 4) break;
      }
    }
    setFont(ctx, f, px);
    const gap = out.length ? px * 0.1 : 0;
    lines.forEach((l, i) => out.push({ text: l, role: 'title', px, h: px * 1.04, w: ctx.measureText(l).width, gapBefore: i ? 0 : gap }));
  }
  // La línea pequeña (horario, «reserva tu mesa»…) tiene que leerse bien en el móvil: nunca diminuta
  add('info', b.info, Math.max(pf, 38, pi * 0.8), 900, 2, 1.25);
  return out;
}

const blockHeight = (ls: Line[]) => ls.reduce((s, l) => s + l.gapBefore + l.h, 0);

function drawMark(ctx: Ctx, kind: 'circulo' | 'subrayado', l: Line, cy: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const cx = STORY_W / 2;
  if (kind === 'circulo') {
    const rx = l.w / 2 + Math.max(30, l.px * 0.9);
    const ry = l.h / 2 + l.px * 0.32;
    ctx.lineWidth = Math.max(4, l.px * 0.13);
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, -0.02, 0.15, Math.PI * 2 - 0.05);
    ctx.stroke();
    ctx.lineWidth *= 0.55;
    ctx.beginPath();
    ctx.ellipse(cx + 4, cy - 3, rx - 3, ry + 2, 0.015, -0.4, 0.6);
    ctx.stroke();
  } else {
    // Línea ondulada bajo el texto
    const w = Math.min(l.w * 0.75, 700);
    const y = cy + l.h * 0.44;
    ctx.lineWidth = Math.max(4, l.px * 0.075);
    ctx.beginPath();
    const steps = 60;
    for (let i = 0; i <= steps; i++) {
      const x = cx - w / 2 + (w * i) / steps;
      const yy = y + Math.sin((i / steps) * Math.PI * 7) * Math.max(4, l.px * 0.06);
      if (i) ctx.lineTo(x, yy);
      else ctx.moveTo(x, yy);
    }
    ctx.stroke();
  }
  ctx.restore();
}

/** Dibuja un bloque; si `fromTop`, empieza en y; si no, termina en y. */
function drawBlock(ctx: Ctx, b: StoryBlock, t: StoryTemplate, y: number, fromTop: boolean): BlockBox | undefined {
  const lines = layoutBlock(ctx, b, t);
  if (!lines.length) return undefined;
  let cur = fromTop ? y : y - blockHeight(lines);
  const box: BlockBox = { y0: cur, y1: cur + blockHeight(lines), lines: [] };
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = t.color;
  const markRole = b.markOn ?? (b.mark === 'subrayado' ? 'title' : 'info');
  let marked = false;
  for (const l of lines) {
    cur += l.gapBefore;
    const cy = cur + l.h / 2;
    box.lines.push({ role: l.role, y0: cur, y1: cur + l.h, x0: (STORY_W - l.w) / 2, x1: (STORY_W + l.w) / 2 });
    setFont(ctx, t[l.role], l.px);
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = l.px * 0.35;
    ctx.fillText(l.text, STORY_W / 2, cy + (l.role === 'title' ? l.px * 0.04 : 0));
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    if (b.mark && b.mark !== 'ninguna' && !marked && l.role === markRole) {
      // el subrayado va bajo la última línea del titular
      const isLast = lines.filter((x) => x.role === l.role).slice(-1)[0] === l;
      if (b.mark === 'circulo' || isLast) {
        drawMark(ctx, b.mark, l, cy, b.markColor ?? t.accent);
        marked = true;
      }
    }
    cur += l.h;
  }
  return box;
}

export interface Drawable { width: number; height: number }

/** Dibuja la historia (foto + textos + logo) en el lienzo, a la escala pedida. */
export function drawStory(canvas: HTMLCanvasElement, img: CanvasImageSource & Drawable, t: StoryTemplate, d: StoryDesign, logo?: (CanvasImageSource & Drawable) | null, scale = 1): StoryLayout {
  canvas.width = Math.round(STORY_W * scale);
  canvas.height = Math.round(STORY_H * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const r = Math.max(STORY_W / img.width, STORY_H / img.height);
  ctx.drawImage(img, (STORY_W - img.width * r) / 2, (STORY_H - img.height * r) / 2, img.width * r, img.height * r);
  if (t.shade === 'bordes') {
    const g = ctx.createLinearGradient(0, 0, 0, STORY_H);
    g.addColorStop(0, 'rgba(0,0,0,0.38)');
    g.addColorStop(0.3, 'rgba(0,0,0,0)');
    g.addColorStop(0.68, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, STORY_W, STORY_H);
  } else if (t.shade === 'oscurecer') {
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(0, 0, STORY_W, STORY_H);
  }
  const where = d.logo ?? (d.top && !d.bottom ? 'abajo' : !d.top && d.bottom ? 'arriba' : 'no');
  let topY = t.top + 12;
  let botY = t.bottom - 10;
  let logoBox: StoryLayout['logo'];
  if (logo && where !== 'no') {
    const w = t.logoW;
    const h = (logo.height / logo.width) * w;
    const y = where === 'arriba' ? t.top + 10 - h : t.bottom - 10 - h;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.3)';
    ctx.shadowBlur = 18;
    ctx.drawImage(logo, (STORY_W - w) / 2, y, w, h);
    ctx.restore();
    logoBox = { x0: (STORY_W - w) / 2, y0: y, x1: (STORY_W + w) / 2, y1: y + h };
    // si el logo comparte lado con un bloque, el bloque se aparta
    if (where === 'arriba') topY = y + h + 50;
    else botY = y - 44;
  }
  const bY0 = botY - (where === 'abajo' ? 0 : 30);
  // Bloques arrastrados: se mueven, pero nunca pasan de las líneas de arriba y de abajo ni se pisan
  const hTop = d.top ? blockHeight(layoutBlock(ctx, d.top, t)) : 0;
  const hBot = d.bottom ? blockHeight(layoutBlock(ctx, d.bottom, t)) : 0;
  const tY = Math.max(t.top, Math.min(topY + (d.top?.dy ?? 0), (d.bottom ? bY0 - hBot - 40 : t.bottom) - hTop));
  const bY = Math.min(t.bottom, Math.max(bY0 + (d.bottom?.dy ?? 0), (d.top ? tY + hTop + 40 : t.top) + hBot));
  // Si el texto cae sobre una zona clara (un plato blanco, una pared…), se oscurece un poco esa franja
  if (d.top) protect(ctx, tY - 30, tY + hTop + 30, scale);
  if (d.bottom) protect(ctx, bY - hBot - 30, bY + 30, scale);
  const top = d.top ? drawBlock(ctx, d.top, t, tY, true) : undefined;
  const bottom = d.bottom ? drawBlock(ctx, d.bottom, t, bY, false) : undefined;
  return { top, bottom, logo: logoBox, topY, botY: bY0 };
}

/** Brillo medio de una franja de la historia (0-1) y cuánto hay casi blanco. */
function brightness(ctx: Ctx, y0: number, y1: number, scale: number): { mean: number; white: number } | null {
  try {
    const x = Math.round(120 * scale);
    const y = Math.max(0, Math.round(y0 * scale));
    const w = Math.round((STORY_W - 240) * scale);
    const h = Math.max(1, Math.min(Math.round(STORY_H * scale) - y, Math.round((y1 - y0) * scale)));
    const px = ctx.getImageData(x, y, w, h).data;
    let sum = 0;
    let white = 0;
    let n = 0;
    const step = Math.max(4, Math.floor(px.length / 4 / 4000)) * 4;
    for (let i = 0; i < px.length; i += step) {
      const l = (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
      sum += l;
      if (l > 0.78) white++;
      n++;
    }
    return n ? { mean: sum / n, white: white / n } : null;
  } catch {
    return null; // foto de otro sitio sin permiso para leerla: se deja como está
  }
}

function protect(ctx: Ctx, y0: number, y1: number, scale: number) {
  const b = brightness(ctx, y0, y1, scale);
  if (!b || (b.mean < 0.5 && b.white < 0.12)) return;
  const k = Math.min(0.55, 0.22 + Math.max(b.mean - 0.45, 0) * 0.9 + b.white * 0.5);
  const pad = 70;
  const g = ctx.createLinearGradient(0, y0 - pad, 0, y1 + pad);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(0.25, `rgba(0,0,0,${k})`);
  g.addColorStop(0.75, `rgba(0,0,0,${k})`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, y0 - pad, STORY_W, y1 - y0 + pad * 2);
}

/** Abre una foto (File, Blob o URL) lista para dibujar, opcionalmente reducida. */
export async function openImage(src: File | Blob | string, maxSide?: number): Promise<ImageBitmap | HTMLImageElement> {
  const blob = typeof src === 'string' ? await (await fetch(src)).blob() : src;
  if ('createImageBitmap' in window) {
    try {
      const probe = await createImageBitmap(blob);
      if (!maxSide || Math.max(probe.width, probe.height) <= maxSide) return probe;
      const k = maxSide / Math.max(probe.width, probe.height);
      const small = await createImageBitmap(probe, { resizeWidth: Math.round(probe.width * k), resizeHeight: Math.round(probe.height * k), resizeQuality: 'high' });
      probe.close();
      return small;
    } catch {
      /* sigue con <img> */
    }
  }
  const url = URL.createObjectURL(blob);
  const im = new Image();
  im.src = url;
  await im.decode();
  return im;
}

/** Miniatura en JPEG (base64, sin prefijo) para que Banano la vea. */
export async function thumbB64(src: File | Blob | string, maxSide = 512): Promise<string> {
  const img = await openImage(src, maxSide);
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  c.getContext('2d')!.drawImage(img, 0, 0);
  return c.toDataURL('image/jpeg', 0.72).split(',')[1];
}

export const canvasBlob = (c: HTMLCanvasElement, q = 0.9) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('No se pudo crear la imagen'))), 'image/jpeg', q));
