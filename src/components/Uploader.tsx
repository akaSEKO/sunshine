// «Subir publicaciones»: se sueltan todas las fotos y vídeos del móvil (sin nombre), se escribe
// un mensaje («las 3 del chuletón van para BIG…») y Banano las reparte entre las próximas
// publicaciones de cada marca. Se ven en miniatura, se arrastran para corregir y se programan
// en Metricool (posts y reels a la mejor hora; las historias a su hora de siempre).
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { CalendarCheck, Check, Film, ImagePlus, Loader2, Play, Sparkles, Trash2, TriangleAlert, Upload, X } from 'lucide-react';
import type { PostCard, Task } from '../domain/types';
import { useStore } from '../store/store';
import { Modal, toast } from './ui';
import { DictTextarea } from './Mic';
import { uploadMedia } from '../lib/media';
import { apiFetch } from '../lib/notify';
import { cloudEnabled } from '../lib/supabase';
import { marksOf, toggleMark } from '../lib/marks';
import { assignUploads, type UploadTarget } from '../lib/assistant';
import { MAX_MB, when, type PubType } from './Publisher';
import { addDays, fmtShort } from '../domain/dates';

let opener: (() => void) | null = null;
export const openUploader = () => opener?.();

export function UploaderHost() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    opener = () => setOn(true);
    return () => {
      opener = null;
    };
  }, []);
  return on ? <Uploader onClose={() => setOn(false)} /> : null;
}

/* ---------- Miniaturas (rápidas y ligeras aunque el original sea 4K) ---------- */
const THUMB = 360;

function drawThumb(src: CanvasImageSource, w: number, h: number): string {
  const k = Math.min(1, THUMB / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.72);
}

async function imageThumb(file: File): Promise<string | undefined> {
  const url = URL.createObjectURL(file);
  try {
    const im = new Image();
    im.decoding = 'async';
    im.src = url;
    await im.decode();
    return drawThumb(im, im.naturalWidth, im.naturalHeight);
  } catch {
    return undefined;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function videoThumb(file: File): Promise<{ thumb?: string; secs?: number }> {
  return new Promise((res) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    let done = false;
    const end = (thumb?: string) => {
      if (done) return;
      done = true;
      const secs = Number.isFinite(v.duration) ? v.duration : undefined;
      v.removeAttribute('src');
      v.load();
      URL.revokeObjectURL(url);
      res({ thumb, secs });
    };
    const timer = setTimeout(() => end(), 8000);
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.onloadeddata = () => {
      v.currentTime = Math.min(1, (v.duration || 2) * 0.15);
    };
    v.onseeked = () => {
      clearTimeout(timer);
      try {
        end(v.videoWidth ? drawThumb(v, v.videoWidth, v.videoHeight) : undefined);
      } catch {
        end();
      }
    };
    v.onerror = () => {
      clearTimeout(timer);
      end();
    };
    v.src = url;
    v.load();
  });
}

/* ---------- Datos ---------- */
type St = 'cola' | 'subiendo' | 'ok' | 'error' | 'grande';
interface Item { id: string; file: File; video: boolean; thumb?: string; secs?: number; tried?: boolean; ref?: string; st: St }
interface Target { id: string; task: Task; card?: PostCard; clientId: string; client: string; story: boolean; date: string; title: string; idea?: string; time?: string }
type Board = Record<string, string[]>; // id de publicación (o NONE) → archivos en orden
const NONE = '__sin';
type Phase = 'soltar' | 'repartiendo' | 'tablero' | 'programando' | 'hecho';
interface Result { ok: boolean; msg: string }

const fmtSecs = (s?: number) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '');

function useTargets(): Target[] {
  const { state, today } = useStore();
  return useMemo(() => {
    const limit = addDays(today, 45);
    const open = Object.values(state.tasks)
      .filter((t) => t.action === 'subir' && (t.kind === 'post' || t.kind === 'story') && t.clientId && t.status === 'pendiente' && t.prep !== 'programada' && t.date >= today && t.date <= limit)
      .sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')));
    const per: Record<string, { p: number; s: number }> = {};
    const out: Target[] = [];
    for (const t of open) {
      const n = (per[t.clientId!] ??= { p: 0, s: 0 });
      const story = t.kind === 'story';
      if (story ? n.s >= 6 : n.p >= 6) continue;
      if (story) n.s++;
      else n.p++;
      const client = state.clients.find((c) => c.id === t.clientId);
      if (!client || client.archived) continue;
      const card = state.posts[t.id];
      out.push({ id: t.id, task: t, card, clientId: client.id, client: client.name, story, date: t.date, title: card?.title || t.title, idea: card?.idea || card?.script });
    }
    return out;
  }, [state.tasks, state.posts, state.clients, today]);
}

function pubType(t: Target, files: Item[]): PubType {
  if (t.story) return 'STORY';
  if (t.card?.pubType && t.card.pubType !== 'STORY') return t.card.pubType;
  if (t.card?.format === 'Reel') return 'REEL';
  if (files.length === 1 && files[0].video) return 'REEL';
  return 'POST';
}

/* ---------- Arrastrar (ratón y dedo) ---------- */
interface Drag { id: string; x: number; y: number; over?: string; before?: string }

function Uploader({ onClose }: { onClose: () => void }) {
  const { state, api, today } = useStore();
  const targets = useTargets();
  const [items, setItems] = useState<Item[]>([]);
  const [board, setBoard] = useState<Board>({ [NONE]: [] });
  const [msg, setMsg] = useState('');
  const [phase, setPhase] = useState<Phase>('soltar');
  const [notes, setNotes] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [view, setView] = useState<Item | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [times, setTimes] = useState<Record<string, string>>({});
  const [results, setResults] = useState<Record<string, Result>>({});
  const [conn, setConn] = useState<{ api: boolean; mcp: boolean } | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const byId = useMemo(() => Object.fromEntries(items.map((i) => [i.id, i])), [items]);
  const patch = (id: string, p: Partial<Item>) => setItems((l) => l.map((x) => (x.id === id ? { ...x, ...p } : x)));

  useEffect(() => {
    if (!cloudEnabled) return setConn({ api: false, mcp: false });
    apiFetch('/api/metricool/status', undefined, 'GET')
      .then(async (r) => setConn(r?.ok ? await r.json() : { api: false, mcp: false }))
      .catch(() => setConn({ api: false, mcp: false }));
  }, []);
  const live = !!(conn?.api || conn?.mcp);

  // Los originales se suben en cuanto se sueltan (dos a la vez), mientras se reparten.
  const queue = useRef<string[]>([]);
  const running = useRef(0);
  const pump = useCallback(() => {
    while (running.current < 2 && queue.current.length) {
      const id = queue.current.shift()!;
      const it = itemsRef.current.find((x) => x.id === id);
      if (!it) continue;
      running.current++;
      patch(id, { st: 'subiendo' });
      uploadMedia(it.file, 2160, true)
        .then((ref) => patch(id, { ref, st: 'ok' }))
        .catch(() => patch(id, { st: 'error' }))
        .finally(() => {
          running.current--;
          pump();
        });
    }
  }, []);

  const add = async (list: FileList | File[] | null) => {
    const files = [...(list ?? [])].filter((f) => f.type.startsWith('image/') || f.type.startsWith('video/') || /\.(heic|mov|mp4|m4v)$/i.test(f.name));
    if (!files.length) return;
    const fresh: Item[] = files.map((f) => ({
      id: crypto.randomUUID(),
      file: f,
      video: f.type.startsWith('video/') || /\.(mov|mp4|m4v)$/i.test(f.name),
      st: f.size > MAX_MB * 1024 * 1024 ? 'grande' : 'cola',
    }));
    setItems((l) => [...l, ...fresh]);
    setBoard((b) => ({ ...b, [NONE]: [...(b[NONE] ?? []), ...fresh.map((x) => x.id)] }));
    await new Promise((r) => setTimeout(r));
    for (const it of fresh) if (it.st === 'cola') queue.current.push(it.id);
    pump();
    // Miniaturas de una en una (para no llenar la memoria del móvil con vídeos 4K)
    for (const it of fresh) {
      if (it.video) {
        const v = await videoThumb(it.file);
        patch(it.id, { ...v, tried: true });
      } else patch(it.id, { thumb: await imageThumb(it.file), tried: true });
    }
  };

  /* ---------- Banano reparte ---------- */
  const distribute = async () => {
    if (!items.length) return toast('Suelta primero las fotos y vídeos');
    setPhase('repartiendo');
    setNotes('');
    // Espera a las miniaturas (máx. 15 s)
    for (let k = 0; k < 40 && itemsRef.current.some((i) => !i.tried); k++) await new Promise((r) => setTimeout(r, 500));
    const list = itemsRef.current;
    const nums = new Map(list.map((it, k) => [k + 1, it.id]));
    const tg: UploadTarget[] = targets.map((t) => ({ id: t.id, client: t.client, date: t.date, time: t.task.time, type: t.story ? 'historia' : t.card?.format === 'Reel' ? 'reel' : t.card?.format === 'Carrusel' ? 'carrusel' : 'post', title: t.title, idea: t.idea }));
    try {
      const files = list.map((it, k) => ({ n: k + 1, video: it.video, secs: it.secs, thumb: it.thumb?.split(',')[1] ?? '' })).filter((f) => f.thumb).slice(0, 60);
      const plan = await assignUploads(state, today, msg, files, tg);
      const next: Board = { [NONE]: [] };
      const used = new Set<string>();
      [...plan.assignments]
        .sort((a, b) => a.order - b.order)
        .forEach((a) => {
          const id = nums.get(a.file);
          if (!id || used.has(id)) return;
          const t = targets.find((x) => x.id === a.target);
          if (t?.story && next[a.target]?.length) return; // una historia = un archivo
          used.add(id);
          (next[a.target] ??= []).push(id);
        });
      next[NONE] = list.map((i) => i.id).filter((id) => !used.has(id));
      setBoard(next);
      setNotes(plan.notes ?? '');
      setPhase('tablero');
    } catch (e) {
      toast((e as Error).message || 'Banano no ha podido repartirlos');
      setBoard((b) => ({ ...b, [NONE]: list.map((i) => i.id).filter((id) => !Object.entries(b).some(([k, v]) => k !== NONE && v.includes(id))) }));
      setPhase('tablero');
    }
  };

  /* ---------- Mover ---------- */
  const move = (id: string, to: string, before?: string) => {
    setBoard((b) => {
      const t = targets.find((x) => x.id === to);
      const next: Board = {};
      for (const [k, v] of Object.entries(b)) next[k] = v.filter((x) => x !== id);
      const dest = [...(next[to] ?? [])];
      if (t?.story && dest.length) {
        // En una historia cabe un archivo: el que había vuelve a «sin colocar»
        next[NONE] = [...(next[NONE] ?? []), ...dest];
        dest.length = 0;
      }
      const at = before ? dest.indexOf(before) : -1;
      if (at >= 0) dest.splice(at, 0, id);
      else dest.push(id);
      next[to] = dest;
      return next;
    });
    setResults((r) => {
      const rest = { ...r };
      delete rest[to];
      return rest;
    });
  };
  const remove = (id: string) => {
    setBoard((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.filter((x) => x !== id)])));
    setItems((l) => l.filter((x) => x.id !== id));
    queue.current = queue.current.filter((x) => x !== id);
    setSel(null);
  };

  // Arrastre propio: con el ratón al moverse; con el dedo tras mantener pulsado un momento.
  const press = useRef<{ id: string; x: number; y: number; t: number; touch: boolean; timer?: number; started: boolean } | null>(null);
  const sheetEl = () => document.querySelector('.up-sheet') as HTMLElement | null;
  const hit = (x: number, y: number) => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    const drop = el?.closest('[data-drop]') as HTMLElement | null;
    const th = el?.closest('[data-item]') as HTMLElement | null;
    return { over: drop?.dataset.drop, before: th && drop?.contains(th) ? th.dataset.item : undefined };
  };
  const noScroll = (e: TouchEvent) => e.cancelable && e.preventDefault();
  const startDrag = (x: number, y: number) => {
    const p = press.current;
    if (!p) return;
    p.started = true;
    document.addEventListener('touchmove', noScroll, { passive: false });
    navigator.vibrate?.(12);
    setSel(null);
    setDrag({ id: p.id, x, y, ...hit(x, y) });
  };
  const onDown = (e: RPointerEvent, id: string) => {
    if (e.button > 0) return;
    const touch = e.pointerType !== 'mouse';
    press.current = { id, x: e.clientX, y: e.clientY, t: Date.now(), touch, started: false };
    if (touch) press.current.timer = window.setTimeout(() => startDrag(press.current!.x, press.current!.y), 260);
  };
  useEffect(() => {
    let raf = 0;
    let last = { x: 0, y: 0 };
    const tick = () => {
      const sh = sheetEl();
      if (sh && press.current?.started) {
        const r = sh.getBoundingClientRect();
        if (last.y < r.top + 70) sh.scrollTop -= 14;
        else if (last.y > r.bottom - 90) sh.scrollTop += 14;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const mv = (e: PointerEvent) => {
      const p = press.current;
      if (!p) return;
      last = { x: e.clientX, y: e.clientY };
      if (!p.started) {
        const far = Math.hypot(e.clientX - p.x, e.clientY - p.y) > 7;
        if (p.touch) {
          if (far) {
            clearTimeout(p.timer);
            press.current = null; // es un desplazamiento, no un arrastre
          }
          return;
        }
        if (far) startDrag(e.clientX, e.clientY);
        return;
      }
      setDrag((d) => (d ? { ...d, x: e.clientX, y: e.clientY, ...hit(e.clientX, e.clientY) } : d));
    };
    const up = (e: PointerEvent) => {
      const p = press.current;
      press.current = null;
      document.removeEventListener('touchmove', noScroll);
      if (!p) return;
      clearTimeout(p.timer);
      if (!p.started) {
        // Toque: seleccionar (luego se toca la publicación donde va)
        setSel((s) => (s === p.id ? null : p.id));
        return;
      }
      const h = hit(e.clientX, e.clientY);
      setDrag(null);
      if (h.over && h.before !== p.id) move(p.id, h.over, h.before);
    };
    const cancel = () => {
      if (press.current) clearTimeout(press.current.timer);
      press.current = null;
      document.removeEventListener('touchmove', noScroll);
      setDrag(null);
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      document.removeEventListener('touchmove', noScroll);
    };
  }, [targets]); // eslint-disable-line react-hooks/exhaustive-deps

  const tapTarget = (to: string) => {
    if (!sel) return;
    move(sel, to);
    setSel(null);
  };

  /* ---------- Horas: posts y reels a la mejor hora; historias a la suya ---------- */
  const used = targets.filter((t) => board[t.id]?.length);
  const usedKey = used.map((t) => t.id).join(',');
  useEffect(() => {
    for (const t of used) {
      if (times[t.id]) continue;
      const base = when(t.task, t.story ? 'STORY' : 'POST', today, t.card).time;
      setTimes((x) => ({ ...x, [t.id]: x[t.id] ?? base }));
      if (t.story || !live || t.card?.scheduledAt || t.task.time) continue;
      const blogId = state.clients.find((c) => c.id === t.clientId)?.metricoolBlogId;
      if (!blogId) continue;
      apiFetch('/api/metricool/besttime', { blogId, date: t.date })
        .then(async (r) => {
          const j = await r?.json().catch(() => null);
          if (j?.hour != null) setTimes((x) => ({ ...x, [t.id]: `${String(j.hour).padStart(2, '0')}:00`, [`best:${t.id}`]: '1' }));
        })
        .catch(() => undefined);
    }
  }, [usedKey, live]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- Programar ---------- */
  const problemsOf = (t: Target): string[] => {
    const files = (board[t.id] ?? []).map((id) => byId[id]).filter(Boolean);
    const client = state.clients.find((c) => c.id === t.clientId);
    const type = pubType(t, files);
    return [
      files.some((f) => f.st === 'grande') && `Un archivo pasa de ${MAX_MB} MB`,
      files.some((f) => f.st === 'error') && 'Un archivo no se ha subido',
      type === 'REEL' && (files.length !== 1 || !files[0].video) && 'Un reel lleva un solo vídeo',
      files.length > 10 && 'Máximo 10 en un carrusel',
      live && t.story && !client?.metricoolBlogId && 'Esta marca no está en Metricool: la historia se sube a mano',
    ].filter(Boolean) as string[];
  };
  const mcOf = (t: Target) => state.clients.find((c) => c.id === t.clientId)?.metricoolBlogId;
  const ready = used.filter((t) => !problemsOf(t).length && results[t.id]?.ok !== true);
  const pending = items.some((i) => i.st === 'cola' || i.st === 'subiendo');

  const go = async () => {
    setPhase('programando');
    for (let k = 0; k < 600 && itemsRef.current.some((i) => i.st === 'cola' || i.st === 'subiendo'); k++) await new Promise((r) => setTimeout(r, 500));
    const cur = Object.fromEntries(itemsRef.current.map((i) => [i.id, i]));
    for (const t of ready) {
      const files = (board[t.id] ?? []).map((id) => cur[id]).filter(Boolean);
      const media = files.map((f) => f.ref).filter(Boolean) as string[];
      if (media.length !== files.length) {
        setResults((r) => ({ ...r, [t.id]: { ok: false, msg: 'Falta subir algún archivo' } }));
        continue;
      }
      const type = pubType(t, files);
      const card = state.posts[t.id];
      const client = state.clients.find((c) => c.id === t.clientId);
      const time = times[t.id] ?? when(t.task, type, today, card).time;
      const at = `${t.date}T${time}`;
      const text = type === 'STORY' ? '' : [card?.copy?.trim(), card?.hashtagsText?.trim()].filter(Boolean).join('\n\n');
      const draft = type !== 'STORY' && !card?.copy?.trim();
      if (!t.story) {
        api.upsertPost({ ...(card ?? { id: t.id, state: 'Idea' as const }), media, image: media.find((_, k) => !files[k].video) ?? card?.image, pubType: type, scheduledAt: at });
      }
      if (!live || !client?.metricoolBlogId) {
        setResults((r) => ({ ...r, [t.id]: { ok: true, msg: live ? 'Guardado en la ficha (la marca no está en Metricool)' : 'Guardado en la ficha' } }));
        continue;
      }
      try {
        const r = await apiFetch('/api/metricool/schedule', {
          blogId: client?.metricoolBlogId, networks: card?.networks ?? ['instagram'], type, text, media, dateTime: at,
          collaborators: (card?.collaborators ?? '').split(/[\s,]+/).filter(Boolean), showReelOnFeed: card?.showReelOnFeed ?? true, autoPublish: true, draft,
        });
        if (!r) throw new Error('Inicia sesión para programar.');
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error ?? `Error ${r.status}`);
        const record = { at: new Date().toISOString(), by: state.currentUser, ok: true };
        if (!t.story) api.upsertPost({ ...(state.posts[t.id] ?? card ?? { id: t.id, state: 'Idea' as const }), media, pubType: type, scheduledAt: at, metricool: record, ...(draft ? {} : { state: 'Programado' as const }) });
        if (!draft && !marksOf(t.task).programado) toggleMark(api, state, t.task, 'programado', true);
        setResults((x) => ({ ...x, [t.id]: { ok: true, msg: draft ? 'Borrador en Metricool (sin copy)' : `Programado · ${fmtShort(t.date)} ${time}` } }));
      } catch (e) {
        setResults((x) => ({ ...x, [t.id]: { ok: false, msg: (e as Error).message } }));
      }
    }
    setPhase('hecho');
  };

  const close = () => {
    if (items.length && phase !== 'hecho' && !confirm('¿Cerrar? Se pierde el reparto (lo ya programado se queda).')) return;
    onClose();
  };

  /* ---------- Vista ---------- */
  const thumb = (id: string, idx?: number) => {
    const it = byId[id];
    if (!it) return null;
    const n = items.indexOf(it) + 1;
    return (
      <div
        key={id}
        className={`up-th${sel === id ? ' sel' : ''}${drag?.id === id ? ' ghosted' : ''}${drag?.before === id && drag.id !== id ? ' before' : ''}`}
        data-item={id}
        onPointerDown={(e) => onDown(e, id)}
        onClick={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.preventDefault()}
      >
        {it.thumb ? <img src={it.thumb} alt="" draggable={false} /> : <span className="up-ph">{it.video ? <Film /> : <ImagePlus />}</span>}
        <span className="up-n">{idx != null ? idx + 1 : n}</span>
        {it.video && <span className="up-vid"><Play />{fmtSecs(it.secs)}</span>}
        {it.st === 'subiendo' || it.st === 'cola' ? <span className="up-st"><Loader2 className="spin" /></span> : it.st === 'error' ? <span className="up-st bad"><TriangleAlert /></span> : it.st === 'grande' ? <span className="up-st bad">+{MAX_MB}MB</span> : null}
      </div>
    );
  };

  const clientsShown = [...new Set(targets.map((t) => t.clientId))];
  const card = (t: Target) => {
    const ids = board[t.id] ?? [];
    const files = ids.map((id) => byId[id]).filter(Boolean);
    const type = pubType(t, files);
    const pr = ids.length ? problemsOf(t) : [];
    const res = results[t.id];
    const noCopy = ids.length > 0 && !t.story && !t.card?.copy?.trim();
    return (
      <div
        key={t.id}
        className={`up-card${ids.length ? ' full' : ''}${drag?.over === t.id ? ' over' : ''}${sel ? ' pick' : ''}${res ? (res.ok ? ' done' : ' fail') : ''}`}
        data-drop={t.id}
        onClick={() => tapTarget(t.id)}
      >
        <div className="up-card-h">
          <span className={`up-type t-${type.toLowerCase()}`}>{type === 'STORY' ? 'Historia' : type === 'REEL' ? 'Reel' : files.length > 1 ? 'Carrusel' : 'Post'}</span>
          <span className="up-date">{fmtShort(t.date)}</span>
          {ids.length > 0 && phase !== 'hecho' && (
            <input
              className="up-time"
              type="time"
              value={times[t.id] ?? ''}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setTimes((x) => ({ ...x, [t.id]: e.target.value, [`best:${t.id}`]: '' }))}
              title={times[`best:${t.id}`] ? 'Mejor hora según Metricool' : 'Hora'}
            />
          )}
          {times[`best:${t.id}`] && ids.length > 0 && <Sparkles className="up-best" aria-label="Mejor hora según Metricool" />}
        </div>
        <div className="up-card-t">{t.title}</div>
        <div className="up-slots">
          {ids.map((id, k) => thumb(id, t.story ? undefined : k))}
          {(!t.story || !ids.length) && <div className="up-drop">{ids.length ? '+' : t.story ? 'Suelta la historia' : 'Suelta aquí'}</div>}
        </div>
        {pr.length > 0 && <div className="up-warn"><TriangleAlert />{pr[0]}</div>}
        {!pr.length && ids.length > 0 && !res && live && !t.story && !mcOf(t) && <div className="up-note">Esta marca no está en Metricool: se guarda en la ficha</div>}
        {!pr.length && noCopy && !res && (!live || mcOf(t)) && <div className="up-note">{live ? 'Sin copy: irá como borrador a Metricool' : 'Sin copy todavía'}</div>}
        {res && <div className={res.ok ? 'up-ok' : 'up-warn'}>{res.ok ? <Check /> : <TriangleAlert />}{res.msg}</div>}
      </div>
    );
  };

  // «Sin colocar» se queda arriba al bajar (justo bajo la cabecera), para arrastrar a cualquier marca
  const [headH, setHeadH] = useState(80);
  useEffect(() => {
    const h = document.querySelector('.up-sheet .sheet-h') as HTMLElement | null;
    if (h) setHeadH(h.offsetHeight);
  }, [phase]);

  const n = items.length;
  const placed = n - (board[NONE]?.length ?? 0);

  return (
    <Modal
      wide
      cls="up-sheet"
      title="Subir publicaciones"
      sub={phase === 'soltar' ? 'Suelta todo lo del móvil, di qué va dónde y Banano lo reparte.' : `${n} archivo${n === 1 ? '' : 's'} · ${placed} colocado${placed === 1 ? '' : 's'}${pending ? ' · subiendo…' : ''}`}
      onClose={close}
      footer={
        phase === 'soltar' || phase === 'repartiendo' ? (
          <>
            <button className="btn ghost" onClick={() => setPhase('tablero')} disabled={!n || phase === 'repartiendo'}>Lo coloco yo</button>
            <button className="btn primary" onClick={distribute} disabled={!n || phase === 'repartiendo'}>
              {phase === 'repartiendo' ? <Loader2 className="spin" /> : <Sparkles />}{phase === 'repartiendo' ? 'Banano está mirando…' : 'Repartir con Banano'}
            </button>
          </>
        ) : phase === 'hecho' ? (
          <>
            {used.some((t) => !results[t.id]?.ok) && <button className="btn ghost" onClick={() => setPhase('tablero')}>Volver al tablero</button>}
            <button className="btn primary" onClick={onClose}>Listo</button>
          </>
        ) : (
          <>
            <button className="btn ghost" onClick={() => setPhase('soltar')} disabled={phase === 'programando'}>Añadir más</button>
            <button className="btn primary" onClick={go} disabled={!ready.length || phase === 'programando' || conn === null}>
              {phase === 'programando' ? <Loader2 className="spin" /> : <CalendarCheck />}
              {phase === 'programando' ? (pending ? 'Terminando de subir…' : 'Programando…') : live ? `Programar ${ready.length} en Metricool` : `Guardar ${ready.length} en las fichas`}
            </button>
          </>
        )
      }
    >
      {(phase === 'soltar' || phase === 'repartiendo') && (
        <div className="up-start">
          <label
            className={`up-zone${over ? ' over' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              void add(e.dataTransfer.files);
            }}
          >
            <Upload />
            <b>{n ? 'Añadir más fotos y vídeos' : 'Suelta aquí las fotos y vídeos'}</b>
            <span className="muted">o toca para elegirlos (da igual el nombre y el orden)</span>
            <input ref={input} type="file" accept="image/*,video/*" multiple hidden onChange={(e) => {
              void add(e.target.files);
              e.target.value = '';
            }} />
          </label>
          {sel && <div className="up-hint"><button className="link" onClick={() => setView(byId[sel] ?? null)}>Ver grande</button> · <button className="link" onClick={() => remove(sel)}>Quitar</button> · <button className="link" onClick={() => setSel(null)}>Cancelar</button></div>}
          {n > 0 && (
            <div className="up-pool">
              {items.map((it) => thumb(it.id))}
            </div>
          )}
          <DictTextarea
            value={msg}
            onChange={setMsg}
            minHeight={110}
            disabled={phase === 'repartiendo'}
            placeholder="Por ejemplo: las 3 del chuletón van para BIG en la próxima publicación, el vídeo del horno es el reel de BIG del jueves, las de la terraza para Sultán…"
          />
        </div>
      )}

      {(phase === 'tablero' || phase === 'programando' || phase === 'hecho') && (
        <div className="up-board">
          {notes && <div className="up-notes"><Sparkles />{notes}</div>}
          {phase === 'tablero' && conn && !live && (
            <div className="up-notes warn"><TriangleAlert />Metricool no está conectado: se guardarán en las fichas y podréis programar desde allí. Para programar desde aquí: Ajustes → Conexiones → Conectar Metricool.</div>
          )}
          {sel && <div className="up-hint">Toca la publicación donde va · <button className="link" onClick={() => setView(byId[sel] ?? null)}>Ver grande</button> · <button className="link" onClick={() => remove(sel)}>Quitar</button> · <button className="link" onClick={() => setSel(null)}>Cancelar</button></div>}
          {!sel && phase === 'tablero' && <div className="up-hint muted">Arrastra para corregir (en el móvil, mantén pulsado). O toca una miniatura y luego su publicación.</div>}

          <section className={`up-none${drag?.over === NONE ? ' over' : ''}${sel ? ' pick' : ''}`} style={{ top: headH }} data-drop={NONE} onClick={() => tapTarget(NONE)}>
            <h4>Sin colocar <span className="muted">{board[NONE]?.length ?? 0}</span></h4>
            <div className="up-slots">
              {(board[NONE] ?? []).map((id) => thumb(id))}
              {!board[NONE]?.length && <span className="muted" style={{ fontSize: 13 }}>Todo colocado</span>}
            </div>
          </section>

          {!targets.length && <p className="muted">No hay publicaciones próximas sin programar. Crea las tareas de post o historia y vuelve.</p>}
          {clientsShown.map((cid) => {
            const mine = targets.filter((t) => t.clientId === cid);
            const any = mine.some((t) => board[t.id]?.length);
            if (!any && !showAll) return null;
            const posts = mine.filter((t) => !t.story);
            const stories = mine.filter((t) => t.story);
            return (
              <section key={cid} className="up-brand">
                <h3>{mine[0].client}</h3>
                {posts.length > 0 && <div className="up-grid">{posts.map(card)}</div>}
                {stories.length > 0 && (
                  <>
                    <h5>Historias</h5>
                    <div className="up-grid stories">{stories.map(card)}</div>
                  </>
                )}
              </section>
            );
          })}
          {clientsShown.some((cid) => !targets.some((t) => t.clientId === cid && board[t.id]?.length)) && (
            <button className="btn sm ghost" onClick={() => setShowAll((v) => !v)}>{showAll ? 'Ver solo las marcas con archivos' : 'Ver todas las marcas'}</button>
          )}
        </div>
      )}

      {drag && byId[drag.id] && (
        <div className="up-ghost" style={{ left: drag.x, top: drag.y }}>
          {byId[drag.id].thumb ? <img src={byId[drag.id].thumb} alt="" /> : <span className="up-ph"><Film /></span>}
        </div>
      )}

      {view && <Viewer it={view} onClose={() => setView(null)} onRemove={() => remove(view.id)} />}
    </Modal>
  );
}

function Viewer({ it, onClose, onRemove }: { it: Item; onClose: () => void; onRemove: () => void }) {
  const [url] = useState(() => URL.createObjectURL(it.file));
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return (
    <div className="up-view" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()}>
        {it.video ? <video src={url} controls autoPlay muted playsInline /> : <img src={url} alt="" />}
        <div className="up-view-b">
          <button className="btn sm ghost" onClick={() => { onRemove(); onClose(); }}><Trash2 />Quitar</button>
          <button className="btn sm" onClick={onClose}><X />Cerrar</button>
        </div>
      </div>
    </div>
  );
}
