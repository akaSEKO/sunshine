// «Nueva publicación», como en la app de Metricool: fecha y hora, redes, tipo de contenido, texto,
// multimedia, más opciones, errores, configuración global y de Instagram, y notas. Programa de verdad
// en Metricool (o lo guarda en la ficha si la marca aún no está en Metricool).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Clock, Copy as CopyIcon, FileText, Film, ImagePlus, Loader2, MoreHorizontal, Settings2, Sparkles, Trash2, TriangleAlert, X } from 'lucide-react';
import type { AppState, Client, PostCard, Task } from '../domain/types';
import { useStore } from '../store/store';
import { toast } from './ui';
import { loadMediaLimits, MAX_MB, uploadMedia, useMedia } from '../lib/media';
import { apiFetch } from '../lib/notify';
import { cloudEnabled } from '../lib/supabase';
import { marksOf, toggleMark } from '../lib/marks';
import { addDays, fmtShort, weekday } from '../domain/dates';
import { isPiece } from '../domain/selectors';
import { openCopys } from './CopySheet';
import { ui } from '../lib/uisound';
import { syncMcBrands } from '../lib/mcBrands';
import { deletedMsg, deleteFromMetricool, forgetScheduled } from '../lib/mcDelete';

export type IgType = 'POST' | 'REEL' | 'STORY' | 'TRIAL';
export interface ComposerOpts {
  clientId?: string;
  taskId?: string;
  date?: string;
  type?: 'POST' | 'REEL' | 'STORY';
  copy?: string;
  onDone?: (ok: boolean) => void;
}

let opener: ((o: ComposerOpts) => void) | null = null;
export const openComposer = (o: ComposerOpts = {}) => opener?.(o);

export function ComposerHost() {
  const [o, setO] = useState<ComposerOpts | null>(null);
  useEffect(() => {
    opener = (x) => setO(x);
    return () => { opener = null; };
  }, []);
  return o ? <Composer key={JSON.stringify(o)} opts={o} onClose={(ok) => { o.onDone?.(ok); setO(null); }} /> : null;
}

const pad = (n: number) => String(n).padStart(2, '0');
const TYPE_L: Record<IgType, string> = { POST: 'Post', REEL: 'Reel', STORY: 'Historia', TRIAL: 'Reel de prueba' };
const isVid = (s: string) => /^data:video|\.(mp4|mov|m4v|webm)(\?|$)/i.test(s);
const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const plusMinutes = (at: string, k: number) => {
  const [h, m] = at.slice(11, 16).split(':').map(Number);
  const t = Math.min(23 * 60 + 59, h * 60 + m + k);
  return `${at.slice(0, 11)}${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
};
const nowHM = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

/** Publicaciones de Sunshine de esa marca que aún no están en Metricool (para enlazar). */
export function openPieces(state: AppState, today: string, clientId: string): Task[] {
  return Object.values(state.tasks)
    .filter((t) => isPiece(t) && t.clientId === clientId && t.date >= today && t.status === 'pendiente' && t.prep !== 'programada' && !state.posts[t.id]?.metricool?.ok)
    .sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')));
}

function defaultTime(t: Task | undefined, type: IgType, card?: PostCard) {
  if (card?.scheduledAt) return card.scheduledAt.slice(11, 16);
  if (t?.time) return t.timeMode === 'antes' ? `${pad(Math.max(0, Number(t.time.slice(0, 2)) - 1))}:${t.time.slice(3, 5)}` : t.time;
  return type === 'STORY' ? '12:00' : '13:30';
}

interface Media { key: string; ref?: string; file?: File; url?: string; video: boolean; st: 'ok' | 'subiendo' | 'error' | 'grande' | 'heic' }

function Thumb({ m, onRemove, onLeft }: { m: Media; onRemove: () => void; onLeft?: () => void }) {
  const remote = useMedia(m.ref && !m.url ? m.ref : undefined);
  const src = m.url ?? remote;
  return (
    <div className={`mcx-th${m.st !== 'ok' ? ` ${m.st}` : ''}`}>
      {src && (m.video ? <video src={src} muted playsInline preload="metadata" /> : <img src={src} alt="" />)}
      {m.video && <span className="mcx-th-v"><Film /></span>}
      {m.st === 'subiendo' && <span className="mcx-th-st"><Loader2 className="spin" /></span>}
      {(m.st === 'error' || m.st === 'grande' || m.st === 'heic') && <span className="mcx-th-st bad"><TriangleAlert /></span>}
      <button type="button" className="mcx-th-x" aria-label="Quitar" onClick={onRemove}><X /></button>
      {onLeft && <button type="button" className="mcx-th-l" aria-label="Mover a la izquierda" onClick={onLeft}>‹</button>}
    </div>
  );
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={`mcx-sw${on ? ' on' : ''}`} onClick={() => { ui('tap'); onChange(!on); }}>
      <i />
    </button>
  );
}

/** Hoja de abajo con opciones (como el menú de iOS de Metricool). */
function ActionSheet({ title, items, onClose }: { title: string; items: { l: string; on: () => void; off?: boolean }[]; onClose: () => void }) {
  return (
    <div className="mcx-as" onClick={onClose}>
      <div className="mcx-as-in" onClick={(e) => e.stopPropagation()}>
        <div className="mcx-as-g">
          <p>{title}</p>
          {items.map((x) => <button key={x.l} type="button" disabled={x.off} onClick={() => { onClose(); x.on(); }}>{x.l}</button>)}
        </div>
        <button type="button" className="mcx-as-c" onClick={onClose}>Cancelar</button>
      </div>
    </div>
  );
}

function Composer({ opts, onClose }: { opts: ComposerOpts; onClose: (ok: boolean) => void }) {
  const { state, api, today } = useStore();
  const clients = state.clients.filter((c) => !c.archived);
  const first = opts.taskId ? state.tasks[opts.taskId] : undefined;
  const [clientId, setClientId] = useState(opts.clientId ?? first?.clientId ?? clients[0]?.id ?? '');
  const client: Client | undefined = clients.find((c) => c.id === clientId);
  const pieces = useMemo(() => openPieces(state, today, clientId), [state, today, clientId]);
  const [taskId, setTaskId] = useState<string | undefined>(() => opts.taskId ?? (opts.clientId ? pieces.find((p) => !opts.date || p.date === opts.date)?.id : undefined));
  const task = taskId ? state.tasks[taskId] : undefined;
  const card = taskId ? state.posts[taskId] : undefined;

  const init = useMemo(() => {
    const c = card;
    const t = task;
    const type: IgType = (c?.igType as IgType) ?? (opts.type ?? (t?.kind === 'story' ? 'STORY' : c?.pubType === 'REEL' || c?.format === 'Reel' ? 'REEL' : 'POST'));
    let date = opts.date ?? c?.scheduledAt?.slice(0, 10) ?? t?.date ?? today;
    if (date < today) date = today;
    let time = defaultTime(t, type, c);
    if (date === today && time <= nowHM()) {
      const d = new Date(Date.now() + 20 * 60000);
      time = `${pad(d.getHours())}:${pad((Math.ceil(d.getMinutes() / 5) * 5) % 60)}`;
    }
    const text = opts.copy ?? [c?.copy?.trim(), c?.hashtagsText?.trim()].filter(Boolean).join('\n\n');
    const media: Media[] = (c?.media?.length ? c.media : c?.image ? [c.image] : []).map((ref, i) => ({ key: `r${i}-${ref.slice(-12)}`, ref, video: isVid(ref), st: 'ok' as const }));
    return { type, date, time, text, media };
  }, [taskId]); // eslint-disable-line react-hooks/exhaustive-deps

  const [type, setType] = useState<IgType>(init.type);
  const [date, setDate] = useState(init.date);
  const [time, setTime] = useState(init.time);
  const [text, setText] = useState(init.text);
  const [media, setMedia] = useState<Media[]>(init.media);
  const [nets, setNets] = useState<('instagram' | 'facebook')[]>(() => (card?.networks?.filter((n) => n !== 'tiktok') as ('instagram' | 'facebook')[] | undefined) ?? ['instagram', 'facebook']);
  const [autoPublish, setAutoPublish] = useState(card?.autoPublish !== false);
  const [firstComment, setFirstComment] = useState(card?.firstComment ?? '');
  const [showFirst, setShowFirst] = useState(!!card?.firstComment);
  const [collab, setCollab] = useState(card?.collaborators ?? '');
  const [showCollab, setShowCollab] = useState(!!card?.collaborators);
  const [aiLabel, setAiLabel] = useState(!!card?.aiLabel);
  const [feed, setFeed] = useState(card?.showReelOnFeed !== false);
  const [note, setNote] = useState(card?.internalNote ?? '');
  const [open, setOpen] = useState<{ content: boolean; errors: boolean; global: boolean; ig: boolean; note: boolean }>({ content: true, errors: true, global: false, ig: false, note: false });
  const [sheet, setSheet] = useState<'' | 'media' | 'more' | 'type' | 'date' | 'piece' | 'brand' | 'saved'>('');
  const [busy, setBusy] = useState('');
  const [mcError, setMcError] = useState('');
  const [best, setBest] = useState<string | null>(null);
  const [live, setLive] = useState<boolean | null>(null);
  const imgIn = useRef<HTMLInputElement>(null);
  const vidIn = useRef<HTMLInputElement>(null);
  const dirty = useRef(false);

  // Al cambiar de publicación enlazada, se carga lo suyo
  useEffect(() => {
    setType(init.type); setDate(init.date); setTime(init.time); setText(init.text); setMedia(init.media);
    setMcError('');
  }, [init]);
  useEffect(() => { void loadMediaLimits(); void syncMcBrands(state, api.updateClient); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!cloudEnabled) return setLive(false);
    apiFetch('/api/metricool/status', undefined, 'GET').then(async (r) => { const j = r?.ok ? await r.json() : null; setLive(!!(j?.api || j?.mcp)); }).catch(() => setLive(false));
  }, []);
  // Mejor hora según Metricool para ese día
  useEffect(() => {
    setBest(null);
    if (!cloudEnabled || !client?.metricoolBlogId) return;
    let alive = true;
    apiFetch('/api/metricool/besttime', { blogId: client.metricoolBlogId, date }).then((r) => r?.json()).then((j) => alive && setBest(j?.hour ?? null)).catch(() => undefined);
    return () => { alive = false; };
  }, [client?.metricoolBlogId, date]);
  // Bloquea el fondo mientras está abierto; Escape cierra
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !sheet) close(); };
    window.addEventListener('keydown', k);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', k); };
  });

  const close = (ok = false) => {
    if (!ok && dirty.current && !confirm('¿Salir sin programar? Lo escrito se pierde.')) return;
    media.forEach((m) => m.url && m.file && URL.revokeObjectURL(m.url));
    onClose(ok);
  };
  const touch = () => { dirty.current = true; };

  const add = (list: FileList | null) => {
    if (!list?.length) return;
    touch();
    const add: Media[] = [...list].map((file, i) => {
      const heic = /heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name);
      const video = file.type.startsWith('video/') || /\.(mov|mp4|m4v)$/i.test(file.name);
      const big = file.size > MAX_MB * 1024 * 1024;
      return { key: `f${Date.now()}-${i}`, file, url: heic ? undefined : URL.createObjectURL(file), video, st: heic ? 'heic' : big ? 'grande' : 'subiendo' };
    });
    setMedia((m) => [...m, ...add]);
    // Se suben ya, mientras se escribe el texto
    for (const m of add) {
      if (m.st !== 'subiendo') continue;
      uploadMedia(m.file!, 2160, true)
        .then((ref) => setMedia((l) => l.map((x) => (x.key === m.key ? { ...x, ref, st: 'ok' } : x))))
        .catch(() => setMedia((l) => l.map((x) => (x.key === m.key ? { ...x, st: 'error' } : x))));
    }
  };

  const at = `${date}T${time}`;
  const errors: string[] = [];
  const warns: string[] = [];
  if (!client) errors.push('Elige la marca');
  if (!media.length) errors.push(type === 'REEL' || type === 'TRIAL' ? 'Falta el vídeo del reel' : 'Falta al menos una foto o un vídeo');
  if (media.some((m) => m.st === 'subiendo')) errors.push('Esperad a que terminen de subirse los archivos');
  if (media.some((m) => m.st === 'error')) errors.push('Un archivo no se ha podido subir: quitadlo y volved a añadirlo');
  if (media.some((m) => m.st === 'grande')) errors.push(`Un archivo pasa de ${MAX_MB} MB: exportadlo más ligero`);
  if (media.some((m) => m.st === 'heic')) errors.push('Hay una foto en HEIC: Instagram no la acepta (iPhone: Ajustes → Cámara → Formatos → Más compatible)');
  if ((type === 'REEL' || type === 'TRIAL') && (media.length > 1 || (media[0] && !media[0].video))) errors.push('Un reel lleva un solo vídeo');
  if (type === 'POST' && media.length > 10) errors.push('Máximo 10 en un carrusel');
  if (type === 'STORY' && media.length > 10) errors.push('Máximo 10 historias seguidas');
  if (!nets.length) errors.push('Elige Instagram o Facebook');
  if (text.length > 2200) errors.push('El texto pasa de 2.200 caracteres');
  if (at < `${today}T${nowHM()}`) errors.push('La fecha ya ha pasado');
  if (type !== 'STORY' && !text.trim()) warns.push('Sin texto: irá como borrador a Metricool');
  if (client && !client.metricoolBlogId) warns.push(`${client.name} no está en Metricool: se guarda en Sunshine y lo subís a mano`);
  if (live === false && client?.metricoolBlogId) warns.push('Metricool no está conectado (Ajustes → Conexiones): se guarda en Sunshine');
  if (card?.metricool?.ok) warns.push(`Ya está en Metricool (${fmtShort(card.metricool.when?.slice(0, 10) ?? today)}): si la programáis otra vez, saldrá dos veces`);
  if (mcError) errors.push(`Metricool: ${mcError}`);

  const toMetricool = !!(client?.metricoolBlogId && live);
  const refs = media.map((m) => m.ref).filter(Boolean) as string[];

  const go = async () => {
    if (!client || errors.filter((e) => !e.startsWith('Metricool:')).length) return;
    setMcError('');
    const story = type === 'STORY';
    const draft = !story && !text.trim();
    const base: Partial<PostCard> = {
      media: refs, image: media.find((m) => !m.video)?.ref ?? card?.image, pubType: type === 'TRIAL' ? 'REEL' : type, igType: type,
      networks: nets, copy: text.trim() || undefined, hashtagsText: undefined, scheduledAt: at, firstComment: firstComment.trim() || undefined,
      collaborators: collab.trim() || undefined, aiLabel: aiLabel || undefined, showReelOnFeed: feed, internalNote: note.trim() || undefined, autoPublish,
    };
    const pid = taskId;
    if (!toMetricool) {
      if (pid) api.patchPost(pid, base);
      toast(pid ? 'Guardado en la publicación de Sunshine' : 'Enlazadla a una publicación de Sunshine para guardarla');
      if (pid) onClose(true);
      return;
    }
    setBusy('Programando en Metricool…');
    try {
      const parts = story ? refs.map((m, k) => ({ media: [m], at: plusMinutes(at, k) })) : [{ media: refs, at }];
      let lastId = '';
      for (let k = 0; k < parts.length; k++) {
        const r = await apiFetch('/api/metricool/schedule', {
          blogId: client.metricoolBlogId, networks: nets, type, fbType: type === 'TRIAL' ? 'REEL' : type, text: story ? '' : text.trim(), media: parts[k].media, dateTime: parts[k].at,
          collaborators: type === 'TRIAL' ? [] : collab.split(/[\s,]+/).filter(Boolean), showReelOnFeed: feed, firstComment: firstComment.trim() || undefined,
          autoPublish, draft, aiGenerated: aiLabel,
        });
        if (!r) throw new Error('Inicia sesión para programar.');
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error((parts.length > 1 ? `Historia ${k + 1} de ${parts.length}: ` : '') + (j.error ?? `Error ${r.status}`));
        lastId = j.id ?? lastId;
      }
      if (pid) {
        api.patchPost(pid, { ...base, mcChanged: undefined, metricool: { at: new Date().toISOString(), by: state.currentUser, ok: true, id: lastId || 'ok', when: at } });
        const t = state.tasks[pid];
        if (t && !draft && !marksOf(t).programado) toggleMark(api, state, t, 'programado', true);
      }
      if (!story && text.trim()) {
        const prev = (client.lastCopies ?? []).filter((x) => x.text !== text.trim());
        api.updateClient(client.id, { lastCopies: [{ at: new Date().toISOString(), text: text.trim() }, ...prev].slice(0, 30) });
      }
      ui('pick');
      toast(draft ? 'Borrador en Metricool (sin texto)' : `Programado · ${fmtShort(date)} ${time}`);
      onClose(true);
    } catch (e) {
      setMcError((e as Error).message);
      setOpen((o) => ({ ...o, errors: true }));
      toast('No se ha programado: mirad el motivo en «errores».');
    } finally {
      setBusy('');
    }
  };

  const [y, mo, d] = date.split('-').map(Number);
  const presets = [
    { l: 'Hoy', d: today },
    { l: 'Mañana', d: addDays(today, 1) },
    { l: 'Pasado mañana', d: addDays(today, 2) },
    { l: 'Dentro de 1 semana', d: addDays(today, 7) },
    { l: 'Dentro de 1 mes', d: (() => { const x = new Date(`${today}T12:00`); x.setMonth(x.getMonth() + 1); return x.toISOString().slice(0, 10); })() },
  ];
  const nErr = errors.length;

  return (
    <div className="mcx mcx-sheet" role="dialog" aria-label="Nueva publicación">
      <div className="mcx-nav">
        <button type="button" className="mcx-link" onClick={() => close()}>Cancelar</button>
        <b>{card?.metricool?.ok ? 'Publicación' : 'Nueva publicación'}</b>
        <button type="button" className="mcx-link strong" disabled={!!busy || nErr > 0 || (!toMetricool && !taskId)} onClick={() => void go()}>
          {busy ? <Loader2 className="spin" /> : toMetricool ? 'Programar' : 'Guardar'}
        </button>
      </div>
      <div className="mcx-body">
        <div className="mcx-top">
          <button type="button" className="mcx-chip" onClick={() => setSheet('date')}><Clock />{d} {MESES[mo - 1]} {y} {time}</button>
          <div className="mcx-nets">
            <button type="button" aria-pressed={nets.includes('facebook')} className="fb" title="Facebook" onClick={() => { touch(); setNets((n) => (n.includes('facebook') ? n.filter((x) => x !== 'facebook') : [...n, 'facebook'])); }}>f</button>
            <button type="button" aria-pressed={nets.includes('instagram')} className="ig" title="Instagram" onClick={() => { touch(); setNets((n) => (n.includes('instagram') ? n.filter((x) => x !== 'instagram') : [...n, 'instagram'])); }}><span /></button>
          </div>
        </div>

        <div className="mcx-group">
          <button type="button" className="mcx-row" onClick={() => setSheet('brand')}>
            <span className={`dot-sw sw-${client?.swatch ?? 'mint'}`} /><span className="l">Marca</span><span className="v">{client?.name ?? 'Elegir'}</span><ChevronRight />
          </button>
          <button type="button" className="mcx-row" onClick={() => setSheet('piece')}>
            <FileText /><span className="l">Publicación de Sunshine</span>
            <span className="v">{task ? `${task.kind === 'story' ? 'Story' : 'Post'} · ${DIAS[weekday(task.date)]} ${fmtShort(task.date).replace(/^\S+\s/, '')}` : 'Ninguna'}</span><ChevronRight />
          </button>
        </div>

        <Section title="Contenido de la publicación" open={open.content} onToggle={() => setOpen((o) => ({ ...o, content: !o.content }))}>
          <div className="mcx-group">
            <button type="button" className="mcx-row" onClick={() => setSheet('type')}>
              <span className="ig-dot" /><span className="l">Tipo de contenido</span><span className="v">{TYPE_L[type]}</span>
            </button>
            <div className="mcx-text">
              <textarea value={text} onChange={(e) => { touch(); setText(e.target.value); }} placeholder={type === 'STORY' ? 'Las historias no llevan texto' : 'Escribe aquí…'} disabled={type === 'STORY'} rows={6} />
              <span className={`mcx-count${text.length > 2200 ? ' bad' : ''}`}>{text.length} / 2200</span>
            </div>
            {media.length > 0 && (
              <div className="mcx-media">
                {media.map((m, i) => (
                  <Thumb key={m.key} m={m}
                    onRemove={() => { touch(); setMedia((l) => l.filter((x) => x.key !== m.key)); }}
                    onLeft={i > 0 ? () => setMedia((l) => { const n = [...l]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; }) : undefined} />
                ))}
              </div>
            )}
            <button type="button" className="mcx-row link" onClick={() => setSheet('media')}><ImagePlus /><span className="l">Añadir multimedia</span></button>
            <button type="button" className="mcx-row link" onClick={() => setSheet('more')}><MoreHorizontal /><span className="l">Más opciones</span></button>
            {showFirst && (
              <div className="mcx-field">
                <label>Primer comentario</label>
                <textarea rows={2} value={firstComment} onChange={(e) => { touch(); setFirstComment(e.target.value); }} placeholder="Hashtags o un comentario que sale el primero" />
              </div>
            )}
          </div>
        </Section>

        {(nErr > 0 || warns.length > 0) && (
          <Section title={nErr ? `${nErr} ${nErr === 1 ? 'error' : 'errores'}` : `${warns.length} ${warns.length === 1 ? 'aviso' : 'avisos'}`} icon={<TriangleAlert className={nErr ? 'bad' : 'warn'} />} open={open.errors} onToggle={() => setOpen((o) => ({ ...o, errors: !o.errors }))}>
            <div className="mcx-group mcx-errs">
              {errors.map((e) => <p key={e} className="bad">{e}</p>)}
              {warns.map((e) => <p key={e} className="warn">{e}</p>)}
            </div>
          </Section>
        )}

        <Section title="Configuración global" icon={<Settings2 />} open={open.global} onToggle={() => setOpen((o) => ({ ...o, global: !o.global }))}>
          <div className="mcx-group">
            <div className="mcx-row">
              <span className="l">Auto publicar</span>
              <Toggle on={autoPublish} onChange={(v) => { touch(); setAutoPublish(v); }} label="Auto publicar" />
            </div>
            <p className="mcx-help">* Se publica sola en el feed, reels e historias. Si lo quitáis, Metricool os avisa al móvil para publicarla vosotros (por ejemplo, para ponerle una canción).</p>
          </div>
        </Section>

        <Section title="Configuración de Instagram" icon={<span className="ig-dot" />} open={open.ig} onToggle={() => setOpen((o) => ({ ...o, ig: !o.ig }))}>
          <div className="mcx-group">
            {type !== 'TRIAL' && (
              showCollab ? (
                <div className="mcx-field"><label>Colaboradores</label><input value={collab} onChange={(e) => { touch(); setCollab(e.target.value); }} placeholder="@usuario, @otro" /></div>
              ) : (
                <button type="button" className="mcx-row" onClick={() => setShowCollab(true)}><span className="l">Añadir colaborador</span></button>
              )
            )}
            {(type === 'REEL' || type === 'TRIAL') && (
              <div className="mcx-row"><span className="l">Mostrar el reel en el feed</span><Toggle on={feed} onChange={(v) => { touch(); setFeed(v); }} label="Mostrar en el feed" /></div>
            )}
            <div className="mcx-row"><span className="l">Contenido generado por IA</span><Toggle on={aiLabel} onChange={(v) => { touch(); setAiLabel(v); }} label="Contenido generado por IA" /></div>
            <p className="mcx-help">Marca este contenido como generado por IA al publicarlo en Instagram.</p>
          </div>
        </Section>

        <Section title="Notas" icon={<FileText />} open={open.note} onToggle={() => setOpen((o) => ({ ...o, note: !o.note }))}>
          <div className="mcx-group">
            <div className="mcx-field"><textarea rows={3} value={note} onChange={(e) => { touch(); setNote(e.target.value); }} placeholder="Solo para vosotros (no se publica)" /></div>
          </div>
        </Section>

        {busy && <p className="mcx-busy"><Loader2 className="spin" />{busy}</p>}
        {card?.metricool?.ok && client?.metricoolBlogId && (
          <button type="button" className="mcx-cta danger" disabled={!!busy} onClick={async () => {
            const when = card.metricool!.when ?? card.scheduledAt ?? '';
            if (!when) return toast('No sé a qué hora estaba programada.');
            if (!cloudEnabled) return toast('En la vista previa no se borra.');
            if (!confirm(`¿Borrar de Metricool esta publicación de ${client.name} (${fmtShort(when.slice(0, 10))} a las ${when.slice(11, 16)})? No se puede deshacer.`)) return;
            setBusy('Borrando de Metricool…');
            try {
              const mode = await deleteFromMetricool(client, when, card.metricool!.id);
              forgetScheduled(api, state, client.id, when, card.metricool!.id);
              ui('pick');
              toast(deletedMsg(mode));
              onClose(true);
            } catch (e) {
              toast(`No se ha borrado: ${(e as Error).message}`);
            } finally {
              setBusy('');
            }
          }}><Trash2 />Borrar de Metricool</button>
        )}
        <button type="button" className="mcx-cta" disabled={!!busy || nErr > 0 || (!toMetricool && !taskId)} onClick={() => void go()}>
          {busy ? <Loader2 className="spin" /> : <Check />}
          {toMetricool ? `Programar · ${DIAS[weekday(date)]} ${d} ${MESES[mo - 1].toLowerCase()} a las ${time}` : 'Guardar en Sunshine'}
        </button>
      </div>

      <input ref={imgIn} type="file" accept="image/*" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
      <input ref={vidIn} type="file" accept="video/*" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} />

      {sheet === 'media' && (
        <ActionSheet title="Añadir multimedia" onClose={() => setSheet('')} items={[
          { l: 'Añadir imágenes', on: () => imgIn.current?.click() },
          { l: 'Añadir vídeos', on: () => vidIn.current?.click() },
        ]} />
      )}
      {sheet === 'more' && (
        <ActionSheet title="Más opciones" onClose={() => setSheet('')} items={[
          { l: 'Añadir primer comentario', on: () => setShowFirst(true) },
          { l: 'Copys con Banano', on: () => { if (taskId) { api.patchPost(taskId, { copy: text.trim() || undefined }); openCopys(taskId); } }, off: !taskId },
          { l: 'Textos guardados', on: () => setSheet('saved'), off: !client?.lastCopies?.length },
        ]} />
      )}
      {sheet === 'type' && (
        <ActionSheet title="Tipo de contenido" onClose={() => setSheet('')} items={(['POST', 'REEL', 'STORY', 'TRIAL'] as IgType[]).map((x) => ({ l: `${TYPE_L[x]}${x === type ? ' ✓' : ''}`, on: () => { touch(); setType(x); } }))} />
      )}
      {sheet === 'brand' && (
        <ActionSheet title="Marca" onClose={() => setSheet('')} items={clients.map((c) => ({ l: `${c.name}${c.metricoolBlogId ? '' : ' (sin Metricool)'}${c.id === clientId ? ' ✓' : ''}`, on: () => { setClientId(c.id); setTaskId(undefined); } }))} />
      )}
      {sheet === 'piece' && (
        <ActionSheet title="Publicación de Sunshine" onClose={() => setSheet('')} items={[
          { l: `Ninguna (suelta)${!taskId ? ' ✓' : ''}`, on: () => setTaskId(undefined) },
          ...pieces.slice(0, 14).map((p) => ({ l: `${p.kind === 'story' ? 'Story' : 'Post'} · ${DIAS[weekday(p.date)]} ${fmtShort(p.date).replace(/^\S+\s/, '')}${p.time ? ` ${p.time}` : ''}${state.posts[p.id]?.title ? ` · ${state.posts[p.id]!.title}` : ''}${p.id === taskId ? ' ✓' : ''}`, on: () => setTaskId(p.id) })),
        ]} />
      )}
      {sheet === 'saved' && (
        <div className="mcx-as" onClick={() => setSheet('')}>
          <div className="mcx-as-in" onClick={(e) => e.stopPropagation()}>
            <div className="mcx-as-g mcx-saved">
              <p>Textos guardados de {client?.name}</p>
              {(client?.lastCopies ?? []).slice(0, 15).map((c) => (
                <button key={c.at + c.text.slice(0, 8)} type="button" onClick={() => { touch(); setText(c.text); setSheet(''); }}><CopyIcon />{c.text.slice(0, 140)}{c.text.length > 140 ? '…' : ''}</button>
              ))}
            </div>
            <button type="button" className="mcx-as-c" onClick={() => setSheet('')}>Cancelar</button>
          </div>
        </div>
      )}
      {sheet === 'date' && (
        <div className="mcx mcx-sheet mcx-date">
          <div className="mcx-nav">
            <button type="button" className="mcx-link" onClick={() => setSheet('')}>Cancelar</button>
            <b>Fecha y hora</b>
            <button type="button" className="mcx-link strong" onClick={() => { touch(); setSheet(''); }}>Aceptar</button>
          </div>
          <div className="mcx-body">
            <h4 className="mcx-h">Fecha y hora personalizadas</h4>
            <div className="mcx-group">
              <label className="mcx-row"><span className="l">Fecha</span><input type="date" min={today} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
              <label className="mcx-row"><span className="l">Hora</span><input type="time" value={time} onChange={(e) => e.target.value && setTime(e.target.value)} /></label>
              {best && best !== time && <button type="button" className="mcx-row link" onClick={() => setTime(best)}><Sparkles /><span className="l">Mejor hora según Metricool: {best}</span></button>}
              {task?.time && defaultTime(task, type) !== time && <button type="button" className="mcx-row link" onClick={() => setTime(defaultTime(task, type))}><Clock /><span className="l">La de siempre: {defaultTime(task, type)}</span></button>}
            </div>
            <h4 className="mcx-h">Fecha predefinida</h4>
            <div className="mcx-group">
              {presets.map((p) => (
                <button key={p.l} type="button" className="mcx-row" onClick={() => setDate(p.d)}>
                  <span className={`mcx-day${p.d === date ? ' on' : ''}`}>{DIAS[weekday(p.d)]}</span>
                  <span className={`l${p.l === 'Hoy' ? ' green' : ''}`}>{p.l}</span>
                  <span className="v">{fmtShort(p.d).replace(/^\S+\s/, '')}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Section({ title, icon, open, onToggle, children }: { title: string; icon?: React.ReactNode; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <section className="mcx-sec">
      <button type="button" className="mcx-sec-h" onClick={onToggle} aria-expanded={open}>
        {icon}<span>{title}</span><ChevronDown className={open ? 'up' : ''} />
      </button>
      {open && children}
    </section>
  );
}
