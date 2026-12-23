// Documento del plan de contenido (páginas 16:9 de 1440×810), con la plantilla de Canva de cada marca.
// Orden: portada · feed de redes · una página por publicación · parrilla · feed de historias · una página por pack · parrilla de historias · rodaje.
import { fmtDayMonth as fmtDM } from '../domain/dates';
import { createContext, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Client, ContentPlan } from '../domain/types';
import { itemColor, monthUpper, packColor, packSummary, planImgRefs, planMain, planPalette, readable } from '../domain/plans';
import type { PlanItem, StoryPack, StoryPiece } from '../domain/types';
import { ArrowDown, ArrowUp, Check, Copy, PenLine, Plus, Trash2, Undo2 } from 'lucide-react';
import { ZoomStage } from './ZoomStage';
import { resolveMedia, useMedia } from '../lib/media';

export interface Imgs { logo?: string; parrilla?: string; rodaje1?: string; rodaje2?: string }

const W = 1440;
const H = 810;

/* ---------- Edición directa sobre el documento ---------- */
/** Cómo se edita el documento: cada cambio es una función sobre el plan (los textos se guardan al salir del texto). */
export interface DocEdit {
  up: (fn: (p: ContentPlan) => ContentPlan) => void;
  /** Ir a una página (al tocar un cuadradito de la parrilla) */
  goTo?: (page: number) => void;
}
export const EdCtx = createContext<DocEdit | null>(null);
export const MAX_POSTS = 15;
export const MAX_PACKS = 20;
export const MAX_PIECES = 5;
export const FORMATS: PlanItem['format'][] = ['Reel', 'Carrusel', 'Carrusel mixto', 'Estático'];
export const KINDS: StoryPiece['kind'][] = ['Vídeo', 'Foto', 'Texto', 'Encuesta'];
export const newPost = (): PlanItem => ({ format: 'Reel', concept: 'Nueva publicación', pillar: 'Pilar', description: 'Escribe aquí la idea.', how: '' });
export const newPack = (): StoryPack => ({ concept: 'Nuevo pack', pillar: '', description: 'Resumen del pack.', pieces: [{ kind: 'Vídeo', desc: 'Qué se ve en esta historia' }], how: '' });

/** Texto del documento: en modo edición se toca y se escribe encima; se guarda al salir. */
export function T({ v, save, multi, ph, className, style }: { v: string; save?: (v: string) => void; multi?: boolean; ph?: string; className?: string; style?: CSSProperties }) {
  const ed = useContext(EdCtx);
  if (!ed || !save) return <span className={className} style={style}>{v}</span>;
  return (
    <span
      key={v}
      className={`pd-ed${multi ? ' multi' : ''}${className ? ` ${className}` : ''}`}
      style={style}
      contentEditable
      suppressContentEditableWarning
      spellCheck
      data-ph={ph ?? 'Escribe aquí'}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !multi) {
          e.preventDefault();
          e.currentTarget.blur();
        }
        if (e.key === 'Escape') {
          e.currentTarget.textContent = v;
          e.currentTarget.blur();
        }
      }}
      onPaste={(e) => {
        e.preventDefault();
        const t = e.clipboardData.getData('text/plain');
        document.execCommand('insertText', false, multi ? t : t.replace(/\s*\n+\s*/g, ' '));
      }}
      onBlur={(e) => {
        const raw = multi ? e.currentTarget.innerText : e.currentTarget.textContent ?? '';
        const t = raw.replace(/ /g, ' ').replace(/\n{3,}/g, '\n\n').trim();
        if (t !== v) save(t);
      }}
    >
      {v}
    </span>
  );
}

/** Opción de una lista (formato del post, tipo de historia): en edición, un desplegable encima. */
export function Pick<V extends string>({ v, opts, save, upper }: { v: V; opts: readonly V[]; save?: (v: V) => void; upper?: boolean }) {
  const ed = useContext(EdCtx);
  const shown = upper ? v.toUpperCase() : v;
  if (!ed || !save) return <>{shown}</>;
  return (
    <span className="pd-pick" onClick={(e) => e.stopPropagation()}>
      {shown}
      <select value={v} onChange={(e) => save(e.target.value as V)} aria-label="Cambiar">
        {opts.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </span>
  );
}

/** Botón que solo existe mientras se edita (no sale en el PDF). */
export function Add({ children, onClick, className, style }: { children: ReactNode; onClick: () => void; className?: string; style?: CSSProperties }) {
  const ed = useContext(EdCtx);
  if (!ed) return null;
  return <button type="button" className={`pd-add${className ? ` ${className}` : ''}`} style={style} onClick={(e) => { e.stopPropagation(); onClick(); }}>{children}</button>;
}

/** Título grande de la plantilla. */
function Title({ children, size, color, style }: { children: ReactNode; size: number; color: string; style?: CSSProperties }) {
  return <div className="pd-title" style={{ fontSize: size, color, ...style }}>{children}</div>;
}

function Page({ children, bg, k }: { children: ReactNode; bg: string; k?: number }) {
  return (
    <div className="pd-page" style={{ width: W, height: H, background: bg, transform: k && k !== 1 ? `scale(${k})` : undefined }}>
      {children}
    </div>
  );
}

const steps = (how?: string) => (how ?? '').split(/\n+/).map((x) => x.replace(/^\s*(\d+[.)]|[-•])\s*/, '').trim()).filter(Boolean);
const two = (n: number) => String(n).padStart(2, '0');

/** Tamaño de letra que hace caber un texto en una caja (aprox.). */
function fit(text: string, width: number, height: number, max: number, min: number, lh = 1.45): number {
  for (let fs = max; fs > min; fs -= 0.5) {
    const perLine = width / (fs * 0.55);
    const lines = text.split('\n').reduce((s, l) => s + Math.max(1, Math.ceil(l.length / perLine)), 0);
    if (lines * fs * lh <= height) return fs;
  }
  return min;
}

/* «Cómo lo haremos» largo: los pasos que no caben siguen en hojas propias de la misma publicación. */
const STEP_W = 815 - 118; // ancho del cuerpo menos los botones ↑ ↓ × del editor (así cabe igual en el PDF)
const clampFs = (x?: number) => Math.max(0.7, Math.min(1.4, x ?? 1));
let measureCtx: CanvasRenderingContext2D | null | undefined;
/** Cuántas líneas ocupa un texto a ese tamaño y ancho (mide con la letra de verdad; sin navegador, aproxima). */
function lineCount(text: string, px: number, width: number): number {
  if (measureCtx === undefined) {
    try { measureCtx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null; } catch { measureCtx = null; }
  }
  const ctx = measureCtx;
  if (!ctx) return Math.max(1, Math.ceil(text.length / (width / (px * 0.56))));
  const fam = (typeof document !== 'undefined' && getComputedStyle(document.documentElement).getPropertyValue('--sans').trim()) || 'Montserrat, sans-serif';
  ctx.font = `500 ${px}px ${fam}`;
  let lines = 1;
  let cur = 0;
  const space = ctx.measureText(' ').width;
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const ww = ctx.measureText(w).width;
    if (cur && cur + space + ww > width) { lines += 1 + Math.floor(ww / width); cur = ww % width; }
    else cur = cur ? cur + space + ww : ww;
  }
  return lines;
}
/** Alto de un paso (con su número y el hueco hasta el siguiente). */
function stepH(text: string, fs: number, width = STEP_W) {
  return lineCount(text, fs, width - fs * 1.75 - 14) * fs * 1.5 + fs * 0.7;
}
/** Hasta dónde pueden llegar los pasos (deja sitio a «Sigue en la hoja siguiente»). */
const STEP_BOTTOM = 722;
/** Hueco libre para los pasos en la hoja principal de una publicación. */
function postRoom(it: PlanItem) {
  const sc = clampFs(it.fs);
  const tSize = it.concept.length > 26 ? 64 : 80;
  const tLines = Math.max(1, Math.ceil(it.concept.length / (820 / (tSize * 0.6))));
  const ideaFs = fit(it.description, 780, 170, 28 * sc, 14);
  const ideaLines = it.description.split('\n').reduce((n, l) => n + lineCount(l, ideaFs, 780), 0);
  return STEP_BOTTOM - (255 + tLines * tSize * 0.9 + ideaLines * ideaFs * 1.45);
}
const PACK_ROOM = STEP_BOTTOM - 655;
const CONT_ROOM = STEP_BOTTOM - 150;
/** Reparte los pasos en hojas: [inicio, fin) de cada hoja. La primera es la hoja de la publicación. */
export function stepPages(how: string | undefined, o: { first?: number; fs?: number; room: number; step?: number }): [number, number][] {
  const st = steps(how);
  const fs = (o.step ?? 21) * clampFs(o.fs);
  const out: [number, number][] = [];
  let i = 0;
  // Primera hoja: lo que digáis vosotros o lo que quepa
  if (o.first !== undefined) i = Math.max(0, Math.min(st.length, o.first));
  else {
    let h = 0;
    while (i < st.length && h + stepH(st[i], fs) <= o.room) h += stepH(st[i++], fs);
  }
  out.push([0, i]);
  while (i < st.length) {
    const a = i;
    let h = 0;
    while (i < st.length && (i === a || h + stepH(st[i], fs) <= CONT_ROOM)) h += stepH(st[i++], fs);
    out.push([a, i]);
  }
  return out;
}
export const postPages = (it: PlanItem) => stepPages(it.how, { first: it.howFirst, fs: it.fs, room: postRoom(it) });
export const packPages = (p: StoryPack) => stepPages(p.how, { first: p.howFirst, fs: p.fs, room: PACK_ROOM, step: 17 });

/* Cambios sobre el plan */
const setAt = <X,>(arr: X[], i: number, p: Partial<X>) => arr.map((x, k) => (k === i ? { ...x, ...p } : x));
const itemUp = (i: number, p: Partial<PlanItem>) => (pl: ContentPlan): ContentPlan => ({ ...pl, items: setAt(pl.items, i, p) });
const packUp = (i: number, p: Partial<StoryPack>) => (pl: ContentPlan): ContentPlan => ({ ...pl, stories: setAt(pl.stories ?? [], i, p) });
const textUp = (key: string, v: string) => (pl: ContentPlan): ContentPlan => ({ ...pl, look: { ...pl.look, texts: { ...pl.look?.texts, [key]: v } } });

/** Lista de pasos «cómo lo haremos» (cada paso se edita; vacío = se quita). Puede ser un trozo [from, to) de la lista. */
function Steps({ how, save, fs, color, from = 0, to, last = true }: { how?: string; save: (how: string) => void; fs: number; color: string; from?: number; to?: number; last?: boolean }) {
  const ed = useContext(EdCtx);
  const st = steps(how);
  const end = to ?? st.length;
  const set = (arr: string[]) => save(arr.filter((x) => x.trim()).join('\n'));
  const swap = (a: number, b: number) => { const n = [...st]; [n[a], n[b]] = [n[b], n[a]]; set(n); };
  return (
    <ol className="pd-steps" style={{ fontSize: fs, ['--c' as string]: color }}>
      {st.slice(from, end).map((x, q) => {
        const i = from + q;
        return (
          <li key={i}>
            <span>{i + 1}</span>
            <T v={x} save={(v) => set(st.map((y, z) => (z === i ? v : y)))} ph="Paso (vacío se quita)" />
            {ed && (
              <span className="pd-stepctl" data-noexport>
                <button type="button" aria-label="Subir paso" disabled={!i} onClick={() => swap(i, i - 1)}>↑</button>
                <button type="button" aria-label="Bajar paso" disabled={i >= st.length - 1} onClick={() => swap(i, i + 1)}>↓</button>
                <button type="button" aria-label="Quitar paso" onClick={() => set(st.filter((_, z) => z !== i))}>×</button>
              </span>
            )}
          </li>
        );
      })}
      {last && <Add onClick={() => set([...st, 'Nuevo paso'])} className="li">+ Añadir paso</Add>}
    </ol>
  );
}

/** Rótulo de arriba de cada página («FEED DE REDES · 1 DE 9 · [MARCA]»): se edita o se borra para todas las páginas de ese tipo.
 * Se guarda como plantilla: {n}, {total} y {marca} se rellenan en cada página. */
function fillLine(t: string, n: number, total: number, name: string) {
  return t.replace(/\{n\}/g, String(n)).replace(/\{total\}/g, String(total)).replace(/\{marca\}/g, name);
}
function toTemplate(v: string, n: number, total: number, name: string) {
  let t = name ? v.split(name).join('{marca}') : v;
  const once = (s: string, num: number, ph: string) => {
    const re = new RegExp(`(^|[^\\d{])${num}(?![\\d}])`);
    return re.test(s) ? s.replace(re, `$1${ph}`) : s;
  };
  t = once(t, n, '{n}');
  t = once(t, total, '{total}');
  return t;
}
function Kicker({ c, k, d, n, total, name, color }: { c: PostCtx; k: string; d: string; n: number; total: number; name: string; color: string }) {
  const ed = useContext(EdCtx);
  const tpl = c.tx(k, d);
  const v = fillLine(tpl, n, total, name);
  if (!v.trim() && !ed) return null;
  const save = c.up ? (x: string) => c.up!(textUp(k, toTemplate(x, n, total, name))) : undefined;
  return <div className="pd-kick" style={{ color }}><T v={v} save={save} ph="(sin rótulo: escribe para ponerlo)" /></div>;
}

interface PostCtx { tx: (k: string, d: string) => string; st: (k: string) => ((v: string) => void) | undefined; up?: DocEdit['up'] }

/** Página de una publicación del feed: qué es y cómo lo haremos (los pasos que no caben siguen en otra hoja). */
function PostPage({ it, i, total, color, name, k, c }: { it: PlanItem; i: number; total: number; color: string; name: string; k?: number; c: PostCtx }) {
  const st = steps(it.how);
  const parts = postPages(it);
  const [, firstEnd] = parts[0];
  const txt = readable(color);
  const n = i + 1;
  const sc = clampFs(it.fs);
  const ideaFs = fit(it.description, 780, 170, 28 * sc, 14);
  const stepFs = 21 * sc;
  const up = c.up;
  const save = <K extends keyof PlanItem>(f: K) => (up ? (v: PlanItem[K]) => up(itemUp(i, { [f]: v } as Partial<PlanItem>)) : undefined);
  return (
    <Page bg="#fff" k={k}>
      <PostSide it={it} n={n} color={color} c={c} save={save} />
      <div className="pd-body">
        <Kicker c={c} k="post.line" d={`${c.tx('post.kick', 'FEED DE REDES')} · {n} DE {total} · [{marca}]`} n={n} total={total} name={name} color={txt} />
        <Title size={it.concept.length > 26 ? 64 : 80} color="#111" style={{ position: 'relative', marginTop: 18, maxWidth: 820 }}>
          <T v={it.concept} save={save('concept')} className="pd-bold pd-up" ph="TÍTULO" />
        </Title>
        <div className="pd-h" style={{ color: txt, marginTop: 40 }}><T v={c.tx('post.idea', 'LA IDEA')} save={c.st('post.idea')} /></div>
        <p className="pd-p" style={{ fontSize: ideaFs }}><T v={it.description} save={save('description')} multi ph="La idea" /></p>
        {(st.length > 0 || up) && (firstEnd > 0 || up || parts.length === 1) && (
          <>
            <div className="pd-h" style={{ color: txt, marginTop: 40 }}><T v={c.tx('post.how', 'CÓMO LO HAREMOS')} save={c.st('post.how')} /></div>
            <Steps how={it.how} save={(v) => up?.(itemUp(i, { how: v }))} fs={stepFs} color={color} from={0} to={firstEnd} last={parts.length === 1} />
            {parts.length > 1 && <p className="pd-more" style={{ color: txt }}>Sigue en la hoja siguiente →</p>}
          </>
        )}
      </div>
    </Page>
  );
}

function PostSide({ it, n, color, c, save, cont }: { it: PlanItem; n: number; color: string; c: PostCtx; save: <K extends keyof PlanItem>(f: K) => ((v: PlanItem[K]) => void) | undefined; cont?: boolean }) {
  return (
    <div className="pd-side" style={{ background: color }}>
      <div className="pd-side-k"><T v={c.tx('post.side', 'PUBLICACIÓN')} save={c.st('post.side')} /></div>
      <Title size={250} color="#fff" style={{ position: 'absolute', left: 0, right: 0, top: 150, textAlign: 'center' }}><span className="pd-bold">{two(n)}</span></Title>
      <div className="pd-side-f">{cont ? it.format.toUpperCase() : <Pick v={it.format} opts={FORMATS} save={save('format')} upper />}</div>
      {cont ? <div className="pd-side-p">continuación</div> : (it.pillar || c.up) && <div className="pd-side-p"><T v={it.pillar} save={save('pillar')} ph="Pilar" /></div>}
    </div>
  );
}

/** Hoja de continuación: solo «cómo lo haremos», con la numeración seguida. */
function StepsPage({ how, from, to, last, n, total, color, name, k, c, save, side, kick, fs }: {
  how?: string; from: number; to: number; last: boolean; n: number; total: number; color: string; name: string; k?: number; c: PostCtx;
  save: (v: string) => void; side: ReactNode; kick: string; fs: number;
}) {
  const txt = readable(color);
  return (
    <Page bg="#fff" k={k}>
      {side}
      <div className="pd-body">
        <Kicker c={c} k={kick} d={`${c.tx(kick === 'post.line' ? 'post.kick' : 'pack.kick', kick === 'post.line' ? 'FEED DE REDES' : 'FEED DE HISTORIAS')} · ${kick === 'post.line' ? '' : 'PACK '}{n} DE {total} · [{marca}]`} n={n} total={total} name={name} color={txt} />
        <div className="pd-h" style={{ color: txt, marginTop: 34 }}>{c.tx('post.how', 'CÓMO LO HAREMOS')} <span style={{ opacity: 0.6 }}>(sigue)</span></div>
        <Steps how={how} save={save} fs={fs} color={color} from={from} to={to} last={last} />
      </div>
    </Page>
  );
}

function PackSide({ p, n, color, c, cont }: { p: StoryPack; n: number; color: string; c: PostCtx; cont?: boolean }) {
  return (
    <div className="pd-side" style={{ background: color }}>
      <div className="pd-side-k"><T v={c.tx('pack.side', 'PACK DE HISTORIAS')} save={c.st('pack.side')} /></div>
      <Title size={250} color="#fff" style={{ position: 'absolute', left: 0, right: 0, top: 150, textAlign: 'center' }}><span className="pd-bold">{two(n)}</span></Title>
      <div className="pd-side-f">{(p.day ?? '').toUpperCase()}</div>
      <div className="pd-side-p">{cont ? 'continuación' : packSummary(p.pieces)}</div>
    </div>
  );
}

function PackPage({ p, i, total, color, name, k, c }: { p: StoryPack; i: number; total: number; color: string; name: string; k?: number; c: PostCtx }) {
  const st = steps(p.how);
  const parts = packPages(p);
  const firstEnd = parts[0][1];
  const sc = clampFs(p.fs);
  const txt = readable(color);
  const n = i + 1;
  const up = c.up;
  const pieces = p.pieces.slice(0, MAX_PIECES);
  const slots = pieces.length + (up && pieces.length < MAX_PIECES ? 1 : 0);
  const cw = slots > 4 ? 148 : slots > 3 ? 178 : 205;
  const save = <K extends keyof StoryPack>(f: K) => (up ? (v: StoryPack[K]) => up(packUp(i, { [f]: v } as Partial<StoryPack>)) : undefined);
  const setPieces = (arr: StoryPiece[]) => up?.(packUp(i, { pieces: arr }));
  return (
    <Page bg="#fff" k={k}>
      <PackSide p={p} n={n} color={color} c={c} />
      <div className="pd-body">
        <Kicker c={c} k="pack.line" d={`${c.tx('pack.kick', 'FEED DE HISTORIAS')} · PACK {n} DE {total} · [{marca}]`} n={n} total={total} name={name} color={txt} />
        <Title size={p.concept.length > 26 ? 60 : 74} color="#111" style={{ position: 'relative', marginTop: 16, maxWidth: 820 }}>
          <T v={p.concept} save={save('concept')} className="pd-bold pd-up" ph="TÍTULO DEL PACK" />
        </Title>
        <p className="pd-p" style={{ fontSize: fit(p.description, 800, 70, 24 * sc, 13) }}><T v={p.description} save={save('description')} ph="Resumen del pack" /></p>
        <div className="pd-stories">
          {pieces.map((x, j) => (
            <div key={j} className="pd-story" style={{ width: cw, ['--c' as string]: color }}>
              <b>{j + 1} · <Pick v={x.kind} opts={KINDS} save={up ? (v) => setPieces(pieces.map((y, q) => (q === j ? { ...y, kind: v } : y))) : undefined} upper /></b>
              <span style={{ fontSize: fit(x.desc, cw - 30, 190, 20 * sc, 11, 1.35) }}>
                <T v={x.desc} save={up ? (v) => setPieces(pieces.map((y, q) => (q === j ? { ...y, desc: v } : y))) : undefined} ph="Qué se ve" />
              </span>
              <Add className="pd-x" onClick={() => setPieces(pieces.filter((_, q) => q !== j))}>×</Add>
            </div>
          ))}
          {pieces.length < MAX_PIECES && (
            <Add className="pd-story pd-story-add" style={{ width: cw }} onClick={() => setPieces([...pieces, { kind: 'Vídeo', desc: 'Qué se ve en esta historia' }])}>+<small>Añadir historia</small></Add>
          )}
        </div>
        {(st.length > 0 || up) && (
          <>
            <div className="pd-h" style={{ color: txt, marginTop: 26 }}><T v={c.tx('post.how', 'CÓMO LO HAREMOS')} save={c.st('post.how')} /></div>
            <Steps how={p.how} save={(v) => up?.(packUp(i, { how: v }))} fs={17 * sc} color={color} from={0} to={firstEnd} last={parts.length === 1} />
            {parts.length > 1 && <p className="pd-more" style={{ color: txt }}>Sigue en la hoja siguiente →</p>}
          </>
        )}
      </div>
    </Page>
  );
}

/** Qué es cada página (para el editor: barra de acciones de cada una). */
export type PageKind = 'cover' | 'feed' | 'post' | 'postx' | 'grid' | 'sfeed' | 'pack' | 'packx' | 'sgrid' | 'ads' | 'shoot';
/** part: hoja de continuación de «cómo lo haremos» (1, 2…) */
export interface PageDesc { kind: PageKind; i?: number; part?: number }
export function planPageList(p: ContentPlan): PageDesc[] {
  const sn = p.stories?.length ?? 0;
  return [
    { kind: 'cover' },
    { kind: 'feed' },
    ...p.items.flatMap((it, i) => postPages(it).map((_, part): PageDesc => (part ? { kind: 'postx', i, part } : { kind: 'post', i }))),
    { kind: 'grid' },
    ...(sn ? [{ kind: 'sfeed' as const }, ...p.stories!.flatMap((x, i) => packPages(x).map((_, part): PageDesc => (part ? { kind: 'packx', i, part } : { kind: 'pack', i }))), { kind: 'sgrid' as const }] : []),
    ...(p.ads ? [{ kind: 'ads' as const }] : []),
    { kind: 'shoot' },
  ];
}

export function PlanPages({ plan, client, imgs, k, only, edit }: { plan: ContentPlan; client: Client; imgs: Imgs; k?: number; only?: number; edit?: DocEdit }) {
  const main = plan.look?.main ?? planMain(client);
  const coverSize = plan.look?.coverSize ?? 86;
  const up = edit?.up;
  const tx = (key: string, d: string) => plan.look?.texts?.[key] ?? d;
  const stx = (key: string) => (up ? (v: string) => up(textUp(key, v)) : undefined);
  const c: PostCtx = { tx, st: stx, up };
  /** Rótulo con número («9 posts del mes»): el número se guarda como {n} para que siga al día. */
  const counted = (key: string, d: string, num: number) => ({
    v: tx(key, d).replace(/\{n\}/g, String(num)),
    save: up ? (v: string) => up(textUp(key, v.replace(new RegExp(`(^|\\D)${num}(?=\\D|$)`), `$1{n}`))) : undefined,
  });
  const n = plan.items.length;
  const ghost = up && n < MAX_POSTS ? 1 : 0;
  const rows = Math.max(1, Math.ceil((n + ghost) / 3));
  const cell = Math.min(205, Math.floor((650 - (rows - 1) * 8) / rows));
  const order = Array.from({ length: rows * 3 }, (_, i) => n + ghost - i); // arriba a la izquierda el último
  // Tamaño de la lista: el mayor que quepa en el hueco (590×560)
  let listSize = 19;
  for (; listSize > 12; listSize -= 0.5) {
    const perLine = 590 / (listSize * 0.56);
    const lines = plan.items.reduce((s, it) => s + Math.ceil((it.description.length + it.format.length + 4) / perLine), 0);
    if (lines * listSize * 1.42 <= 560) break;
  }
  const rowH = Math.floor(680 / (n + 1));
  const name = client.name.toUpperCase();
  const stories = plan.stories ?? [];
  const sn = stories.length;
  const sghost = up && sn < MAX_PACKS ? 1 : 0;
  const srows = Math.max(1, Math.ceil((sn + sghost) / 4));
  const scell = Math.min(150, Math.floor((650 - (srows - 1) * 8) / Math.max(1, srows)));
  let sListSize = 18;
  for (; sListSize > 11; sListSize -= 0.5) {
    const perLine = 600 / (sListSize * 0.56);
    const lines = stories.reduce((t, p) => t + Math.ceil(((p.day?.length ?? 0) + p.concept.length + 24) / perLine), 0);
    if (lines * sListSize * 1.42 <= 570) break;
  }
  const addPost = () => up?.((p) => ({ ...p, items: [...p.items, newPost()] }));
  const addPack = () => up?.((p) => ({ ...p, stories: [...(p.stories ?? []), newPack()] }));
  const postPage = (i: number) => 2 + i;
  const packPage = (i: number) => 4 + n + i;
  const pill = counted('grid.pill', plan.kind === 'ads' ? '{n} anuncios de Meta Ads' : '{n} posts del mes', n);
  const ads = plan.ads;
  const adsRows: [string, string | undefined][] = ads
    ? [
        ['Anuncios', ads.count ? String(ads.count) : undefined],
        ['Objetivo', ads.objective],
        ['Presupuesto', ads.budget],
        ['Fechas', ads.from || ads.to ? `${ads.from ? fmtDM(ads.from) : '…'} → ${ads.to ? fmtDM(ads.to) : '…'}` : undefined],
        ['Público', ads.audience],
        ['Se promociona', ads.promote],
      ]
    : [];
  const spill = counted('sgrid.pill', '{n} packs del mes', sn);
  const intro = plan.shootingIntro ?? '';
  const list = plan.shootingList ?? [];
  const setList = (arr: string[]) => up?.((p) => ({ ...p, shootingList: arr.filter((x) => x.trim()) }));

  const pages = [
      /* 1 · Portada */
      <Page bg={main} k={k}>
        {imgs.logo && <img className="pd-logo" src={imgs.logo} alt="" />}
        <Title size={coverSize} color="#fff" style={{ position: 'absolute', left: 60, right: 60, top: Math.round(330 - (coverSize - 86) * 0.62), textAlign: 'center', whiteSpace: coverSize > 100 ? 'normal' : undefined }}>
          <T v={tx('cover.t1', plan.kind === 'ads' ? 'META ADS' : plan.label === 'Campaña' ? 'CAMPAÑA' : 'PLAN DE CONTENIDO')} save={stx('cover.t1')} className="pd-bold" /> <T v={tx('cover.t2', monthUpper(plan.month))} save={stx('cover.t2')} />
        </Title>
        <div className="pd-tag" style={{ top: 612 }}><T v={tx('cover.tag', `[${name}]`)} save={stx('cover.tag')} /></div>
      </Page>,
      /* 2 · Feed de redes */
      <Page bg="#fff" k={k}>
        <div className="pd-grid" style={{ left: 105, top: (H - (rows * cell + (rows - 1) * 8)) / 2, gridTemplateColumns: `repeat(3, ${cell}px)`, gridAutoRows: `${cell}px` }}>
          {order.map((num, i) =>
            num > n && ghost ? (
              <Add key={i} className="pd-sq pd-sq-add" onClick={addPost}>+</Add>
            ) : num >= 1 ? (
              <div key={i} className={`pd-sq${edit?.goTo ? ' go' : ''}`} style={{ background: itemColor(client, plan.items[num - 1], num, n) }} onClick={() => edit?.goTo?.(postPage(num - 1))}>{num}</div>
            ) : (
              <div key={i} className="pd-sq empty" />
            ),
          )}
        </div>
        <Title size={92} color="#111" style={{ position: 'absolute', left: 765, top: 70 }}>
          <T v={tx('feed.t1', 'FEED DE')} save={stx('feed.t1')} /> <T v={tx('feed.t2', 'REDES')} save={stx('feed.t2')} className="pd-bold" />
        </Title>
        <ol className="pd-list" style={{ left: 768, top: 205, width: 590, fontSize: listSize }}>
          {plan.items.map((it, i) => (
            <li key={i} style={{ color: readable(itemColor(client, it, i + 1, n)) }}>
              {i + 1}.<Pick v={it.format} opts={FORMATS} save={up ? (v) => up(itemUp(i, { format: v })) : undefined} /> <T v={it.description} save={up ? (v) => up(itemUp(i, { description: v })) : undefined} ph="La idea" />
            </li>
          ))}
        </ol>
      </Page>,
      /* Una página por publicación */
      ...plan.items.flatMap((it, i) => {
        const color = itemColor(client, it, i + 1, n);
        const parts = postPages(it);
        const save = (v: string) => up?.(itemUp(i, { how: v }));
        const fs = 21 * clampFs(it.fs);
        return [
          <PostPage key={`p${i}`} it={it} i={i} total={n} color={color} name={name} k={k} c={c} />,
          ...parts.slice(1).map(([a, b], q) => (
            <StepsPage key={`p${i}x${q}`} how={it.how} from={a} to={b} last={q === parts.length - 2} n={i + 1} total={n} color={color} name={name} k={k} c={c} save={save} fs={fs}
              kick="post.line" side={<PostSide it={it} n={i + 1} color={color} c={c} save={() => undefined} cont />} />
          )),
        ];
      }),
      /* Parrilla de contenido */
      <Page bg="#000" k={k}>
        <div className="pd-half pd-photo" style={{ left: 0, background: imgs.parrilla ? `url(${imgs.parrilla}) center/cover` : main }}>
          <div className="pd-shade" />
          <Title size={74} color="#fff" style={{ position: 'absolute', left: 0, right: 0, top: 290, textAlign: 'center' }}><T v={tx('grid.t1', 'PARRILLA DE')} save={stx('grid.t1')} /></Title>
          <Title size={150} color="#fff" style={{ position: 'absolute', left: 0, right: 0, top: 360, textAlign: 'center' }}><T v={tx('grid.t2', 'CONTENIDO')} save={stx('grid.t2')} className="pd-bold" /></Title>
          <div className="pd-pill"><T v={pill.v} save={pill.save} /></div>
        </div>
        <div className="pd-table" style={{ left: 775, top: 25, width: 585, height: 760, gridTemplateRows: `${rowH}px repeat(${n}, 1fr)` }}>
          <div className="th"><T v={tx('grid.h1', 'Formato')} save={stx('grid.h1')} /></div>
          <div className="th"><T v={tx('grid.h2', 'Concepto')} save={stx('grid.h2')} /></div>
          <div className="th"><T v={tx('grid.h3', 'Pilar contenido')} save={stx('grid.h3')} /></div>
          {plan.items.map((it, i) => (
            <div className="tr" key={i}>
              <div><Pick v={it.format} opts={FORMATS} save={up ? (v) => up(itemUp(i, { format: v })) : undefined} /></div>
              <div><T v={it.concept} save={up ? (v) => up(itemUp(i, { concept: v })) : undefined} ph="Concepto" /></div>
              <div><T v={it.pillar} save={up ? (v) => up(itemUp(i, { pillar: v })) : undefined} ph="Pilar" /></div>
            </div>
          ))}
        </div>
      </Page>,
      /* Feed de historias, sus packs y su parrilla */
      ...(sn
        ? [
            <Page bg="#fff" k={k}>
              <div className="pd-grid" style={{ left: 80, top: (H - (srows * scell + (srows - 1) * 8)) / 2, gridTemplateColumns: `repeat(4, ${scell}px)`, gridAutoRows: `${scell}px` }}>
                {stories.map((p, i) => (
                  <div key={i} className={`pd-sq pd-sq-s${edit?.goTo ? ' go' : ''}`} style={{ background: packColor(client, p, i + 1) }} onClick={() => edit?.goTo?.(packPage(i))}>
                    {i + 1}
                    <small>{p.pieces.length} {p.pieces.length === 1 ? 'historia' : 'historias'}</small>
                  </div>
                ))}
                {!!sghost && <Add className="pd-sq pd-sq-s pd-sq-add" onClick={addPack}>+</Add>}
              </div>
              <Title size={86} color="#111" style={{ position: 'absolute', left: 770, top: 70 }}>
                <T v={tx('sfeed.t1', 'FEED DE')} save={stx('sfeed.t1')} /> <T v={tx('sfeed.t2', 'HISTORIAS')} save={stx('sfeed.t2')} className="pd-bold" />
              </Title>
              <ol className="pd-list" style={{ left: 773, top: 200, width: 600, fontSize: sListSize }}>
                {stories.map((p, i) => (
                  <li key={i} style={{ color: readable(packColor(client, p, i + 1)) }}>
                    {i + 1}.{p.day ? `${p.day} · ` : ''}<T v={p.concept} save={up ? (v) => up(packUp(i, { concept: v })) : undefined} ph="Título del pack" />: {packSummary(p.pieces)}
                  </li>
                ))}
              </ol>
            </Page>,
            ...stories.flatMap((p, i) => {
              const color = packColor(client, p, i + 1);
              const parts = packPages(p);
              const save = (v: string) => up?.(packUp(i, { how: v }));
              return [
                <PackPage key={`s${i}`} p={p} i={i} total={sn} color={color} name={name} k={k} c={c} />,
                ...parts.slice(1).map(([a, b], q) => (
                  <StepsPage key={`s${i}x${q}`} how={p.how} from={a} to={b} last={q === parts.length - 2} n={i + 1} total={sn} color={color} name={name} k={k} c={c} save={save} fs={17 * clampFs(p.fs)}
                    kick="pack.line" side={<PackSide p={p} n={i + 1} color={color} c={c} cont />} />
                )),
              ];
            }),
            <Page bg="#000" k={k}>
              <div className="pd-half pd-photo" style={{ left: 0, background: imgs.parrilla ? `url(${imgs.parrilla}) center/cover` : main }}>
                <div className="pd-shade" />
                <Title size={74} color="#fff" style={{ position: 'absolute', left: 0, right: 0, top: 290, textAlign: 'center' }}><T v={tx('sgrid.t1', 'PARRILLA DE')} save={stx('sgrid.t1')} /></Title>
                <Title size={150} color="#fff" style={{ position: 'absolute', left: 0, right: 0, top: 360, textAlign: 'center' }}><T v={tx('sgrid.t2', 'HISTORIAS')} save={stx('sgrid.t2')} className="pd-bold" /></Title>
                <div className="pd-pill"><T v={spill.v} save={spill.save} /></div>
              </div>
              <div className="pd-table" style={{ left: 775, top: 25, width: 585, height: 760, gridTemplateRows: `${Math.floor(680 / (sn + 1))}px repeat(${sn}, 1fr)` }}>
                <div className="th"><T v={tx('sgrid.h1', 'Día')} save={stx('sgrid.h1')} /></div>
                <div className="th"><T v={tx('sgrid.h2', 'Pack')} save={stx('sgrid.h2')} /></div>
                <div className="th"><T v={tx('sgrid.h3', 'Historias')} save={stx('sgrid.h3')} /></div>
                {stories.map((p, i) => (
                  <div className="tr" key={i}>
                    <div>{p.day ?? i + 1}</div>
                    <div><T v={p.concept} save={up ? (v) => up(packUp(i, { concept: v })) : undefined} ph="Pack" /></div>
                    <div>{packSummary(p.pieces)}</div>
                  </div>
                ))}
              </div>
            </Page>,
          ]
        : []),
      /* Meta Ads (si el plan lleva campaña) */
      ...(ads
        ? [
            <Page bg="#fff" k={k}>
              <Title size={104} color="#111" style={{ position: 'absolute', left: 82, top: 72 }}><T v={tx('ads.t1', 'META')} save={stx('ads.t1')} /></Title>
              <Title size={104} color="#111" style={{ position: 'absolute', left: 82, top: 180 }}><T v={tx('ads.t2', 'ADS')} save={stx('ads.t2')} className="pd-bold" /></Title>
              <div className="pd-intro">
                {up ? (
                  <p><T v={ads.notes ?? ''} save={(v) => up((p) => ({ ...p, ads: { ...p.ads, notes: v.trim() || undefined } }))} multi ph="Texto para el cliente sobre la campaña (opcional)" /></p>
                ) : (
                  (ads.notes ?? '').split(/\n+/).filter(Boolean).map((p, i) => <p key={i}>{p}</p>)
                )}
              </div>
              <div className="pd-half" style={{ left: 756, width: 684, background: main }}>
                <Title size={104} color="#fff" style={{ position: 'absolute', left: 92, top: 72 }}><T v={tx('ads.list', 'CAMPAÑA:')} save={stx('ads.list')} /></Title>
                <dl className="pd-ads">
                  {adsRows.filter(([, v]) => v).map(([l, v]) => (
                    <div key={l}><dt>{l}</dt><dd>{v}</dd></div>
                  ))}
                </dl>
              </div>
            </Page>,
          ]
        : []),
      /* Necesidades de rodaje */
      <Page bg="#fff" k={k}>
        <Title size={104} color="#111" style={{ position: 'absolute', left: 82, top: 72 }}><T v={tx('shoot.t1', 'NECESIDADES')} save={stx('shoot.t1')} /></Title>
        <Title size={104} color="#111" style={{ position: 'absolute', left: 82, top: 180 }}><T v={tx('shoot.t2', 'DE RODAJE')} save={stx('shoot.t2')} className="pd-bold" /></Title>
        <div className="pd-intro">
          {up ? (
            <p><T v={intro} save={(v) => up((p) => ({ ...p, shootingIntro: v }))} multi ph="Texto para el cliente (Intro para separar párrafos)" /></p>
          ) : (
            intro.split(/\n+/).filter(Boolean).map((p, i) => <p key={i}>{p}</p>)
          )}
        </div>
        <div className="pd-pics">
          {imgs.rodaje1 && <div style={{ backgroundImage: `url(${imgs.rodaje1})` }} />}
          {imgs.rodaje2 && <div style={{ backgroundImage: `url(${imgs.rodaje2})` }} />}
        </div>
        <div className="pd-half" style={{ left: 756, width: 684, background: main }}>
          <Title size={104} color="#fff" style={{ position: 'absolute', left: 92, top: 72 }}><T v={tx('shoot.list', 'LISTA:')} save={stx('shoot.list')} /></Title>
          <ul className="pd-shoot" style={{ fontSize: Math.max(15, Math.min(20, 22 - list.length * 0.4)) }}>
            {list.map((x, i) => <li key={i}>-<T v={x} save={up ? (v) => setList(list.map((y, q) => (q === i ? v : y))) : undefined} ph="Vacío se quita" /></li>)}
            <Add className="li light" onClick={() => setList([...list, 'Nueva cosa'])}>+ Añadir a la lista</Add>
          </ul>
        </div>
      </Page>,
  ];
  const wrap = (node: ReactNode) => (edit ? <EdCtx.Provider value={edit}>{node}</EdCtx.Provider> : node);
  if (only !== undefined) return <>{wrap(pages[only])}</>;
  return <>{wrap(pages.map((p, i) => <div key={i} style={{ display: 'contents' }}>{p}</div>))}</>;
}

export const planPageCount = (p: ContentPlan) => planPageList(p).length;

/** Página del PDF que corresponde a una publicación (o a un pack de historias). */
export const planPageIndex = (p: ContentPlan, idx: number, story?: boolean) =>
  Math.max(0, planPageList(p).findIndex((d) => d.kind === (story ? 'pack' : 'post') && d.i === idx));

/** Una sola hoja del plan, a lo ancho disponible (para verla desde la tarea). */
export function PlanSheetPage({ plan, client, page }: { plan: ContentPlan; client: Client; page: number }) {
  const imgs = usePlanImgs(client);
  const ref = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(0.3);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setK(el.clientWidth / W));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="pd-preview" ref={ref}>
      <div className="pd-frame" style={{ height: Math.floor(H * k) }}>
        <PlanPages plan={plan} client={client} imgs={imgs} k={k} only={page} />
      </div>
    </div>
  );
}

/** Resuelve las imágenes de la plantilla de la marca (para vista previa). */
export function usePlanImgs(client?: Client): Imgs {
  const r = client ? planImgRefs(client) : {};
  return { logo: useMedia(r.logo), parrilla: useMedia(r.parrilla), rodaje1: useMedia(r.rodaje1), rodaje2: useMedia(r.rodaje2) };
}

/** Vista previa: escala las páginas al ancho disponible. */
export function PlanPreview({ plan, client }: { plan: ContentPlan; client: Client }) {
  const imgs = usePlanImgs(client);
  const ref = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(0.3);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setK(el.clientWidth / W));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const total = planPageCount(plan);
  const [all, setAll] = useState(false);
  const shown = all || total <= 5 ? total : 3;
  return (
    <div className="pd-preview" ref={ref}>
      {Array.from({ length: shown }, (_, i) => i).map((i) => (
        <div key={i} className="pd-frame" style={{ height: Math.floor(H * k) }}>
          <PlanPages plan={plan} client={client} imgs={imgs} k={k} only={i} />
        </div>
      ))}
      {total > 5 && (
        <button className="btn sm pd-more" onClick={() => setAll((v) => !v)}>{all ? 'Ver menos' : `Ver las ${total} páginas`}</button>
      )}
    </div>
  );
}

/* ---------- Editor: el documento entero, editable, con una barra por página ---------- */
const PAGE_NAME: Record<PageKind, string> = {
  cover: 'Portada', feed: 'Feed de redes', post: 'Publicación', postx: 'Publicación', grid: 'Parrilla de contenido',
  sfeed: 'Feed de historias', pack: 'Pack de historias', packx: 'Pack de historias', sgrid: 'Parrilla de historias', ads: 'Meta Ads', shoot: 'Necesidades de rodaje',
};

/** Muestras de color de la marca + uno a mano + automático. */
function Colors({ value, palette, onPick, auto = true }: { value: string; palette: string[]; onPick: (c?: string) => void; auto?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="pd-colors">
      <button type="button" className="btn sm" onClick={() => setOpen((v) => !v)}><i className="pd-sw" style={{ background: value }} />Color</button>
      {open && (
        <span className="pd-colors-pop" onMouseLeave={() => setOpen(false)}>
          {palette.map((c) => <button type="button" key={c} className={`pd-sw big${c.toLowerCase() === value.toLowerCase() ? ' on' : ''}`} style={{ background: c }} aria-label={c} onClick={() => { onPick(c); setOpen(false); }} />)}
          <label className="pd-sw big pick" title="Otro color"><input type="color" value={value} onChange={(e) => onPick(e.target.value)} />+</label>
          {auto && <button type="button" className="btn sm ghost" onClick={() => { onPick(undefined); setOpen(false); }}>Auto</button>}
        </span>
      )}
    </span>
  );
}

const move = <X,>(arr: X[], i: number, d: -1 | 1) => {
  const j = i + d;
  if (j < 0 || j >= arr.length) return arr;
  const out = [...arr];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
};

/** El documento en modo edición: se toca cualquier texto para cambiarlo; cada página tiene su barra. */
export function PlanDocEditor({ plan, client, up, onUndo, canUndo, onDone }: { plan: ContentPlan; client: Client; up: DocEdit['up']; onUndo?: () => void; canUndo?: boolean; onDone?: () => void }) {
  const imgs = usePlanImgs(client);
  const frames = useRef<(HTMLDivElement | null)[]>([]);
  const list = planPageList(plan);
  const goTo = (i: number) => frames.current[i]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const planRef = useRef(plan);
  planRef.current = plan;
  /** Tras un cambio, ir a la hoja de esa publicación (o pack) ya con el plan nuevo. */
  const goPiece = (idx: number, story?: boolean) => setTimeout(() => goTo(planPageIndex(planRef.current, idx, story)), 80);
  const edit: DocEdit = { up, goTo };
  const pal = planPalette(client);
  const n = plan.items.length;
  const sn = plan.stories?.length ?? 0;
  // Al cambiar un color: ¿cambiar también todo lo que tenía ese mismo color?
  const [ask, setAsk] = useState<{ page: number; from: string; to: string; n: number } | null>(null);
  const same = (a?: string, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
  const effItems = (p: ContentPlan) => p.items.map((it, q) => itemColor(client, it, q + 1, p.items.length));
  const effPacks = (p: ContentPlan) => (p.stories ?? []).map((x, q) => packColor(client, x, q + 1));
  const recolor = (page: number, kind: 'post' | 'pack', i: number, to?: string) => {
    const from = kind === 'post' ? effItems(plan)[i] : effPacks(plan)[i];
    if (kind === 'post') items((a) => setAt(a, i, { color: to }));
    else packs((a) => setAt(a, i, { color: to }));
    if (!to || same(from, to)) return setAsk(null);
    const others = effItems(plan).filter((c, q) => same(c, from) && !(kind === 'post' && q === i)).length + effPacks(plan).filter((c, q) => same(c, from) && !(kind === 'pack' && q === i)).length;
    setAsk(others ? { page, from, to, n: others } : null);
  };
  const recolorAll = () => {
    if (!ask) return;
    const { from, to } = ask;
    up((p) => {
      const ei = effItems(p);
      const ep = effPacks(p);
      return {
        ...p,
        items: p.items.map((it, q) => (same(ei[q], from) ? { ...it, color: to } : it)),
        stories: p.stories?.map((x, q) => (same(ep[q], from) ? { ...x, color: to } : x)),
      };
    });
    setAsk(null);
  };
  const askBox = (page: number) =>
    ask && ask.page === page ? (
      <span className="pd-recolor">
        <i className="pd-sw" style={{ background: ask.from }} />→<i className="pd-sw" style={{ background: ask.to }} />
        ¿Cambiar también {ask.n === 1 ? 'la otra pieza' : `las otras ${ask.n} piezas`} de ese color?
        <button type="button" className="btn sm primary" onClick={recolorAll}>Cambiar todos</button>
        <button type="button" className="btn sm ghost" onClick={() => setAsk(null)}>Solo este</button>
      </span>
    ) : null;
  const items = (fn: (a: PlanItem[]) => PlanItem[]) => up((p) => ({ ...p, items: fn(p.items) }));
  const packs = (fn: (a: StoryPack[]) => StoryPack[]) => up((p) => ({ ...p, stories: fn(p.stories ?? []) }));
  const insertPost = (at: number) => {
    items((a) => [...a.slice(0, at), newPost(), ...a.slice(at)]);
    goPiece(at);
  };
  const insertPack = (at: number) => {
    packs((a) => [...a.slice(0, at), newPack(), ...a.slice(at)]);
    goPiece(at, true);
  };

  const bar = (d: PageDesc, page: number) => {
    const i = d.i ?? 0;
    const cont = d.kind === 'postx' || d.kind === 'packx';
    const label = `${page + 1} · ${PAGE_NAME[d.kind]}${d.kind === 'post' || d.kind === 'pack' || cont ? ` ${i + 1}` : ''}${cont ? ' · cómo lo haremos (sigue)' : ''}`;
    /** Letra más pequeña / más grande y cuántos pasos van en la hoja principal. */
    const sizeCtl = (story: boolean) => {
      const x = story ? plan.stories![i] : plan.items[i];
      const sc = clampFs(x.fs);
      const parts = story ? packPages(x as StoryPack) : postPages(x as PlanItem);
      const total = steps(x.how).length;
      const set = (pt: Partial<PlanItem & StoryPack>) => (story ? packs((a) => setAt(a, i, pt)) : items((a) => setAt(a, i, pt)));
      const first = parts[0][1];
      return (
        <>
          <span className="pd-size" title="Tamaño del texto de esta hoja">
            Letra
            <button type="button" className="icon-btn ghost sm" aria-label="Letra más pequeña" disabled={sc <= 0.7} onClick={() => set({ fs: Math.round((sc - 0.1) * 10) / 10 })}>−</button>
            <b>{Math.round(sc * 100)}%</b>
            <button type="button" className="icon-btn ghost sm" aria-label="Letra más grande" disabled={sc >= 1.4} onClick={() => set({ fs: Math.round((sc + 0.1) * 10) / 10 })}>+</button>
          </span>
          {(parts.length > 1 || x.howFirst !== undefined) && (
            <span className="pd-size" title="Pasos que van en esta hoja; el resto pasa a la siguiente">
              Pasos aquí
              <button type="button" className="icon-btn ghost sm" aria-label="Pasar un paso a la hoja siguiente" disabled={first <= 0} onClick={() => set({ howFirst: first - 1 })}>−</button>
              <b>{first}</b>
              <button type="button" className="icon-btn ghost sm" aria-label="Traer un paso a esta hoja" disabled={first >= total} onClick={() => set({ howFirst: first + 1 })}>+</button>
              {x.howFirst !== undefined && <button type="button" className="btn sm ghost" onClick={() => set({ howFirst: undefined })}>Auto</button>}
            </span>
          )}
        </>
      );
    };
    let acts: ReactNode = null;
    if (d.kind === 'cover') {
      const cs = plan.look?.coverSize ?? 86;
      const setCs = (v: number) => up((p) => ({ ...p, look: { ...p.look, coverSize: Math.max(40, Math.min(160, v)) } }));
      acts = (
        <>
          <span className="pd-size">
            Título
            <button type="button" className="icon-btn ghost sm" aria-label="Más pequeño" onClick={() => setCs(cs - 6)}>−</button>
            <b>{cs}</b>
            <button type="button" className="icon-btn ghost sm" aria-label="Más grande" onClick={() => setCs(cs + 6)}>+</button>
          </span>
          <Colors value={plan.look?.main ?? planMain(client)} palette={pal} onPick={(c) => up((p) => ({ ...p, look: { ...p.look, main: c } }))} />
        </>
      );
    } else if (d.kind === 'feed') {
      acts = <button type="button" className="btn sm" disabled={n >= MAX_POSTS} onClick={() => insertPost(n)}><Plus />Publicación</button>;
    } else if (d.kind === 'post') {
      const it = plan.items[i];
      acts = (
        <>
          {askBox(page)}
          {sizeCtl(false)}
          <Colors value={itemColor(client, it, i + 1, n)} palette={pal} onPick={(c) => recolor(page, 'post', i, c)} />
          <button type="button" className="icon-btn ghost sm" aria-label="Antes" disabled={!i} onClick={() => { items((a) => move(a, i, -1)); goPiece(i - 1); }}><ArrowUp /></button>
          <button type="button" className="icon-btn ghost sm" aria-label="Después" disabled={i >= n - 1} onClick={() => { items((a) => move(a, i, 1)); goPiece(i + 1); }}><ArrowDown /></button>
          <button type="button" className="icon-btn ghost sm" aria-label="Duplicar" title="Duplicar" disabled={n >= MAX_POSTS} onClick={() => items((a) => [...a.slice(0, i + 1), { ...a[i], slot: undefined }, ...a.slice(i + 1)])}><Copy /></button>
          <button type="button" className="btn sm ghost" onClick={() => items((a) => setAt(a, i, { how: [a[i].how ?? '', 'Nuevo paso'].filter((x) => x.trim()).join('\n') }))}><Plus />Paso</button>
          <button type="button" className="icon-btn ghost sm danger" aria-label="Borrar esta publicación" title="Borrar" onClick={() => items((a) => a.filter((_, q) => q !== i))}><Trash2 /></button>
        </>
      );
    } else if (cont) {
      const story = d.kind === 'packx';
      acts = (
        <>
          {sizeCtl(story)}
          <button type="button" className="btn sm ghost" onClick={() => {
            const add = (h?: string) => [h ?? '', 'Nuevo paso'].filter((x) => x.trim()).join('\n');
            if (story) packs((a) => setAt(a, i, { how: add(a[i].how) }));
            else items((a) => setAt(a, i, { how: add(a[i].how) }));
          }}><Plus />Paso</button>
          <button type="button" className="btn sm ghost" onClick={() => goPiece(i, story)}><ArrowUp />Ir a la hoja principal</button>
        </>
      );
    } else if (d.kind === 'grid') {
      acts = sn ? null : <button type="button" className="btn sm" onClick={() => packs(() => Array.from({ length: 3 }, newPack))}><Plus />Añadir feed de historias</button>;
    } else if (d.kind === 'sfeed') {
      acts = (
        <>
          <button type="button" className="btn sm" disabled={sn >= MAX_PACKS} onClick={() => insertPack(sn)}><Plus />Pack</button>
          <button type="button" className="btn sm ghost danger" onClick={() => { if (confirm('¿Quitar todo el feed de historias del documento?')) up((p) => ({ ...p, stories: undefined })); }}><Trash2 />Quitar el feed de historias</button>
        </>
      );
    } else if (d.kind === 'pack') {
      const pk = plan.stories![i];
      acts = (
        <>
          {askBox(page)}
          {sizeCtl(true)}
          <Colors value={packColor(client, pk, i + 1)} palette={pal} onPick={(c) => recolor(page, 'pack', i, c)} />
          <button type="button" className="icon-btn ghost sm" aria-label="Antes" disabled={!i} onClick={() => { packs((a) => move(a, i, -1)); goPiece(i - 1, true); }}><ArrowUp /></button>
          <button type="button" className="icon-btn ghost sm" aria-label="Después" disabled={i >= sn - 1} onClick={() => { packs((a) => move(a, i, 1)); goPiece(i + 1, true); }}><ArrowDown /></button>
          <button type="button" className="icon-btn ghost sm" aria-label="Duplicar" title="Duplicar" disabled={sn >= MAX_PACKS} onClick={() => packs((a) => [...a.slice(0, i + 1), { ...a[i], slot: undefined }, ...a.slice(i + 1)])}><Copy /></button>
          <button type="button" className="btn sm ghost" onClick={() => packs((a) => setAt(a, i, { how: [a[i].how ?? '', 'Nuevo paso'].filter((x) => x.trim()).join('\n') }))}><Plus />Paso</button>
          <button type="button" className="icon-btn ghost sm danger" aria-label="Borrar este pack" title="Borrar" onClick={() => packs((a) => a.filter((_, q) => q !== i))}><Trash2 /></button>
        </>
      );
    }
    return (
      <div className="pd-ebar">
        <b>{label}</b>
        <span className="grow" />
        {acts}
      </div>
    );
  };
  /** Entre páginas: añadir una publicación o un pack justo ahí. */
  const between = (d: PageDesc) => {
    const lastOf = (d.kind === 'post' || d.kind === 'postx') ? postPages(plan.items[d.i ?? 0]).length - 1 : (d.kind === 'pack' || d.kind === 'packx') ? packPages(plan.stories![d.i ?? 0]).length - 1 : 0;
    if ((d.part ?? 0) !== lastOf) return null;
    if ((d.kind === 'post' || d.kind === 'postx') && n < MAX_POSTS) return <button type="button" className="pd-insert" onClick={() => insertPost((d.i ?? 0) + 1)}><Plus />Añadir publicación aquí</button>;
    if (d.kind === 'feed' && n < MAX_POSTS) return <button type="button" className="pd-insert" onClick={() => insertPost(0)}><Plus />Añadir publicación aquí</button>;
    if ((d.kind === 'pack' || d.kind === 'packx') && sn < MAX_PACKS) return <button type="button" className="pd-insert" onClick={() => insertPack((d.i ?? 0) + 1)}><Plus />Añadir pack aquí</button>;
    if (d.kind === 'sfeed' && sn < MAX_PACKS) return <button type="button" className="pd-insert" onClick={() => insertPack(0)}><Plus />Añadir pack aquí</button>;
    return null;
  };

  return (
    <div className="pd-editor">
      <ZoomStage
        baseW={W}
        tools={
          <>
            <PenLine />
            <span className="grow">Toca cualquier texto para cambiarlo. Con dos dedos, acercas o alejas.</span>
            {onUndo && <button type="button" className="btn sm" disabled={!canUndo} onClick={onUndo}><Undo2 />Deshacer</button>}
            {onDone && <button type="button" className="btn sm primary" onClick={onDone}><Check />Listo</button>}
          </>
        }
      >
        {(k) => (
          <div className="pd-preview pd-epages">
            {list.map((d, i) => (
              <div key={`${d.kind}${d.i ?? ''}-${i}`} className="pd-epage" style={{ width: W * k }}>
                {bar(d, i)}
                <div className="pd-frame editing" style={{ height: Math.floor(H * k), width: Math.floor(W * k) }} ref={(el) => { frames.current[i] = el; }}>
                  <PlanPages plan={plan} client={client} imgs={imgs} k={k} only={i} edit={edit} />
                </div>
                {between(d)}
              </div>
            ))}
          </div>
        )}
      </ZoomStage>
    </div>
  );
}

async function toDataUrl(url?: string): Promise<string | undefined> {
  if (!url) return undefined;
  try {
    const blob = await (await fetch(url)).blob();
    return await new Promise((res) => {
      const r = new FileReader();
      r.onload = () => res(r.result as string);
      r.onerror = () => res(undefined);
      r.readAsDataURL(blob);
    });
  } catch {
    return undefined;
  }
}

/** Nombre de archivo sin caracteres que algunos móviles no aceptan. */
const safeName = (f: string) => f.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();

function downloadBlob(blob: Blob, file: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = file;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

type ShareResult = 'ok' | 'abort' | 'denied';
async function tryShare(f: File): Promise<ShareResult> {
  try {
    await navigator.share({ files: [f], title: f.name });
    return 'ok';
  } catch (e) {
    return (e as Error)?.name === 'AbortError' ? 'abort' : 'denied';
  }
}

/** El PDF ya está hecho pero el móvil pide un toque para compartir: aviso con botones (el toque abre WhatsApp, Archivos…). */
function askShare(blob: Blob, f: File, canFile: boolean) {
  document.querySelector('.pdf-ready')?.remove();
  const box = document.createElement('div');
  box.className = 'pdf-ready';
  box.setAttribute('role', 'dialog');
  const url = URL.createObjectURL(blob);
  const close = () => { box.remove(); setTimeout(() => URL.revokeObjectURL(url), 60_000); };
  const btn = (label: string, cls: string, on: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `btn ${cls}`;
    b.textContent = label;
    b.onclick = on;
    return b;
  };
  const t = document.createElement('div');
  t.className = 'pdf-ready-t';
  t.innerHTML = '<b>El PDF está listo</b><small></small>';
  t.querySelector('small')!.textContent = f.name;
  const row = document.createElement('div');
  row.className = 'pdf-ready-b';
  if (canFile) row.appendChild(btn('Compartir', 'primary', () => { void tryShare(f).then((r) => { if (r !== 'denied') close(); }); }));
  row.appendChild(btn('Abrir', canFile ? '' : 'primary', () => { window.open(url, '_blank'); }));
  row.appendChild(btn('Guardar', 'ghost', () => { downloadBlob(blob, f.name); close(); }));
  const x = btn('×', 'ghost pdf-ready-x', close);
  x.setAttribute('aria-label', 'Cerrar');
  box.append(t, row, x);
  document.body.appendChild(box);
}

/** En el móvil, compartir (WhatsApp, Archivos…); en el ordenador, descargar. */
export async function saveOrShare(blob: Blob, file: string) {
  file = safeName(file);
  const f = new File([blob], file, { type: 'application/pdf' });
  const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean; userActivation?: { isActive: boolean } };
  const mobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  if (!mobile) return downloadBlob(blob, file);
  let canFile = false;
  try { canFile = !!nav.share && !!nav.canShare?.({ files: [f] }); } catch { canFile = false; }
  // Hacer el PDF tarda: si el toque del botón ya «caducó», el móvil no deja compartir sin otro toque.
  if (canFile && (!nav.userActivation || nav.userActivation.isActive)) {
    const r = await tryShare(f);
    if (r !== 'denied') return;
  }
  askShare(blob, f, canFile);
}

/** Pasa a imágenes las hojas ya pintadas en `host` y hace el PDF. Espera a letras e imágenes (la 1.ª vez salían sin logo). */
export async function pagesToPdf(host: HTMLElement, sel: string, w: number, h: number, o: { ratio: number; quality: number; orientation: 'landscape' | 'portrait' }) {
  const [{ toJpeg, getFontEmbedCSS }, { jsPDF }] = await Promise.all([import('html-to-image'), import('jspdf')]);
  await document.fonts.ready;
  // Imágenes: las <img> y los fondos, ya cargados y decodificados
  const srcs = new Set<string>();
  host.querySelectorAll<HTMLImageElement>('img').forEach((im) => im.src && srcs.add(im.src));
  host.querySelectorAll<HTMLElement>('*').forEach((el) => {
    const m = /url\(["']?(.*?)["']?\)/.exec(el.style.backgroundImage || el.style.background || '');
    if (m?.[1]) srcs.add(m[1]);
  });
  await Promise.all([...srcs].map((src) => { const im = new Image(); im.src = src; return im.decode().catch(() => undefined); }));
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const pages = Array.from(host.querySelectorAll<HTMLElement>(sel));
  if (!pages.length) throw new Error('no hay páginas');
  const fontEmbedCSS = await getFontEmbedCSS(pages[0]).catch(() => undefined);
  const opts = { width: w, height: h, pixelRatio: o.ratio, quality: o.quality, cacheBust: true, fontEmbedCSS };
  await toJpeg(pages[0], { ...opts, pixelRatio: 0.2 }).catch(() => undefined); // calentar: la primera captura a veces sale sin letra
  // En puntos (no px): así la imagen cubre la hoja entera y no queda una raya blanca abajo
  const pw = w * 0.75;
  const ph = h * 0.75;
  const pdf = new jsPDF({ orientation: o.orientation, unit: 'pt', format: [pw, ph] });
  for (let i = 0; i < pages.length; i++) {
    const img = await toJpeg(pages[i], opts);
    if (i) pdf.addPage([pw, ph], o.orientation);
    pdf.addImage(img, 'JPEG', 0, 0, pw, ph + 0.6);
  }
  return pdf.output('blob');
}

/** Genera el PDF y lo descarga. */
export async function exportPlanPdf(plan: ContentPlan, client: Client): Promise<void> {
  const [logo, parrilla, rodaje1, rodaje2] = await Promise.all(
    (['logo', 'parrilla', 'rodaje1', 'rodaje2'] as const).map(async (k) => toDataUrl(await resolveMedia(planImgRefs(client)[k]))),
  );
  const host = document.createElement('div');
  host.className = 'pd-export';
  document.body.appendChild(host);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(host);
  root.render(<PlanPages plan={plan} client={client} imgs={{ logo, parrilla, rodaje1, rodaje2 }} />);
  await new Promise((r) => setTimeout(r, 300));
  try {
    const blob = await pagesToPdf(host, '.pd-page', W, H, { ratio: 1.6, quality: 0.92, orientation: 'landscape' });
    await saveOrShare(blob, `PLAN DE CONTENIDO ${client.name.toUpperCase()} ${monthUpper(plan.month)}.pdf`);
  } finally {
    root.unmount();
    host.remove();
  }
}
