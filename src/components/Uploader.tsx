// «Subir publicaciones»: se sueltan todas las fotos y vídeos del móvil, se dice qué va dónde y Banano
// lo reparte entre las próximas publicaciones de cada marca (y escribe el copy mirando las fotos).
// Se ven las marcas en cuadrados; se arrastra para corregir; cada publicación tiene su ficha con todo
// lo de Metricool; «Copys» coloca los copys pegados; «Revisar y programar» lo manda todo.
import { addProgrammedCopy } from '../domain/copies';
import { CopyOptions } from './CopyOptions';
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { withTags } from '../domain/copyStyle';
import { CalendarCheck, Check, ChevronLeft, Copy, ChevronRight, Film, ImagePlus, Loader2, Music2, Play, RotateCcw, Sparkles, Trash2, TriangleAlert, Upload, X } from 'lucide-react';
import type { Client, PostCard, Task } from '../domain/types';
import { useStore } from '../store/store';
import { Modal, toast } from './ui';
import { DictTextarea } from './Mic';
import { loadMediaLimits, uploadMedia, useMedia } from '../lib/media';
import { apiFetch } from '../lib/notify';
import { cloudEnabled } from '../lib/supabase';
import { marksOf, toggleMark } from '../lib/marks';
import { assignUploads, matchCopies, writeCopies, type UploadTarget } from '../lib/assistant';
import { MAX_MB, when } from './Publisher';
import { addDays, fmtShort } from '../domain/dates';

let opener: ((o?: { semana?: boolean }) => void) | null = null;
/** «Subir varias» (60 días) o «Semana lista» (las 2 próximas semanas: reparte, escribe y deja listo para programar). */
export const openUploader = (o?: { semana?: boolean }) => opener?.(o);

export function UploaderHost() {
  const [on, setOn] = useState<null | { semana?: boolean }>(null);
  useEffect(() => {
    opener = (o) => setOn(o ?? {});
    return () => {
      opener = null;
    };
  }, []);
  return on ? <Uploader semana={!!on.semana} onClose={() => setOn(null)} /> : null;
}

/* ---------- Miniaturas (ligeras aunque el original sea 4K) ---------- */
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
    v.onloadeddata = () => (v.currentTime = Math.min(1, (v.duration || 2) * 0.15));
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
type St = 'cola' | 'subiendo' | 'ok' | 'error' | 'grande' | 'perdido';
interface Item { id: string; file?: File; video: boolean; thumb?: string; secs?: number; tried?: boolean; ref?: string; st: St; heic?: boolean; sig?: string }
interface Target { id: string; task: Task; clientId: string; client: string; story: boolean; date: string; title: string; idea?: string; next: boolean }
type Board = Record<string, string[]>;
const NONE = '__sin';
type Tab = 'archivos' | 'copys' | 'revisar';
type IgType = 'POST' | 'REEL' | 'STORY' | 'TRIAL';
interface Result { ok: boolean; msg: string }
const SAVE_KEY = 'sunshine.subir';
const pad = (n: number) => String(n).padStart(2, '0');
/** «2026-12-10T09:00» + k minutos (sin pasar de las 23:59) */
const plusMinutes = (at: string, k: number) => {
  const [h, m] = at.slice(11, 16).split(':').map(Number);
  const t = Math.min(23 * 60 + 59, h * 60 + m + k);
  return `${at.slice(0, 11)}${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
};
const fmtSecs = (s?: number) => (s ? `${Math.floor(s / 60)}:${pad(Math.round(s % 60))}` : '');
const typeLabel = (t: IgType, n: number) => (t === 'STORY' ? 'Historia' : t === 'REEL' ? 'Reel' : t === 'TRIAL' ? 'Reel de prueba' : n > 1 ? 'Carrusel' : 'Post');

function useTargets(days = 60): Target[] {
  const { state, today } = useStore();
  return useMemo(() => {
    const limit = addDays(today, days);
    const open = Object.values(state.tasks)
      .filter((t) => t.action === 'subir' && (t.kind === 'post' || t.kind === 'story') && t.clientId && t.status === 'pendiente' && t.date >= today && t.date <= limit)
      .sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')));
    const per: Record<string, { p: number; s: number }> = {};
    const out: Target[] = [];
    for (const t of open) {
      const client = state.clients.find((c) => c.id === t.clientId);
      if (!client || client.archived) continue;
      const n = (per[client.id] ??= { p: 0, s: 0 });
      const story = t.kind === 'story';
      if (story ? n.s >= 6 : n.p >= 8) continue;
      const card = state.posts[t.id];
      // Lo ya programado se ve (para no duplicarlo) pero no cuenta como «siguiente»
      const done = t.prep === 'programada';
      out.push({ id: t.id, task: t, clientId: client.id, client: client.name, story, date: t.date, title: card?.title || t.title, idea: card?.idea || card?.script, next: !done && (story ? n.s : n.p) === 0 });
      if (!done) {
        if (story) n.s++;
        else n.p++;
      }
    }
    return out;
  }, [state.tasks, state.posts, state.clients, today, days]);
}

interface Saved { items: Omit<Item, 'file'>[]; board: Board; msg: string; at: number }
function loadSaved(): Saved | null {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as Saved | null;
    if (!s || Date.now() - s.at > 10 * 86400_000) return null;
    return s;
  } catch {
    return null;
  }
}

/* ---------- Arrastre ---------- */
// Una sola función (siempre la misma) para bloquear el scroll mientras se arrastra con el dedo:
// así siempre se puede quitar. Antes cada pantalla creaba una nueva, no se quitaba y la app
// se quedaba sin poder bajar hasta cerrarla.
const noScroll = (e: TouchEvent) => {
  if (e.cancelable) e.preventDefault();
};
const unlockScroll = () => document.removeEventListener('touchmove', noScroll);
interface Drag { id: string; x: number; y: number; over?: string; before?: string; mode?: 'add' | 'replace' }

function Uploader({ onClose, semana }: { onClose: () => void; semana: boolean }) {
  useEffect(() => { void loadMediaLimits(); }, []);
  const { state, api, today } = useStore();
  const targets = useTargets(semana ? 14 : 60);
  const [doneN, setDoneN] = useState(0);
  const autoRun = useRef<(() => Promise<void>) | null>(null);
  const saved = useRef(loadSaved());
  const [items, setItems] = useState<Item[]>(() => (saved.current?.items ?? []).map((i) => (i.st === 'ok' || i.st === 'grande' ? i : { ...i, st: 'perdido' as St })));
  const [board, setBoard] = useState<Board>(() => saved.current?.board ?? { [NONE]: [] });
  const [msg, setMsg] = useState(saved.current?.msg ?? '');
  const [tab, setTab] = useState<Tab>('archivos');
  const [brandOpen, setBrandOpen] = useState<string | null>(null);
  const [piece, setPiece] = useState<string | null>(null);
  const [busy, setBusy] = useState<'' | 'reparto' | 'copys' | 'programar'>('');
  const [notes, setNotes] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [view, setView] = useState<Item | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [best, setBest] = useState<Record<string, string>>({});
  const [results, setResults] = useState<Record<string, Result>>({});
  const [conn, setConn] = useState<{ api: boolean; mcp: boolean } | null>(null);
  const [over, setOver] = useState(false);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const boardRef = useRef(board);
  boardRef.current = board;
  const byId = useMemo(() => Object.fromEntries(items.map((i) => [i.id, i])), [items]);
  const patch = (id: string, p: Partial<Item>) => setItems((l) => l.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const cards = state.posts;
  const postsRef = useRef(state.posts);
  postsRef.current = state.posts;
  const clientOf = (id: string) => state.clients.find((c) => c.id === id);

  useEffect(() => {
    if (!cloudEnabled) return setConn({ api: false, mcp: false });
    apiFetch('/api/metricool/status', undefined, 'GET')
      .then(async (r) => setConn(r?.ok ? await r.json() : { api: false, mcp: false }))
      .catch(() => setConn({ api: false, mcp: false }));
  }, []);
  const live = !!(conn?.api || conn?.mcp);
  // Si una publicación desaparece (se borró, se subió o pasó su día), sus archivos vuelven a «Sin colocar»
  const targetIds = targets.map((t) => t.id).join(',');
  useEffect(() => {
    const ok = new Set(targets.map((t) => t.id));
    setBoard((b) => {
      const lost = Object.entries(b).filter(([k, v]) => k !== NONE && !ok.has(k) && v.length);
      if (!lost.length) return b;
      const next: Board = { ...b, [NONE]: [...(b[NONE] ?? []), ...lost.flatMap(([, v]) => v)] };
      for (const [k] of lost) delete next[k];
      return next;
    });
  }, [targetIds]); // eslint-disable-line react-hooks/exhaustive-deps
  // «Sin colocar» se queda arriba al bajar, justo bajo la cabecera
  useEffect(() => {
    const sh = document.querySelector('.up-sheet') as HTMLElement | null;
    const h = sh?.querySelector('.sheet-h') as HTMLElement | null;
    if (sh && h) sh.style.setProperty('--uph', `${h.offsetHeight}px`);
  });

  // Lo que se deja a medias se guarda en este dispositivo (si se cierra sin querer, sigue ahí)
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        if (!items.length) localStorage.removeItem(SAVE_KEY);
        else {
          let txt = JSON.stringify({ items: items.map(({ file: _f, ...r }) => r), board, msg, at: Date.now() } satisfies Saved);
          // Que no se coma el espacio del móvil: si pesa mucho, se guarda sin miniaturas (se ven al volver a abrir el archivo)
          if (txt.length > 1_500_000) txt = JSON.stringify({ items: items.map(({ file: _f, thumb: _t, ...r }) => r), board, msg, at: Date.now() } satisfies Saved);
          localStorage.setItem(SAVE_KEY, txt);
        }
      } catch {
        /* sin espacio: se sigue igual */
      }
    }, 400);
    return () => clearTimeout(t);
  }, [items, board, msg]);

  // Los originales se suben en cuanto se sueltan (dos a la vez)
  const queue = useRef<string[]>([]);
  const running = useRef(0);
  const pump = useCallback(() => {
    while (running.current < 2 && queue.current.length) {
      const id = queue.current.shift()!;
      const it = itemsRef.current.find((x) => x.id === id);
      if (!it?.file) continue;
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
    const have = new Set(itemsRef.current.map((i) => i.sig).filter(Boolean));
    const all = [...(list ?? [])].filter((f) => f.type.startsWith('image/') || f.type.startsWith('video/') || /\.(heic|mov|mp4|m4v)$/i.test(f.name));
    // La misma foto dos veces no se duplica
    const files = all.filter((f) => !have.has(`${f.name}|${f.size}`));
    if (all.length > files.length) toast(`${all.length - files.length} ya estaba${all.length - files.length === 1 ? '' : 'n'} en el cajón: no se repite${all.length - files.length === 1 ? '' : 'n'}.`);
    if (!files.length) return;
    const fresh: Item[] = files.map((f) => {
      const heic = /heic|heif/i.test(f.type) || /\.(heic|heif)$/i.test(f.name);
      return { id: crypto.randomUUID(), sig: `${f.name}|${f.size}`, file: f, heic, video: f.type.startsWith('video/') || /\.(mov|mp4|m4v)$/i.test(f.name), st: f.size > MAX_MB * 1024 * 1024 ? 'grande' : 'cola' };
    });
    setItems((l) => [...l, ...fresh]);
    setBoard((b) => ({ ...b, [NONE]: [...(b[NONE] ?? []), ...fresh.map((x) => x.id)] }));
    await new Promise((r) => setTimeout(r));
    for (const it of fresh) if (it.st === 'cola') queue.current.push(it.id);
    pump();
    for (const it of fresh) {
      if (it.video) patch(it.id, { ...(await videoThumb(it.file!)), tried: true });
      else patch(it.id, { thumb: await imageThumb(it.file!), tried: true });
    }
    // Semana lista: en cuanto están las miniaturas, Banano reparte y escribe los copys solo
    if (semana && cloudEnabled && autoRun.current) await autoRun.current();
  };

  /* ---------- Tipo, hora y avisos de cada publicación ---------- */
  const filesOf = (id: string) => (board[id] ?? []).map((x) => byId[x]).filter(Boolean) as Item[];
  const igTypeOf = (t: Target, files = filesOf(t.id)): IgType => {
    const c = cards[t.id];
    if (t.story) return 'STORY';
    if (c?.igType && c.igType !== 'STORY') return c.igType;
    if (c?.pubType === 'REEL' || c?.format === 'Reel') return 'REEL';
    if (files.length === 1 && files[0].video) return 'REEL';
    return 'POST';
  };
  const used = targets.filter((t) => board[t.id]?.length);
  // Día y hora: lo elegido en la ficha; si no, su día y la mejor hora (★). Dos de la misma marca, nunca a la misma hora.
  const whenOf = useMemo(() => {
    const out: Record<string, { date: string; time: string; star: boolean; bumped?: boolean; defDate: string; defTime: string }> = {};
    const taken = new Set<string>();
    for (const t of targets) {
      const c = cards[t.id];
      let { date, time } = when(t.task, t.story ? 'STORY' : 'POST', today, c);
      // La de siempre (sin lo que se haya personalizado en la ficha), para el botón ★
      const base = when(t.task, t.story ? 'STORY' : 'POST', today, c ? { ...c, scheduledAt: undefined } : undefined);
      let defTime = !t.story && best[t.id] ? best[t.id] : base.time;
      if (base.date === today) {
        const now = new Date();
        if (defTime <= `${pad(now.getHours())}:${pad(now.getMinutes())}`) defTime = when(t.task, 'POST', today).time;
      }
      const star = !c?.scheduledAt && !t.story && !!best[t.id];
      if (!c?.scheduledAt && !t.story && best[t.id]) time = best[t.id];
      if (date === today) {
        const now = new Date();
        if (time <= `${pad(now.getHours())}:${pad(now.getMinutes())}`) time = when(t.task, 'POST', today).time;
      }
      let bumped = false;
      if (!t.story && board[t.id]?.length) {
        while (taken.has(`${t.clientId}|${date}|${time}`) && Number(time.slice(0, 2)) < 23) {
          time = `${pad(Number(time.slice(0, 2)) + 1)}:${time.slice(3)}`;
          bumped = true;
        }
        taken.add(`${t.clientId}|${date}|${time}`);
      }
      out[t.id] = { date, time, star, bumped, defDate: base.date, defTime };
    }
    return out;
  }, [targets, cards, best, board, today]);

  const usedKey = used.map((t) => t.id).join(',');
  // Mejor hora: una consulta por marca y día, de una en una (para no saturar Metricool)
  const asked = useRef(new Map<string, string | null>());
  useEffect(() => {
    if (!live) return;
    let alive = true;
    (async () => {
      for (const t of used) {
        if (t.story || cards[t.id]?.scheduledAt) continue;
        const blogId = clientOf(t.clientId)?.metricoolBlogId;
        if (!blogId) continue;
        const key = `${blogId}|${t.date}`;
        if (!asked.current.has(key)) {
          asked.current.set(key, null);
          try {
            const r = await apiFetch('/api/metricool/besttime', { blogId, date: t.date });
            const j = await r?.json().catch(() => null);
            asked.current.set(key, j?.hour ? String(j.hour).slice(0, 5) : null);
          } catch {
            /* sin mejor hora: se usa la de siempre */
          }
        }
        const h = asked.current.get(key);
        if (alive && h) setBest((x) => (x[t.id] === h ? x : { ...x, [t.id]: h }));
      }
    })();
    return () => {
      alive = false;
    };
  }, [usedKey, live]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Lo que impide programar, lo que obliga a publicar con aviso y lo que conviene saber. */
  const check = (t: Target) => {
    const files = filesOf(t.id);
    const c = cards[t.id];
    const ig = igTypeOf(t, files);
    const nets = (c?.networks?.filter((n) => n !== 'tiktok') ?? ['instagram', 'facebook']) as ('instagram' | 'facebook')[];
    const block: string[] = [];
    const manual: string[] = [];
    const info: string[] = [];
    if (!files.length) block.push('Sin fotos ni vídeos');
    if (files.some((f) => f.st === 'grande')) block.push(`Un archivo pasa de ${MAX_MB} MB`);
    if (files.some((f) => f.st === 'error' || f.st === 'perdido')) block.push('Un archivo no se ha subido');
    if (files.some((f) => f.heic)) block.push('Hay una foto en formato HEIC: Instagram no la acepta. Pásala a JPG (en el iPhone: Ajustes → Cámara → Formatos → Más compatible)');
    if ((ig === 'REEL' || ig === 'TRIAL') && (files.length !== 1 || !files[0].video)) block.push('Un reel lleva un solo vídeo');
    if (ig === 'STORY' && files.length > 10) block.push('Máximo 10 historias en un pack');
    if (ig === 'POST' && files.length > 10) block.push('Máximo 10 en un carrusel');
    if (!nets.length) block.push('Elige Instagram o Facebook');
    if (c?.music) manual.push('lleva canción');
    if (c?.location?.trim()) manual.push('ubicación');
    if (c?.userTags?.trim()) manual.push('personas etiquetadas');
    if (c?.aiLabel) manual.push('etiqueta de IA');
    if (c?.paid) manual.push('colaboración pagada');
    if (c?.autoPublish === false && !manual.length) manual.push('lo habéis elegido así');
    if (!t.story && !c?.copy?.trim()) info.push('Sin copy: irá como borrador a Metricool');
    if (c?.copyBy === 'banano' && c.copy) info.push('Copy de Banano sin revisar');
    if (whenOf[t.id]?.bumped) info.push('Hora movida para no coincidir con otra de la marca');
    if (files.length && c?.media?.length && c.media.some((m) => !files.some((f) => f.ref === m))) info.push(`La ficha ya tenía ${c.media.length} archivo${c.media.length === 1 ? '' : 's'}: se cambian por estos`);
    if (c?.mcChanged?.what.length) info.push(`Cambiado aquí después de programar (${c.mcChanged.what.join(', ')}): cambiadlo también en Metricool`);
    if (c?.metricool?.ok) info.push(`Ya está en Metricool${c.metricool.when ? ` (${fmtShort(c.metricool.when.slice(0, 10))} ${c.metricool.when.slice(11, 16)})` : ''}`);
    return { files, ig, nets, block, manual, info };
  };

  /* ---------- Mover ---------- */
  const move = (id: string, to: string, before?: string, mode: 'add' | 'replace' = 'add') => {
    const prev = boardRef.current;
    const from = Object.keys(prev).find((k) => k !== NONE && prev[k].includes(id));
    if (from && from !== to && postsRef.current[from]?.metricool?.ok && !confirm('Esa foto es de una publicación que ya está en Metricool. Si la mueves, allí sigue igual: cámbiala también en Metricool. ¿Moverla?')) return;
    let dest = to;
    if (to.startsWith('brand:')) {
      // Soltar en una marca: a su siguiente publicación que encaje (vídeo → reel; foto → post)
      const b = to.slice(6);
      const it = byId[id];
      const mine = targets.filter((t) => t.clientId === b && !t.story && t.task.prep !== 'programada');
      const empty = (t: Target) => !(prev[t.id] ?? []).length;
      const isReel = (t: Target) => cards[t.id]?.format === 'Reel' || cards[t.id]?.pubType === 'REEL' || cards[t.id]?.igType === 'REEL';
      const fit = it?.video ? mine.find((t) => isReel(t) && empty(t)) ?? mine.find(empty) : mine.find((t) => !isReel(t) && empty(t)) ?? mine.find((t) => !isReel(t)) ?? mine[0];
      if (!fit) return toast(`${clientOf(b)?.name ?? 'Esta marca'} no tiene publicaciones próximas. Créalas en el calendario o en su plan.`);
      dest = fit.id;
    }
    const t = targets.find((x) => x.id === dest);
    setBoard((b) => {
      const next: Board = {};
      for (const [k, v] of Object.entries(b)) next[k] = v.filter((x) => x !== id);
      const d = [...(next[dest] ?? [])];
      if (mode === 'replace' && d.length) {
        // Reemplazar: lo que había vuelve a «Sin colocar»
        next[NONE] = [...(next[NONE] ?? []), ...d];
        d.length = 0;
      }
      const at = before ? d.indexOf(before) : -1;
      if (at >= 0) d.splice(at, 0, id);
      else d.push(id);
      next[dest] = d;
      return next;
    });
    setResults((r) => {
      const n = { ...r };
      delete n[dest];
      return n;
    });
    setSel(null);
    if (t) toast(`${mode === 'replace' ? 'Reemplazado en' : to.startsWith('brand:') ? 'Va a' : 'Añadido a'} ${t.client} · ${t.story ? 'historias' : 'publicación'} del ${fmtShort(t.date)}${t.next ? ' ★' : ''}`);
  };
  const reorder = (pid: string, id: string, dir: -1 | 1) =>
    setBoard((b) => {
      const d = [...(b[pid] ?? [])];
      const i = d.indexOf(id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= d.length) return b;
      [d[i], d[j]] = [d[j], d[i]];
      return { ...b, [pid]: d };
    });
  const remove = (id: string) => {
    const where = Object.keys(board).find((k) => k !== NONE && board[k].includes(id));
    if (where && cards[where]?.metricool?.ok && !confirm('Esta publicación ya está en Metricool. Si quitas la foto aquí, allí sigue igual: cámbiala también en Metricool. ¿Quitarla?')) return;
    setBoard((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.filter((x) => x !== id)])));
    setItems((l) => l.filter((x) => x.id !== id));
    queue.current = queue.current.filter((x) => x !== id);
    setSel(null);
  };

  /* ---------- Banano reparte y escribe los copys ---------- */
  const autoCopies = async (bd: Board) => {
    const cur = Object.fromEntries(itemsRef.current.map((i) => [i.id, i]));
    const need = targets.filter((t) => !t.story && bd[t.id]?.length && !postsRef.current[t.id]?.copy?.trim());
    if (!need.length || !cloudEnabled) return;
    setBusy('copys');
    let n = 0;
    for (const cid of [...new Set(need.map((t) => t.clientId))]) {
      const mine = need.filter((t) => t.clientId === cid);
      try {
        const res = await writeCopies(state, today, cid, mine.map((t) => ({ id: t.id, kind: typeLabel(igTypeOf(t), bd[t.id].length), date: fmtShort(t.date), title: t.title, idea: t.idea, thumbs: bd[t.id].map((id) => cur[id]?.thumb?.split(',')[1]).filter(Boolean) as string[] })));
        for (const r of res) {
          const prev = postsRef.current[r.id];
          if (prev?.copy?.trim() || !r.options?.[0]) continue;
          api.patchPost(r.id, { copy: withTags(r.options[0], prev?.hashtagsText), hashtagsText: '', copyBy: 'banano' });
          n++;
        }
      } catch {
        /* sin ayudante: se escriben a mano */
      }
    }
    setBusy('');
    if (n) toast(`Banano ha escrito ${n} copy${n === 1 ? '' : 's'} mirando las fotos. Revisadlos antes de programar.`);
  };

  const distribute = async () => {
    if (!items.length) return toast('Suelta primero las fotos y vídeos');
    setBusy('reparto');
    setNotes('');
    for (let k = 0; k < 40 && itemsRef.current.some((i) => i.file && !i.tried); k++) await new Promise((r) => setTimeout(r, 500));
    const placedBefore = new Set(Object.entries(boardRef.current).filter(([k]) => k !== NONE).flatMap(([, v]) => v));
    const fresh = itemsRef.current.filter((i) => !placedBefore.has(i.id));
    const nums = new Map(fresh.map((it, k) => [k + 1, it.id]));
    const free = targets.filter((t) => t.task.prep !== 'programada');
    const tg: UploadTarget[] = free.map((t) => ({ id: t.id, client: t.client, date: t.date, time: t.task.time, type: t.story ? 'historia' : cards[t.id]?.format === 'Reel' ? 'reel' : cards[t.id]?.format === 'Carrusel' ? 'carrusel' : 'post', title: t.title + ((boardRef.current[t.id] ?? []).length ? ' (ya tiene archivos)' : '') + (t.next ? ' (la siguiente)' : ''), idea: t.idea }));
    let next = boardRef.current;
    try {
      if (!cloudEnabled) throw new Error('En la vista previa Banano no reparte: colócalos tú.');
      const files = fresh.map((it, k) => ({ n: k + 1, video: it.video, secs: it.secs, thumb: it.thumb?.split(',')[1] ?? '' })).filter((f) => f.thumb).slice(0, 60);
      const plan = await assignUploads(state, today, msg, files, tg);
      next = { ...boardRef.current };
      const moved = new Set<string>();
      [...plan.assignments].sort((a, b) => a.order - b.order).forEach((a) => {
        const id = nums.get(a.file);
        if (!id || moved.has(id)) return;
        const t = free.find((x) => x.id === a.target);
        if (t?.story && (next[a.target] ?? []).length) return;
        moved.add(id);
        next[a.target] = [...(next[a.target] ?? []), id];
      });
      next[NONE] = (next[NONE] ?? []).filter((id) => !moved.has(id));
      setBoard(next);
      setNotes(plan.notes ?? '');
    } catch (e) {
      toast((e as Error).message || 'Banano no ha podido repartirlos');
    }
    setBusy('');
    await autoCopies(next);
  };
  autoRun.current = () => distribute();

  /* ---------- Arrastrar (ratón: mover; dedo: mantener pulsado) ---------- */
  const press = useRef<{ id: string; x: number; y: number; touch: boolean; timer?: number; started: boolean } | null>(null);
  const hit = (x: number, y: number) => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    const drop = el?.closest('[data-drop]') as HTMLElement | null;
    const th = el?.closest('[data-item]') as HTMLElement | null;
    // Sobre una publicación que ya tiene algo: mitad de arriba = reemplazar, mitad de abajo = añadir
    let mode: 'add' | 'replace' | undefined;
    if (drop?.dataset.full) {
      const r = (drop.querySelector('.up-cover') ?? drop).getBoundingClientRect();
      mode = y < r.top + r.height / 2 ? 'replace' : 'add';
    }
    return { over: drop?.dataset.drop, before: th && drop?.contains(th) && mode !== 'replace' ? th.dataset.item : undefined, mode };
  };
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
    press.current = { id, x: e.clientX, y: e.clientY, touch, started: false };
    if (touch) press.current.timer = window.setTimeout(() => startDrag(press.current!.x, press.current!.y), 260);
  };
  const moveRef = useRef(move);
  moveRef.current = move;
  useEffect(() => {
    let raf = 0;
    let last = { x: 0, y: 0 };
    const tick = () => {
      const sh = document.querySelector('.up-sheet') as HTMLElement | null;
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
            press.current = null;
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
      unlockScroll();
      if (!p) return;
      clearTimeout(p.timer);
      if (!p.started) return setSel((s) => (s === p.id ? null : p.id));
      const h = hit(e.clientX, e.clientY);
      setDrag(null);
      if (h.over && h.before !== p.id) moveRef.current(p.id, h.over, h.before, h.mode);
    };
    const cancel = () => {
      if (press.current) clearTimeout(press.current.timer);
      press.current = null;
      unlockScroll();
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
      unlockScroll();
    };
  }, []);
  const tapTarget = (to: string) => {
    if (sel) move(sel, to);
  };

  /* ---------- Programar ---------- */
  const packDone = useRef<Record<string, Set<number>>>({});
  const go = async (only?: string[], force = false) => {
    const list = (only ? used.filter((t) => only.includes(t.id)) : used).filter((t) => !check(t).block.length && (force || !cards[t.id]?.metricool?.ok));
    if (!list.length) return toast('No hay nada listo para programar.');
    const unread = list.filter((t) => postsRef.current[t.id]?.copyBy === 'banano' && postsRef.current[t.id]?.copy?.trim()).length;
    if (unread && !confirm(`${unread === 1 ? 'Hay 1 copy' : `Hay ${unread} copys`} de Banano sin revisar. ¿Programar igualmente?`)) return;
    setBusy('programar');
    for (let k = 0; k < 600 && itemsRef.current.some((i) => i.st === 'cola' || i.st === 'subiendo'); k++) await new Promise((r) => setTimeout(r, 500));
    const cur = Object.fromEntries(itemsRef.current.map((i) => [i.id, i]));
    let ok = 0;
    let firstErr = '';
    for (const t of list) {
      const { manual, nets } = check(t);
      const files = (boardRef.current[t.id] ?? []).map((id) => cur[id]).filter(Boolean);
      const media = files.map((f) => f.ref).filter(Boolean) as string[];
      if (media.length !== files.length) {
        setResults((r) => ({ ...r, [t.id]: { ok: false, msg: 'Falta subir algún archivo' } }));
        continue;
      }
      const client = clientOf(t.clientId);
      const card: PostCard = postsRef.current[t.id] ?? { id: t.id, state: 'Idea' };
      const ig = igTypeOf(t, files);
      const { date, time } = whenOf[t.id];
      const at = `${date}T${time}`;
      const story = ig === 'STORY';
      const text = story ? '' : [card.copy?.trim(), card.hashtagsText?.trim()].filter(Boolean).join('\n\n');
      const draft = !story && !card.copy?.trim();
      const base: Partial<PostCard> = { media, image: media.find((_, k) => !files[k].video) ?? card.image, pubType: ig === 'TRIAL' ? 'REEL' : ig, igType: ig, scheduledAt: at };
      if (!live || !client?.metricoolBlogId) {
        api.patchPost(t.id, base);
        setResults((r) => ({ ...r, [t.id]: { ok: true, msg: live ? 'Guardado en la ficha (esta marca no está en Metricool)' : 'Guardado en la ficha' } }));
        ok++;
        continue;
      }
      try {
        // Un pack de historias son varias historias: una por archivo, un minuto después de la anterior
        const parts = story ? media.map((m, k) => ({ k, media: [m], at: plusMinutes(at, k) })) : [{ k: 0, media, at }];
        const done = (packDone.current[t.id] ??= new Set<number>());
        let lastId = '';
        for (const part of parts) {
          if (done.has(part.k)) continue;
          const r = await apiFetch('/api/metricool/schedule', {
            blogId: client.metricoolBlogId, networks: nets, type: ig, fbType: card.fbType ?? (ig === 'TRIAL' ? 'REEL' : ig), text, media: part.media, dateTime: part.at,
            collaborators: ig === 'TRIAL' ? [] : (card.collaborators ?? '').split(/[\s,]+/).filter(Boolean), showReelOnFeed: card.showReelOnFeed ?? true,
            firstComment: card.firstComment?.trim() || undefined, altText: story ? undefined : card.altText, autoPublish: !manual.length, draft,
          });
          if (!r) throw new Error('Inicia sesión para programar.');
          const j = await r.json().catch(() => ({}));
          if (!r.ok) {
            const why = (j.error ?? `Error ${r.status}`) + (ig === 'TRIAL' ? ' · Si Instagram no os deja reels de prueba, cambiadlo a Reel.' : '');
            throw new Error(parts.length > 1 ? `Historia ${part.k + 1} de ${parts.length}: ${why}${done.size ? ` (las ${done.size} anteriores sí están; al reintentar no se repiten)` : ''}` : why);
          }
          done.add(part.k);
          lastId = j.id ?? lastId;
        }
        delete packDone.current[t.id];
        api.patchPost(t.id, { ...base, mcChanged: undefined, metricool: { at: new Date().toISOString(), by: state.currentUser, ok: true, id: lastId || 'ok', when: at } });
        if (!draft && !marksOf(t.task).programado) toggleMark(api, state, t.task, 'programado', true);
        if (!story && card.copy?.trim()) {
          api.updateClient(client.id, { lastCopies: addProgrammedCopy(client, card.copy.trim(), state.posts) });
        }
        const what = story && media.length > 1 ? `${media.length} historias programadas` : 'Programado';
        setResults((x) => ({ ...x, [t.id]: { ok: true, msg: draft ? 'Borrador en Metricool (sin copy)' : manual.length ? `${what} con aviso al móvil · ${fmtShort(date)} ${time}` : `${what} · ${fmtShort(date)} ${time}` } }));
        ok++;
      } catch (e) {
        firstErr ||= (e as Error).message;
        setResults((x) => ({ ...x, [t.id]: { ok: false, msg: (e as Error).message } }));
      }
    }
    setBusy('');
    if (ok) setDoneN((n) => n + ok);
    toast(ok === list.length ? `Listo: ${ok} programada${ok === 1 ? '' : 's'}` : `${ok} de ${list.length} programadas.${firstErr ? ` Metricool dice: «${firstErr.slice(0, 160)}».` : ''} Las que fallaron se pueden reintentar (el motivo sale en cada una).`);
  };

  /* ---------- Copys pegados ---------- */
  const [copyText, setCopyText] = useState('');
  const [copyBrand, setCopyBrand] = useState<string>('auto');
  const [placedCopies, setPlacedCopies] = useState<{ text: string; to?: string; ask?: string }[]>([]);
  const putCopy = (text: string, to: string) => {
    const cur = postsRef.current[to];
    if (cur?.copy?.trim() && cur.copyBy !== 'banano' && cur.copy.trim() !== text && !confirm('Esa publicación ya tenía un copy vuestro. ¿Cambiarlo por este?')) return false;
    api.patchPost(to, { copy: text, copyBy: undefined });
    return true;
  };
  const sendCopies = async () => {
    const parts = copyText.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
    if (!parts.length) return;
    const pool = targets.filter((t) => !t.story && (copyBrand === 'auto' || t.clientId === copyBrand));
    if (!pool.length) return toast('No hay publicaciones próximas de esa marca.');
    setBusy('copys');
    let res: { i: number; target?: string; brand?: string }[] = [];
    try {
      if (!cloudEnabled) throw new Error();
      res = await matchCopies(state, today, parts, pool.map((t) => ({ id: t.id, brand: t.clientId, brandName: t.client, kind: typeLabel(igTypeOf(t), filesOf(t.id).length), date: fmtShort(t.date), title: t.title, idea: t.idea })), copyBrand === 'auto' ? undefined : clientOf(copyBrand)?.name);
    } catch {
      // Sin Banano: un copy y una marca elegida → a su siguiente sin copy; si no, se pregunta
      const free = pool.filter((t) => !cards[t.id]?.copy?.trim());
      res = parts.map((_, i) => ({ i, target: copyBrand !== 'auto' && parts.length === 1 ? free[0]?.id : undefined, brand: copyBrand !== 'auto' ? copyBrand : undefined }));
    }
    const out = parts.map((text, i) => {
      const m = res.find((x) => x.i === i);
      if (m?.target && putCopy(text, m.target)) return { text, to: m.target };
      return { text, ask: m?.brand && targets.some((t) => t.clientId === m.brand) ? m.brand : copyBrand !== 'auto' ? copyBrand : '' };
    });
    setPlacedCopies((l) => [...out, ...l]);
    setCopyText('');
    setBusy('');
    const n = out.filter((x) => x.to).length;
    toast(`${n} copy${n === 1 ? '' : 's'} colocado${n === 1 ? '' : 's'}${out.length - n ? ` · ${out.length - n} con duda` : ''}`);
  };

  const close = () => {
    const pending = used.some((t) => !cards[t.id]?.metricool?.ok) || (board[NONE]?.length ?? 0) > 0;
    if (pending) toast('Queda guardado en este dispositivo: al volver a abrir, sigue donde lo dejaste.');
    onClose();
  };
  const restart = () => {
    if (!confirm('¿Empezar de cero? Se quitan las fotos del cajón (lo ya programado no cambia).')) return;
    setItems([]);
    setBoard({ [NONE]: [] });
    setMsg('');
    setResults({});
    setBrandOpen(null);
  };

  /* ---------- Vista ---------- */
  const thumbEl = (id: string, idx?: number) => {
    const it = byId[id];
    if (!it) return null;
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
        <span className="up-n">{idx != null ? idx + 1 : items.indexOf(it) + 1}</span>
        {it.video && <span className="up-vid"><Play />{fmtSecs(it.secs)}</span>}
        {it.st === 'subiendo' || it.st === 'cola' ? <span className="up-st"><Loader2 className="spin" /></span> : it.st === 'error' || it.st === 'perdido' ? <span className="up-st bad"><TriangleAlert /></span> : it.st === 'grande' ? <span className="up-st bad">+{MAX_MB}MB</span> : null}
      </div>
    );
  };

  const brands = state.clients.filter((c) => !c.archived && targets.some((t) => t.clientId === c.id));
  const n = items.length;
  const placed = n - (board[NONE]?.length ?? 0);
  const readyN = used.filter((t) => !check(t).block.length && !cards[t.id]?.metricool?.ok).length;
  const failed = used.filter((t) => results[t.id] && !results[t.id].ok).map((t) => t.id);
  const openT = piece ? targets.find((t) => t.id === piece) : undefined;

  const pieceCard = (t: Target) => {
    const ids = board[t.id] ?? [];
    const first = ids[0] ? byId[ids[0]] : undefined;
    const c = cards[t.id];
    const ig = igTypeOf(t);
    const res = results[t.id];
    const scheduled = c?.metricool?.ok;
    return (
      <div
        key={t.id}
        className={`up-piece${drag?.over === t.id ? ' over' : ''}${sel ? ' pick' : ''}${scheduled ? ' done' : ''}${res && !res.ok ? ' fail' : ''}`}
        data-drop={t.id}
        data-full={ids.length ? '1' : undefined}
        onClick={() => (sel ? tapTarget(t.id) : setPiece(t.id))}
      >
        <div className={`up-cover${t.story ? ' story' : ''}`}>
          {first?.thumb ? <img src={first.thumb} alt="" draggable={false} /> : <span className="up-dropz">{t.story ? 'Suelta aquí las historias' : 'Suelta aquí'}</span>}
          <span className={`up-type t-${ig.toLowerCase()}`}>{t.story && ids.length > 1 ? `Pack de ${ids.length}` : typeLabel(ig, ids.length)}</span>
          {ids.length > 1 && <span className="up-cnt">{ids.length}</span>}
          {first?.video && <span className="up-vid"><Play />{fmtSecs(first.secs)}</span>}
          {ids.length > 1 && (
            <span className="up-strip">
              {ids.slice(1, 5).map((x) => (byId[x]?.thumb ? <img key={x} src={byId[x].thumb} alt="" draggable={false} /> : <i key={x} />))}
              {ids.length > 5 && <b>+{ids.length - 5}</b>}
            </span>
          )}
          {drag && drag.over === t.id && ids.length > 0 && (
            <span className="up-modes">
              <span className={drag.mode === 'replace' ? 'on' : ''}>Suelta aquí para reemplazar</span>
              <span className={drag.mode === 'add' ? 'on' : ''}>Suelta aquí para añadir{t.story ? ' otra historia' : ''}</span>
            </span>
          )}
        </div>
        <div className="up-pinfo">
          <div className="up-d">{fmtShort(t.date)}{t.next && <span className="up-star"> ★ siguiente</span>}</div>
          <div className="up-pt">{t.title}</div>
          <div className="up-checks">
            {scheduled && (c?.mcChanged ? <span className="ck warn">⚠️ cambiar en Metricool</span> : <span className="ck ok">✓ en Metricool</span>)}
            {!t.story && <span className={`ck${c?.copy?.trim() ? (c.copyBy === 'banano' ? ' ai' : ' ok') : ''}`}>{c?.copy?.trim() ? (c.copyBy === 'banano' ? '✨ copy de Banano' : '✓ copy') : 'sin copy'}</span>}
            {c?.music && <span className="ck ok">♪ canción</span>}
            {!ids.length && !!c?.media?.length && <span className="ck">📎 {c.media.length} en la ficha</span>}
          </div>
        </div>
      </div>
    );
  };

  return (
    <Modal
      wide
      cls="up-sheet"
      title={semana ? 'Semana lista' : 'Subir varias a la vez'}
      sub={n ? `${n} archivo${n === 1 ? '' : 's'} · ${placed} colocado${placed === 1 ? '' : 's'}${items.some((i) => i.st === 'cola' || i.st === 'subiendo') ? ' · subiendo…' : ''}` : semana ? 'Soltad todo lo del rodaje: Banano lo reparte en las publicaciones de las 2 próximas semanas, escribe los copys con la memoria de cada marca y pone la mejor hora. Lo revisáis y se programa todo de una vez.' : 'Suelta todo lo del móvil, di qué va dónde y Banano lo reparte y escribe los copys.'}
      onClose={close}
      footer={
        <>
          {n > 0 && <button className="btn ghost sm" onClick={restart}><RotateCcw />Empezar de cero</button>}
          <span style={{ flex: 1 }} />
          {doneN > 0 && <button className="btn" onClick={() => { location.hash = '#metricool'; onClose(); }}><CalendarCheck />Ver en el calendario</button>}
          {tab !== 'copys' && <button className="btn ghost" onClick={() => setTab('copys')}>Pegar copys</button>}
          {tab !== 'revisar' ? (
            <button className="btn primary" onClick={() => setTab('revisar')} disabled={!used.length}><CalendarCheck />Revisar y programar{readyN ? ` (${readyN})` : ''}</button>
          ) : (
            <button className="btn primary" onClick={() => void go()} disabled={!readyN || !!busy || conn === null}>
              {busy === 'programar' ? <Loader2 className="spin" /> : <CalendarCheck />}
              {busy === 'programar' ? 'Programando…' : live ? `Programar ${readyN} en Metricool` : `Guardar ${readyN} en las fichas`}
            </button>
          )}
        </>
      }
    >
      <div className="up-tabs" role="tablist">
        {([['archivos', 'Archivos', n], ['copys', 'Copys', placedCopies.length], ['revisar', 'Revisar y programar', used.length]] as [Tab, string, number][]).map(([k, l, c]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}{c ? <b>{c}</b> : null}</button>
        ))}
      </div>

      {items.some((i) => i.st === 'perdido') && (
        <div className="up-notes warn"><TriangleAlert />Algunos archivos no llegaron a subirse antes de cerrar (en rojo). Vuelve a soltarlos.</div>
      )}

      {tab === 'archivos' && (
        <>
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
              <input type="file" accept="image/*,video/*" multiple hidden onChange={(e) => {
                void add(e.target.files);
                e.target.value = '';
              }} />
            </label>
            {(board[NONE]?.length ?? 0) > 0 && (
              <div className="up-msg">
                <DictTextarea value={msg} onChange={setMsg} minHeight={74} disabled={!!busy} placeholder="Qué va dónde. Por ejemplo: las 3 del plato para la próxima de Sultán, el vídeo de la cocina es el reel de Equilibri del jueves, las de la terraza para 4 Cantons…" />
                <button className="btn primary" onClick={distribute} disabled={!!busy}>
                  {busy === 'reparto' ? <Loader2 className="spin" /> : <Sparkles />}{busy === 'reparto' ? 'Banano está mirando…' : 'Repartir con Banano'}
                </button>
              </div>
            )}
          </div>
          {busy === 'copys' && <div className="up-notes"><Loader2 className="spin" />Banano está escribiendo los copys mirando las fotos…</div>}
          {notes && <div className="up-notes"><Sparkles />{notes}</div>}

          <section className={`up-none${drag?.over === NONE ? ' over' : ''}${sel ? ' pick' : ''}`} data-drop={NONE} onClick={() => tapTarget(NONE)}>
            <div className="up-none-h">
              <b>Sin colocar · {board[NONE]?.length ?? 0}</b>
              {sel ? (
                <span className="up-hint">Toca dónde va · <button className="link" onClick={(e) => { e.stopPropagation(); setView(byId[sel] ?? null); }}>Ver grande</button> · <button className="link" onClick={(e) => { e.stopPropagation(); remove(sel); }}>Quitar</button> · <button className="link" onClick={(e) => { e.stopPropagation(); setSel(null); }}>Cancelar</button></span>
              ) : (
                n > 0 && <span className="up-hint muted">Arrastra (en el móvil, mantén pulsado) o toca y elige dónde</span>
              )}
            </div>
            <div className="up-slots">{(board[NONE] ?? []).map((id) => thumbEl(id))}{!board[NONE]?.length && <span className="muted" style={{ fontSize: 13 }}>{n ? 'Todo colocado ✓' : 'Aquí aparecen las que no se sabe dónde van'}</span>}</div>
          </section>

          {!brandOpen ? (
            <div className="up-brands">
              {brands.map((c) => {
                const mine = targets.filter((t) => t.clientId === c.id);
                const files = mine.flatMap((t) => board[t.id] ?? []);
                const ready = mine.filter((t) => board[t.id]?.length && !check(t).block.length).length;
                const posts = mine.filter((t) => !t.story).length;
                const stories = mine.length - posts;
                return (
                  <div key={c.id} className={`up-brand${drag?.over === `brand:${c.id}` ? ' over' : ''}${sel ? ' pick' : ''}`} data-drop={`brand:${c.id}`} onClick={() => (sel ? tapTarget(`brand:${c.id}`) : setBrandOpen(c.id))}>
                    <ChevronRight className="up-go" />
                    <h3><span className={`dot-sw sw-${c.swatch}`} />{c.name}</h3>
                    <div className="up-mosaic">{Array.from({ length: 8 }, (_, i) => (files[i] && byId[files[i]]?.thumb ? <img key={i} src={byId[files[i]].thumb} alt="" draggable={false} /> : <span key={i} />))}</div>
                    <div className="up-bstat">
                      <b>{files.length}</b> archivo{files.length === 1 ? '' : 's'} · {posts} publi{posts === 1 ? '' : 's'} y {stories} historia{stories === 1 ? '' : 's'}
                      {ready > 0 && <><br /><span className="ok-t">✓ {ready} lista{ready === 1 ? '' : 's'}</span></>}
                      {!c.metricoolBlogId && <><br /><span className="muted">Sin Metricool: se guarda en la ficha</span></>}
                    </div>
                  </div>
                );
              })}
              {!brands.length && <p className="muted">No hay publicaciones próximas. Créalas en el calendario o en un plan.</p>}
            </div>
          ) : (
            <div>
              <button className="up-back" onClick={() => setBrandOpen(null)}><ChevronLeft />Todas las marcas</button>
              <h2 className="up-bname"><span className={`dot-sw sw-${clientOf(brandOpen)?.swatch}`} />{clientOf(brandOpen)?.name}</h2>
              <div className="up-subh">Publicaciones y reels</div>
              <div className="up-pieces">{targets.filter((t) => t.clientId === brandOpen && !t.story).map(pieceCard)}</div>
              {targets.some((t) => t.clientId === brandOpen && t.story) && (
                <>
                  <div className="up-subh">Historias</div>
                  <div className="up-pieces stories">{targets.filter((t) => t.clientId === brandOpen && t.story).map(pieceCard)}</div>
                </>
              )}
            </div>
          )}
        </>
      )}

      {tab === 'copys' && (
        <div className="up-copys">
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>Pega los copys tal cual, uno o varios (separados por una línea en blanco). Cada uno va a su publicación; si Banano duda, te pregunta. Las historias no llevan copy.</p>
          <DictTextarea value={copyText} onChange={setCopyText} minHeight={150} placeholder="Pega uno o varios copys…" />
          <div className="up-chips">
            <span className="muted">Para:</span>
            {[{ id: 'auto', name: '✨ Que lo adivine Banano' }, ...brands].map((c) => (
              <button key={c.id} className={`chip-btn${copyBrand === c.id ? ' on' : ''}`} onClick={() => setCopyBrand(c.id)}>{c.name}</button>
            ))}
          </div>
          <div><button className="btn primary" disabled={!copyText.trim() || !!busy} onClick={sendCopies}>{busy === 'copys' ? <Loader2 className="spin" /> : <Check />}Enviar a sus publicaciones</button></div>
          {placedCopies.map((c, i) => {
            const t = c.to ? targets.find((x) => x.id === c.to) : undefined;
            const options = targets.filter((x) => !x.story && (!c.ask || x.clientId === c.ask));
            return (
              <div key={i} className="up-res">
                <div className="up-res-t">{c.text}</div>
                {t ? (
                  <div className="up-res-to"><Check className="ok-t" />{t.client} · {typeLabel(igTypeOf(t), filesOf(t.id).length)} del {fmtShort(t.date)} · «{t.title}» <button className="btn sm ghost" onClick={() => setPlacedCopies((l) => l.map((x, k) => (k === i ? { text: x.text, ask: t.clientId } : x)))}>Cambiar</button></div>
                ) : (
                  <div className="up-ask">
                    <b>{c.ask ? `¿Para cuál de ${clientOf(c.ask)?.name}?` : '¿Para cuál?'}</b>
                    <div className="up-chips">
                      {options.slice(0, 12).map((x) => (
                        <button key={x.id} className="chip-btn" onClick={() => putCopy(c.text, x.id) && setPlacedCopies((l) => l.map((y, k) => (k === i ? { text: y.text, to: x.id } : y)))}>
                          {!c.ask && `${x.client} · `}{typeLabel(igTypeOf(x), filesOf(x.id).length)} · {fmtShort(x.date)}{x.next ? ' ★' : ''} · {x.title}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {tab === 'revisar' && (
        <div className="up-rev">
          {conn && !live && <div className="up-notes warn"><TriangleAlert />Metricool no está conectado: se guardarán en las fichas. Para programar desde aquí: Ajustes → Conexiones → Conectar Metricool.</div>}
          {!used.length && <p className="muted">Todavía no hay ninguna publicación con fotos o vídeos.</p>}
          {used.map((t) => {
            const ck = check(t);
            const w = whenOf[t.id];
            const res = results[t.id];
            const first = ck.files[0];
            const c = cards[t.id];
            return (
              <div key={t.id} className={`up-rv${res ? (res.ok ? ' done' : ' fail') : ''}`} onClick={() => setPiece(t.id)}>
                <div className="up-mini">{first?.thumb ? <img src={first.thumb} alt="" /> : <Film />}</div>
                <div className="up-rv-i">
                  <b>{t.client} · {typeLabel(ck.ig, ck.files.length)}{ck.files.length > 1 ? ` de ${ck.files.length}` : ''}</b>
                  <span>{fmtShort(w.date)} a las {w.time}{w.star ? ' ★' : ''} · {ck.nets.map((x) => (x === 'facebook' ? 'Facebook' : 'Instagram')).join(' + ')}</span>
                  {!t.story && <span className="muted up-rv-copy">{c?.copy?.trim() ? c.copy.slice(0, 90) + (c.copy.length > 90 ? '…' : '') : 'Sin copy'}</span>}
                  {ck.manual.length > 0 && <span className="up-manual"><Music2 />Con aviso al móvil: {ck.manual.join(', ')}</span>}
                  {ck.info.map((x) => <span key={x} className="up-info">{x}</span>)}
                </div>
                <div className={`up-rv-s ${res ? (res.ok ? 'ok-t' : 'bad-t') : ck.block.length ? 'bad-t' : 'ok-t'}`}>
                  {res ? res.msg : ck.block.length ? ck.block[0] : c?.metricool?.ok ? (
                    <button className="btn sm" onClick={(e) => { e.stopPropagation(); if (confirm('Ya está en Metricool. Si la vuelves a programar habrá dos: borra antes la de Metricool. ¿Programar otra vez?')) void go([t.id], true); }}>Programar otra vez</button>
                  ) : '✓ Lista'}
                </div>
              </div>
            );
          })}
          {failed.length > 0 && <button className="btn" onClick={() => void go(failed)} disabled={!!busy}><RotateCcw />Reintentar las que fallaron ({failed.length})</button>}
        </div>
      )}

      {drag && byId[drag.id] && (
        <div className="up-ghost" style={{ left: drag.x, top: drag.y }}>{byId[drag.id].thumb ? <img src={byId[drag.id].thumb} alt="" /> : <span className="up-ph"><Film /></span>}</div>
      )}
      {view && <Viewer it={view} onClose={() => setView(null)} onRemove={() => remove(view.id)} />}
      {openT && (
        <PieceSheet
          key={openT.id}
          t={openT}
          files={filesOf(openT.id)}
          siblings={targets.filter((x) => x.clientId === openT.clientId && x.story === openT.story)}
          w={whenOf[openT.id]}
          ig={igTypeOf(openT)}
          check={check(openT)}
          live={live}
          onReorder={(id, dir) => reorder(openT.id, id, dir)}
          onUnplace={(id) => move(id, NONE)}
          onView={setView}
          onClose={() => setPiece(null)}
          onSchedule={() => void go([openT.id])}
          busy={busy === 'programar'}
          result={results[openT.id]}
        />
      )}
    </Modal>
  );
}

/* ---------- Ficha de una publicación (todo lo de Metricool) ---------- */
function PieceSheet({ t, files, siblings, w, ig, check, live, onReorder, onUnplace, onView, onClose, onSchedule, busy, result }: {
  t: Target; files: Item[]; siblings: Target[]; w: { date: string; time: string; star: boolean; defDate: string; defTime: string };
  ig: IgType; check: { block: string[]; manual: string[]; info: string[] }; live: boolean;
  onReorder: (id: string, dir: -1 | 1) => void; onUnplace: (id: string) => void; onView: (i: Item) => void;
  onClose: () => void; onSchedule: () => void; busy: boolean; result?: Result;
}) {
  const { state, api, today } = useStore();
  const client = state.clients.find((c) => c.id === t.clientId) as Client;
  const card: PostCard = state.posts[t.id] ?? { id: t.id, state: 'Idea' };
  const useStoreSnapshot = useRef<PostCard | undefined>(card);
  useStoreSnapshot.current = state.posts[t.id];
  const [d, setD] = useState<PostCard>(card);
  // Si Banano escribe el copy mientras la ficha está abierta y aquí no se ha tocado, se ve
  useEffect(() => {
    const c = state.posts[t.id];
    if (c?.copy && !d.copy && !initial.current.copy) {
      setD((x) => ({ ...x, copy: c.copy, copyBy: c.copyBy, hashtagsText: x.hashtagsText || c.hashtagsText }));
      initial.current = { ...initial.current, copy: c.copy, copyBy: c.copyBy, hashtagsText: initial.current.hashtagsText || c.hashtagsText };
    }
  }, [state.posts[t.id]?.copy]); // eslint-disable-line react-hooks/exhaustive-deps
  const [busyAi, setBusyAi] = useState(false);
  const [opts, setOpts] = useState<string[]>([]);
  const story = t.story;
  const nets = (d.networks?.filter((n) => n !== 'tiktok') ?? ['instagram', 'facebook']) as ('instagram' | 'facebook')[];
  const igT: IgType = story ? 'STORY' : d.igType && d.igType !== 'STORY' ? d.igType : ig;
  const fbT = d.fbType ?? (igT === 'TRIAL' ? 'REEL' : igT);
  const set = (p: Partial<PostCard>) => setD((x) => ({ ...x, ...p }));
  // Solo se guarda lo que se ha tocado aquí: si mientras tanto Banano (o el otro móvil) cambia otra cosa, no se pisa
  const initial = useRef(card);
  const changed = (Object.keys(d) as (keyof PostCard)[]).filter((k) => JSON.stringify(d[k]) !== JSON.stringify(initial.current[k]));
  const dirty = changed.length > 0;
  const save = () => {
    if (!dirty) return;
    const latest = useStoreSnapshot.current ?? card;
    const patch = Object.fromEntries(changed.filter((k) => k !== 'state' && k !== 'id').map((k) => [k, d[k]])) as Partial<PostCard>;
    if (latest.metricool?.ok) toast('Guardado. Ojo: ya estaba en Metricool y allí no cambia solo; cámbialo también en Metricool.');
    api.patchPost(t.id, patch);
    initial.current = { ...latest, ...patch, id: t.id } as PostCard;
  };
  const shut = () => {
    save();
    onClose();
  };
  const shutRef = useRef(shut);
  shutRef.current = shut;
  useEffect(() => {
    // Escape cierra solo la ficha, no todo el cajón
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      shutRef.current();
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, []);
  const toggleNet = (n: 'instagram' | 'facebook') => set({ networks: nets.includes(n) ? nets.filter((x) => x !== n) : [...nets, n] });
  const propose = async () => {
    setBusyAi(true);
    try {
      const r = await writeCopies(state, today, client.id, [{ id: t.id, kind: typeLabel(igT, files.length), date: fmtShort(t.date), title: t.title, idea: t.idea, thumbs: files.map((f) => f.thumb?.split(',')[1]).filter(Boolean) as string[] }], 3);
      setOpts(r[0]?.options ?? []);
      if (!r[0]) toast('Banano no ha podido escribir ahora. Prueba otra vez.');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusyAi(false);
    }
  };
  const dates = [...new Set([...siblings.filter((s) => s.date >= today && s.task.prep !== 'programada').map((s) => s.date), t.date])].sort().slice(0, 5);
  const curDate = d.scheduledAt?.slice(0, 10) ?? w.defDate;
  const curTime = d.scheduledAt?.slice(11, 16) ?? w.defTime;
  const customTime = !!d.scheduledAt && d.scheduledAt.slice(11, 16) !== w.defTime;
  const setWhen = (date: string, time: string) => set({ scheduledAt: `${date}T${time}` });
  const copyLen = (d.copy ?? '').length + (d.hashtagsText ? d.hashtagsText.length + 2 : 0);
  const tags = ((d.copy ?? '') + ' ' + (d.hashtagsText ?? '')).match(/#[\p{L}\d_]+/gu)?.length ?? 0;
  const reel = igT === 'REEL' || igT === 'TRIAL';
  const willManual = !!d.music || !!d.location?.trim() || !!d.userTags?.trim() || !!d.aiLabel || !!d.paid;
  const handle = client.igUsername ?? client.name.toLowerCase().replace(/\s+/g, '');

  return (
    <div className="ps2-scrim" onMouseDown={(e) => e.target === e.currentTarget && shut()}>
      <div className="ps2" role="dialog" aria-modal="true">
        <div className="ps2-h">
          <div>
            <div className="ps2-k"><span className={`dot-sw sw-${client.swatch}`} />{client.name} · {typeLabel(igT, files.length)} · {fmtShort(t.date)}{t.next ? ' ★' : ''}</div>
            <h2>{t.title}</h2>
          </div>
          <button className="icon-btn ghost" onClick={shut} aria-label="Cerrar"><X /></button>
        </div>
        <div className="ps2-b">
          <div className="ps2-col">
            <div className="ps2-card">
              <h4>Dónde se publica</h4>
              <div className="ps2-net">
                <span className="ps2-ic fb">f</span><b>Facebook</b>
                <button className={`ps2-tog${nets.includes('facebook') ? ' on' : ''}`} onClick={() => toggleNet('facebook')} aria-label="Facebook" />
                {!story && nets.includes('facebook') && <div className="seg ps2-seg">{(['POST', 'REEL', 'STORY'] as const).map((x) => <button key={x} type="button" aria-pressed={fbT === x} onClick={() => set({ fbType: x })}>{x === 'POST' ? 'Post' : x === 'REEL' ? 'Reel' : 'Historia'}</button>)}</div>}
              </div>
              <div className="ps2-net">
                <span className="ps2-ic ig">◎</span><b>Instagram</b>
                <button className={`ps2-tog${nets.includes('instagram') ? ' on' : ''}`} onClick={() => toggleNet('instagram')} aria-label="Instagram" />
                {!story && nets.includes('instagram') && <div className="seg ps2-seg">{(['POST', 'REEL', 'TRIAL'] as const).map((x) => <button key={x} type="button" aria-pressed={igT === x} onClick={() => set({ igType: x })}>{x === 'POST' ? (files.length > 1 ? 'Carrusel' : 'Post') : x === 'REEL' ? 'Reel' : 'Reel de prueba'}</button>)}</div>}
              </div>
              {igT === 'TRIAL' && <p className="ps2-note">Reel de prueba: lo ven primero quienes no os siguen. Instagram pide más de 1.000 seguidores y no deja colaboradores. Si no lo permite, Sunshine avisará y lo podéis pasar a Reel.</p>}
            </div>

            <div className="ps2-card">
              <h4>Fotos y vídeos <small>la primera es la portada</small></h4>
              <div className="ps2-media">
                {files.map((f, i) => (
                  <div key={f.id} className="ps2-m">
                    <button className="ps2-mimg" onClick={() => onView(f)}>{f.thumb ? <img src={f.thumb} alt="" /> : <Film />}<span className="up-n">{i + 1}</span>{f.video && <span className="up-vid"><Play />{fmtSecs(f.secs)}</span>}</button>
                    <div className="ps2-mbtn">
                      <button disabled={i === 0} onClick={() => onReorder(f.id, -1)} aria-label="Antes"><ChevronLeft /></button>
                      <button onClick={() => onUnplace(f.id)} aria-label="Devolver a «Sin colocar»" title="Devolver a «Sin colocar»"><X /></button>
                      <button disabled={i === files.length - 1} onClick={() => onReorder(f.id, 1)} aria-label="Después"><ChevronRight /></button>
                    </div>
                  </div>
                ))}
                {!files.length && <p className="muted" style={{ margin: 0, fontSize: 13 }}>Arrastra aquí fotos o vídeos desde el cajón.</p>}
              </div>
              {!story && files.length > 0 && (
                <details className="ps2-more"><summary>Texto alternativo de cada foto (opcional)</summary>
                  {files.map((f, i) => <input key={f.id} className="input" placeholder={`Foto ${i + 1}: qué se ve…`} value={d.altText?.[i] ?? ''} onChange={(e) => { const a = [...(d.altText ?? [])]; a[i] = e.target.value; set({ altText: a }); }} />)}
                </details>
              )}
            </div>

            {!story && (
              <div className="ps2-card">
                <h4 className="cs-copy-head"><span>Copy <small>{copyLen} / 2.200 · {tags} / 30 #</small></span><button className="btn sm" disabled={!(d.copy ?? '').trim()} onClick={async () => { try { await navigator.clipboard.writeText([(d.copy ?? '').trim(), (d.hashtagsText ?? '').trim()].filter(Boolean).join('\n\n')); toast('Copiado'); } catch { toast('No se ha podido copiar. Prueba otra vez.'); } }}><Copy />Copiar</button></h4>
                <DictTextarea value={d.copy ?? ''} onChange={(v) => set({ copy: v, copyBy: undefined })} minHeight={140} placeholder="Escribe o pega el copy…" />
                {d.copyBy === 'banano' && d.copy && <p className="ps2-note ai">✨ Lo ha escrito Banano mirando las fotos. Revísalo; al cambiarlo pasa a ser vuestro. <button className="linklike" onClick={() => set({ copyBy: undefined })}>Está bien así</button></p>}
                <div className="up-chips">
                  <button className="chip-btn" onClick={propose} disabled={busyAi || !cloudEnabled}>{busyAi ? <Loader2 className="spin" /> : <Sparkles />}Banano: 3 propuestas</button>
                  {(client.hashtags ?? []).length > 0 && <button className="chip-btn" onClick={() => set({ copy: withTags(d.copy ?? '', client.hashtags) })}># Hashtags guardados</button>}
                  {(client.analysis?.hashtags ?? []).length > 0 && <button className="chip-btn" onClick={() => set({ copy: withTags(d.copy ?? '', (client.analysis?.hashtags ?? []).slice(0, 12)) })}># SEO local</button>}
                  {(client.ctas ?? []).slice(0, 3).map((c) => <button key={c} className="chip-btn" onClick={() => set({ copy: `${(d.copy ?? '').trim()}\n\n${c}`.trim() })}>+ {c}</button>)}
                </div>
                {opts.length > 0 && (
                  <CopyOptions client={client} options={opts} current={d.copy} onPick={(o) => set({ copy: o, copyBy: 'banano' })}
                    onReplace={async (why) => {
                      const r = await writeCopies(state, today, client.id, [{ id: t.id, kind: typeLabel(igT, files.length), date: fmtShort(t.date), title: t.title, idea: t.idea, thumbs: files.map((f) => f.thumb?.split(',')[1]).filter(Boolean) as string[] }], 1, `no nos ha gustado una propuesta porque: ${why}. Que este no tenga ese fallo`);
                      return r[0]?.options?.[0];
                    }} />
                )}
                {!!d.hashtagsText?.trim() && (
                  <>
                    <label className="ps2-lab">Hashtags (de antes; <button className="linklike" onClick={() => set({ copy: withTags(d.copy ?? '', d.hashtagsText), hashtagsText: '' })}>pasarlos al copy</button>)</label>
                    <input className="input" value={d.hashtagsText ?? ''} onChange={(e) => set({ hashtagsText: e.target.value })} placeholder="#onda #castellon…" />
                  </>
                )}
                <label className="ps2-lab">Primer comentario</label>
                <input className="input" value={d.firstComment ?? ''} onChange={(e) => set({ firstComment: e.target.value })} placeholder="Por ejemplo, para dejar aquí los hashtags" />
                <label className="ps2-lab">Colaboradores {igT === 'TRIAL' ? '(no en reels de prueba)' : '(hasta 5)'}</label>
                <input className="input" value={d.collaborators ?? ''} disabled={igT === 'TRIAL'} onChange={(e) => set({ collaborators: e.target.value })} placeholder="@cuenta @otracuenta" />
              </div>
            )}

            <div className="ps2-card">
              <h4>Se terminan con el aviso al móvil <small>Instagram no deja enviarlos desde fuera</small></h4>
              <div className="ps2-opt-row"><Music2 /><span>Lleva canción<small>Recordatorio: a la hora os avisa la app de Metricool, abrís Instagram con todo preparado y la añadís.</small></span><button className={`ps2-tog${d.music ? ' on' : ''}`} onClick={() => set({ music: !d.music })} aria-label="Lleva canción" /></div>
              {!story && (
                <>
                  <input className="input" value={d.location ?? ''} onChange={(e) => set({ location: e.target.value })} placeholder="Ubicación (opcional)…" />
                  <input className="input" value={d.userTags ?? ''} onChange={(e) => set({ userTags: e.target.value })} placeholder="Etiquetar personas en las fotos: @cuenta… (opcional)" />
                  <div className="ps2-opt-row"><span>Contenido generado por IA</span><button className={`ps2-tog${d.aiLabel ? ' on' : ''}`} onClick={() => set({ aiLabel: !d.aiLabel })} aria-label="Contenido generado por IA" /></div>
                  <div className="ps2-opt-row"><span>Colaboración pagada<small>Si una marca os paga por esta publicación</small></span><button className={`ps2-tog${d.paid ? ' on' : ''}`} onClick={() => set({ paid: !d.paid })} aria-label="Colaboración pagada" /></div>
                </>
              )}
              {willManual ? <p className="ps2-note">Irá <b>con aviso al móvil</b>: necesitáis la app de Metricool con las notificaciones activadas. Lo demás queda puesto.</p> : <p className="ps2-note okn">Nada de esto: se publica sola.</p>}
            </div>
          </div>

          <div className="ps2-col">
            <div className="ps2-card">
              <h4>Cuándo</h4>
              <span className="ps2-lab">Día · ★ = el siguiente de {client.name}</span>
              <div className="up-chips">
                {dates.map((x) => <button key={x} className={`chip-btn${curDate === x ? ' on' : ''}`} onClick={() => setWhen(x, curTime)}>{fmtShort(x)}{x === t.date ? ' ★' : ''}</button>)}
                <input className="input ps2-date" type="date" min={today} value={curDate} onChange={(e) => e.target.value && setWhen(e.target.value, curTime)} />
              </div>
              <span className="ps2-lab">Hora{customTime ? ` · se publicará a las ${curTime} (personalizada)` : ` · se publicará a las ${curTime}`}{story && files.length > 1 ? ` · las ${files.length} historias, un minuto entre cada una` : ''}</span>
              <div className="up-chips">
                <button className={`chip-btn${!customTime ? ' on' : ''}`} onClick={() => set({ scheduledAt: d.scheduledAt && d.scheduledAt.slice(0, 10) !== w.defDate ? `${d.scheduledAt.slice(0, 10)}T${w.defTime}` : undefined })}>{w.defTime} ★ {story ? 'la de siempre' : w.star ? 'la mejor' : 'la de siempre'}</button>
                <label className={`ps2-custom${customTime ? ' on' : ''}`}>
                  <span>{customTime ? 'Tu hora' : 'Otra hora'}</span>
                  <input className="input ps2-date" type="time" value={curTime} onChange={(e) => e.target.value && setWhen(curDate, e.target.value)} />
                </label>
              </div>
            </div>
            <div className="ps2-card">
              <h4>Opciones</h4>
              <div className="ps2-opt-row"><span>Publicar sola<small>Si lo apagáis, os avisa el móvil y la publicáis vosotros</small></span><button className={`ps2-tog${d.autoPublish !== false && !willManual ? ' on' : ''}`} disabled={willManual} onClick={() => set({ autoPublish: d.autoPublish === false })} aria-label="Publicar sola" /></div>
              {reel && <div className="ps2-opt-row"><span>Mostrar el reel también en el feed</span><button className={`ps2-tog${d.showReelOnFeed !== false ? ' on' : ''}`} onClick={() => set({ showReelOnFeed: d.showReelOnFeed === false })} aria-label="Reel en el feed" /></div>}
              <input className="input" value={d.internalNote ?? ''} onChange={(e) => set({ internalNote: e.target.value })} placeholder="Nota interna (solo para vosotros)…" />
            </div>
            <div className="ps2-card">
              <h4>Así se verá</h4>
              <div className="ps2-ig">
                <div className="ps2-ig-h"><span className={`dot-sw sw-${client.swatch}`} />{handle}</div>
                <div className={`ps2-ig-img${story ? ' story' : ''}`}>{files[0]?.thumb ? <img src={files[0].thumb} alt="" /> : <Film />}{files.length > 1 && <span className="ps2-ig-dots">{files.map((_, i) => <i key={i} className={i ? '' : 'on'} />)}</span>}</div>
                {d.music && <div className="ps2-ig-m">♪ Canción (se añade con el aviso)</div>}
                {!story && <div className="ps2-ig-t"><b>{handle}</b> {d.copy || <span className="muted">Sin copy todavía</span>}{d.hashtagsText ? `\n\n${d.hashtagsText}` : ''}</div>}
              </div>
            </div>
            {card.mcChanged && (
              <div className="ps2-card">
                <p className="ps2-note bad"><TriangleAlert />Después de programarla se ha cambiado aquí: {card.mcChanged.what.join(', ')}. En Metricool sigue la versión anterior.</p>
                <button className="btn sm" onClick={() => api.patchPost(t.id, { mcChanged: undefined })}><Check />Ya lo he cambiado en Metricool</button>
              </div>
            )}
            {(check.block.length > 0 || check.info.some((x) => !(d.copy?.trim() && /copy/i.test(x))) || result) && (
              <div className="ps2-card">
                {check.block.map((x) => <p key={x} className="ps2-note bad"><TriangleAlert />{x}</p>)}
                {check.info.filter((x) => !(d.copy?.trim() && /copy/i.test(x))).map((x) => <p key={x} className="ps2-note">{x}</p>)}
                {result && <p className={`ps2-note ${result.ok ? 'okn' : 'bad'}`}>{result.ok ? <Check /> : <TriangleAlert />}{result.msg}</p>}
              </div>
            )}
          </div>
        </div>
        <div className="ps2-f">
          <button className="btn ghost" onClick={shut}>Cerrar</button>
          <button className="btn" disabled={!dirty} onClick={save}>Guardar</button>
          <button className="btn primary" disabled={busy || check.block.length > 0 || !!card.metricool?.ok} onClick={() => { save(); setTimeout(onSchedule, 60); }}>
            {busy ? <Loader2 className="spin" /> : <CalendarCheck />}{card.metricool?.ok ? 'Ya en Metricool' : live ? 'Programar esta' : 'Guardar en la ficha'}
          </button>
        </div>
      </div>
    </div>
  );
}

function Viewer({ it, onClose, onRemove }: { it: Item; onClose: () => void; onRemove: () => void }) {
  const [local] = useState(() => (it.file ? URL.createObjectURL(it.file) : undefined));
  const remote = useMedia(local ? undefined : it.ref);
  useEffect(() => () => {
    if (local) URL.revokeObjectURL(local);
  }, [local]);
  const url = local ?? remote;
  return (
    <div className="up-view" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()}>
        {it.video && url ? <video src={url} controls autoPlay muted playsInline /> : <img src={url ?? it.thumb} alt="" />}
        <div className="up-view-b">
          <button className="btn sm ghost" onClick={() => { onRemove(); onClose(); }}><Trash2 />Quitar</button>
          <button className="btn sm" onClick={onClose}><X />Cerrar</button>
        </div>
      </div>
    </div>
  );
}
