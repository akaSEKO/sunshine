import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CalendarCheck, ExternalLink, Hash, ImagePlus, Instagram, Loader2, Music2, Sparkles, X } from 'lucide-react';
import type { Client, PostCard, Task } from '../domain/types';
import { useStore } from '../store/store';
import { Field, Modal, Seg, toast } from './ui';
import { uploadMedia, useMedia } from '../lib/media';
import { apiFetch } from '../lib/notify';
import { cloudEnabled } from '../lib/supabase';
import { marksOf, toggleMark } from '../lib/marks';
import { quickCopies, quickHashtags } from '../lib/assistant';
import { plannerUrl } from '../lib/metricool';
import { addDays, fmtShort } from '../domain/dates';

export type PubType = 'POST' | 'REEL' | 'STORY';
export interface PublisherOpts {
  clientId?: string;
  taskId?: string;
  type?: PubType;
  copy?: string;
  onDone?: (ok: boolean) => void;
}

let opener: ((o: PublisherOpts) => void) | null = null;
export const openPublisher = (o: PublisherOpts) => opener?.(o);

export function PublisherHost() {
  const [o, setO] = useState<PublisherOpts | null>(null);
  useEffect(() => {
    opener = setO;
    return () => {
      opener = null;
    };
  }, []);
  if (!o) return null;
  return (
    <Publisher
      key={`${o.taskId}:${o.clientId}`}
      opts={o}
      onClose={(ok) => {
        setO(null);
        o.onDone?.(ok);
      }}
    />
  );
}

export const MAX_MB = 50;
export const isVideo = (ref: string) => /^data:video|\.(mp4|mov|m4v|webm)(\?|$)/i.test(ref);
const pad = (n: number) => String(n).padStart(2, '0');

/** Abre Canva (en el móvil se abre la app si está instalada). */
export function CanvaButtons({ client, only }: { client?: Client; only?: 'feed' | 'stories' }) {
  if (!client) return null;
  const links = [
    only !== 'stories' && client.canvaFeed && { l: `Canva · feed ${client.name}`, u: client.canvaFeed },
    only !== 'feed' && client.canvaStories && { l: `Canva · historias ${client.name}`, u: client.canvaStories },
  ].filter(Boolean) as { l: string; u: string }[];
  if (!links.length) return null;
  return (
    <>
      {links.map((x) => (
        <a key={x.u} className="btn sm canva" href={x.u} target="_blank" rel="noopener noreferrer"><ExternalLink />{x.l}</a>
      ))}
    </>
  );
}

let brandsCache: { blogId: string; name: string; instagram?: string }[] | null = null;
let apiKnown: boolean | null = null;

/** ¿Hay API de Metricool (plan con API)? Sin ella se programa a mano desde Metricool. */
export async function metricoolReady(): Promise<boolean> {
  if (brandsCache) return true;
  if (!cloudEnabled || apiKnown === false) return false;
  try {
    const r = await apiFetch('/api/metricool/brands', undefined, 'GET');
    const j = await r?.json().catch(() => null);
    if (r?.ok && j?.brands) {
      brandsCache = j.brands;
      return true;
    }
  } catch {
    /* sin conexión */
  }
  apiKnown = false;
  return false;
}

function Thumb({ src }: { src: string }) {
  const url = useMedia(src);
  if (!url) return <span className="media-loading" />;
  return isVideo(src) ? <video src={url} muted playsInline preload="metadata" /> : <img src={url} alt="" />;
}

function nextPiece(state: ReturnType<typeof useStore>['state'], today: string, clientId: string, type: PubType): Task | undefined {
  return Object.values(state.tasks)
    .filter((x) => x.clientId === clientId && x.action === 'subir' && (type === 'STORY' ? x.kind === 'story' : x.kind === 'post') && x.status === 'pendiente' && x.prep !== 'programada' && x.date >= today)
    .sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')))[0];
}

export function when(t: Task | undefined, type: PubType, today: string, card?: PostCard) {
  let date = t && t.date >= today ? t.date : today;
  let time = card?.scheduledAt?.slice(11, 16) ?? (t?.time ? (t.timeMode === 'antes' ? `${pad(Math.max(0, Number(t.time.slice(0, 2)) - 1))}:${t.time.slice(3, 5)}` : t.time) : type === 'STORY' ? '12:00' : '13:30');
  if (card?.scheduledAt && card.scheduledAt.slice(0, 10) >= today) date = card.scheduledAt.slice(0, 10);
  const now = new Date();
  const nowHM = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  if (date === today && time <= nowHM) {
    const d = new Date(now.getTime() + 20 * 60000);
    time = `${pad(d.getHours())}:${pad((Math.ceil(d.getMinutes() / 5) * 5) % 60)}`;
    if (d.getDate() !== now.getDate()) date = addDays(today, 1);
  }
  return { date, time };
}

function defaults(state: ReturnType<typeof useStore>['state'], today: string, o: PublisherOpts) {
  const t: Task | undefined = o.taskId ? state.tasks[o.taskId] : o.clientId ? nextPiece(state, today, o.clientId, o.type ?? 'POST') : undefined;
  const card: PostCard | undefined = t ? state.posts[t.id] : undefined;
  const type: PubType = o.type ?? (t?.kind === 'story' ? 'STORY' : card?.pubType ?? (card?.format === 'Reel' ? 'REEL' : 'POST'));
  const { date, time } = when(t, type, today, card);
  return {
    t, card, type, date, time,
    media: card?.media ?? (card?.image ? [card.image] : []),
    copy: o.copy ?? card?.copy ?? '',
    hashtags: card?.hashtagsText ?? '',
    collaborators: card?.collaborators ?? '',
    networks: card?.networks ?? (['instagram'] as ('instagram' | 'tiktok')[]),
    showReelOnFeed: card?.showReelOnFeed ?? true,
  };
}

function Publisher({ opts, onClose }: { opts: PublisherOpts; onClose: (ok: boolean) => void }) {
  const { state, api, today } = useStore();
  const [d0] = useState(() => defaults(state, today, opts));
  const [clientId, setClientId] = useState(opts.clientId ?? d0.t?.clientId ?? '');
  const client = state.clients.find((c) => c.id === clientId);
  const [type, setType] = useState<PubType>(d0.type);
  const [networks, setNetworks] = useState(d0.networks);
  const [media, setMedia] = useState<string[]>(d0.media);
  const [copy, setCopy] = useState(d0.copy);
  const [tags, setTags] = useState(d0.hashtags);
  const [tagsInComment, setTagsInComment] = useState(false);
  const [collab, setCollab] = useState(d0.collaborators);
  const [onFeed, setOnFeed] = useState(d0.showReelOnFeed);
  const [date, setDate] = useState(d0.date);
  const [time, setTime] = useState(d0.time);
  const [auto, setAuto] = useState(true);
  const [original, setOriginal] = useState(true);
  const [uploading, setUploading] = useState(0);
  const [busy, setBusy] = useState<'' | 'copy' | 'tags' | 'send'>('');
  const [brief, setBrief] = useState(d0.card?.idea ?? d0.card?.title ?? '');
  const [copyOpts, setCopyOpts] = useState<{ text: string; cta?: string }[]>([]);
  const [tagOpts, setTagOpts] = useState<{ label?: string; tags: string[] }[]>([]);
  const [brands, setBrands] = useState(brandsCache);
  const [error, setError] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const t = d0.t;

  // Pieza siguiente de este cliente si no venía ninguna (se recalcula al cambiar marca o tipo)
  const task: Task | undefined = opts.taskId ? t : client ? nextPiece(state, today, client.id, type) : undefined;
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (opts.taskId || touched) return;
    const w = when(task, type, today);
    setDate(w.date);
    setTime(w.time);
  }, [task?.id, type]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sin API de Metricool (plan Starter): modo manual → copiar el texto y abrir Metricool
  const [apiReady, setApiReady] = useState<boolean | null>(brandsCache ? true : apiKnown);
  const [returned, setReturned] = useState(false);
  useEffect(() => {
    if (brandsCache || !cloudEnabled) {
      if (!cloudEnabled) setApiReady(false);
      return;
    }
    apiFetch('/api/metricool/brands', undefined, 'GET')
      .then(async (r) => {
        const j = await r?.json().catch(() => null);
        if (r?.ok && j?.brands) {
          brandsCache = j.brands;
          setBrands(j.brands);
          setApiReady(true);
        } else {
          apiKnown = false;
          setApiReady(false);
        }
      })
      .catch(() => setApiReady(false));
  }, []);
  const manual = apiReady !== true;

  const tagList = tags.split(/\s+/).filter((x) => x.startsWith('#'));
  const toggleTag = (h: string) => setTags(tagList.includes(h) ? tagList.filter((x) => x !== h).join(' ') : [...tagList, h].join(' '));
  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const list = [...files];
    const big = list.find((f) => f.size > MAX_MB * 1024 * 1024);
    if (big) return toast(`«${big.name}» pesa más de ${MAX_MB} MB. Expórtalo más ligero o prográmalo desde Metricool.`);
    setUploading((n) => n + list.length);
    for (const f of list) {
      try {
        const ref = await uploadMedia(f, 2160, original || f.type.startsWith('video/'));
        setMedia((m) => [...m, ref]);
      } catch (e) {
        toast(`No se pudo subir ${f.name}`);
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };
  const move = (i: number, dir: -1 | 1) => {
    const m = [...media];
    const j = i + dir;
    if (j < 0 || j >= m.length) return;
    [m[i], m[j]] = [m[j], m[i]];
    setMedia(m);
  };

  const aiCopies = async () => {
    setBusy('copy');
    setError('');
    try {
      setCopyOpts(await quickCopies(state, today, clientId || undefined, brief, type));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  };
  const aiTags = async () => {
    setBusy('tags');
    setError('');
    try {
      setTagOpts(await quickHashtags(state, today, clientId || undefined, copy));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  };

  const story = type === 'STORY';
  const text = story ? '' : [copy.trim(), tagsInComment ? '' : tags.trim()].filter(Boolean).join('\n\n');
  const at = `${date}T${time}`;
  const past = new Date(at) <= new Date();
  const problems = [
    !client && 'Elige la marca',
    client && !client.metricoolBlogId && 'Asocia la marca de Metricool',
    !networks.length && 'Elige una red',
    (story || type === 'REEL') && !media.length && 'Añade el archivo',
    networks.includes('tiktok') && !media.some(isVideo) && 'TikTok necesita un vídeo',
    type === 'POST' && media.length > 10 && 'Máximo 10 archivos en un carrusel',
    past && 'La fecha ya ha pasado',
    uploading > 0 && 'Esperando a que terminen de subir los archivos',
  ].filter(Boolean) as string[];

  const remember = (ok: boolean, message?: string) => {
    const record = { at: new Date().toISOString(), by: state.currentUser, ok, message };
    if (task && task.kind === 'post') {
      const card = state.posts[task.id] ?? { id: task.id, state: 'Idea' as const };
      api.upsertPost({
        ...card, media, image: card.image ?? media.find((m) => !isVideo(m)), copy, hashtagsText: tags, collaborators: collab,
        pubType: type, networks, showReelOnFeed: onFeed, scheduledAt: at, metricool: record, ...(ok ? { state: 'Programado' as const } : {}),
      });
    }
  };

  const send = async (draft = false) => {
    if (!client) return;
    setBusy('send');
    setError('');
    try {
      const r = await apiFetch('/api/metricool/schedule', {
        blogId: client.metricoolBlogId, networks, type, text, media, dateTime: at,
        collaborators: collab.split(/[\s,]+/).filter(Boolean), showReelOnFeed: onFeed,
        firstComment: !story && tagsInComment && tags.trim() ? tags.trim() : undefined, autoPublish: auto, draft,
      });
      if (!r) throw new Error('Inicia sesión para programar.');
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? `Error ${r.status}`);
      remember(true);
      rememberCopy();
      if (task && !draft && !marksOf(task).programado) toggleMark(api, state, task, 'programado');
      toast(draft ? 'Guardado como borrador en Metricool' : `Programado en Metricool · ${fmtShort(date)} a las ${time}`);
      onClose(true);
    } catch (e) {
      const msg = (e as Error).message;
      setError(msg);
      remember(false, msg);
    } finally {
      setBusy('');
    }
  };

  const mcUrl = plannerUrl(client);

  // Memoria del ayudante: el copy de la marca se guarda en cuanto se usa
  const rememberCopy = () => {
    const txt = copy.trim();
    if (!client || story || !txt) return;
    const prev = (client.lastCopies ?? []).filter((x) => x.text !== txt);
    api.updateClient(client.id, { lastCopies: [{ at: new Date().toISOString(), text: txt }, ...prev].slice(0, 15) });
    if (task && task.kind === 'post') {
      const card = state.posts[task.id] ?? { id: task.id, state: 'Idea' as const };
      api.upsertPost({ ...card, copy, hashtagsText: tags, pubType: type });
    }
  };

  const openManual = async () => {
    rememberCopy();
    if (text) {
      try {
        await navigator.clipboard.writeText(text);
        toast('Texto copiado: pégalo en Metricool');
      } catch {
        /* sin permiso de portapapeles */
      }
    }
    window.open(mcUrl, '_blank', 'noopener');
    setReturned(true);
  };
  const confirmManual = () => {
    rememberCopy();
    if (task && task.kind === 'post') {
      const card = state.posts[task.id] ?? { id: task.id, state: 'Idea' as const };
      api.upsertPost({ ...card, copy, hashtagsText: tags, pubType: type, state: 'Programado' });
    }
    if (task && !marksOf(task).programado) toggleMark(api, state, task, 'programado');
    toast('Marcado como Programado');
    onClose(true);
  };

  return (
    <Modal
      wide
      title={manual ? 'Preparar y programar' : 'Programar en Metricool'}
      sub={task ? `${client?.name ?? ''} · ${task.title} · ${fmtShort(task.date)}` : client?.name}
      onClose={() => onClose(false)}
      footer={
        manual ? (
          returned ? (
            <>
              <span className="left" style={{ fontSize: 13, fontWeight: 600 }}>¿Ya está programado en Metricool?</span>
              <button className="btn" onClick={() => setReturned(false)}>Todavía no</button>
              <button className="btn primary" onClick={confirmManual}><CalendarCheck />Sí, marcar Programado</button>
            </>
          ) : (
            <>
              {task && <button className="btn ghost left" onClick={confirmManual}>Ya estaba programado</button>}
              <button className="btn primary" disabled={!client} onClick={openManual}><ExternalLink />{text ? 'Copiar texto y abrir Metricool' : 'Abrir Metricool'}</button>
            </>
          )
        ) : (
        <>
          <a className="btn ghost left" href={mcUrl} target="_blank" rel="noopener noreferrer"><ExternalLink />Abrir Metricool</a>
          <button className="btn" disabled={!!problems.length || !!busy} onClick={() => send(true)}>Borrador</button>
          <button className="btn primary" disabled={!!problems.length || !!busy} onClick={() => send(false)}>
            {busy === 'send' ? <Loader2 className="spin" /> : <CalendarCheck />}Programar
          </button>
        </>
        )
      }
    >
      <div className={`pub${manual ? ' manual' : ''}`}>
        <div className="form">
          <div className="row2">
            <Field label="Marca">
              <select className="select" value={clientId} onChange={(e) => setClientId(e.target.value)}>
                <option value="">Elige…</option>
                {state.clients.filter((c) => !c.archived).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <Field label="Tipo">
              <Seg value={type} onChange={setType} options={[{ v: 'POST', l: media.length > 1 ? 'Carrusel' : 'Post' }, { v: 'REEL', l: 'Reel' }, { v: 'STORY', l: 'Story' }]} />
            </Field>
          </div>
          {manual && (
            <p className="note" style={{ margin: 0 }}>
              Prepara aquí el copy y los hashtags. Al pulsar el botón se copian y se abre el planificador de Metricool{client?.metricoolBlogId ? ` de ${client.name}` : ' (elige la marca allí: aún no tiene su número en Ajustes)'}: pulsa «Crear publicación», pega, sube el archivo y programa. Al volver, márcalo como Programado.
            </p>
          )}
          {!manual && client && !client.metricoolBlogId && (
            <div className="callout">
              <b>Falta asociar {client.name} con su marca de Metricool.</b>
              {brands?.length ? (
                <select className="select" defaultValue="" onChange={(e) => e.target.value && api.updateClient(client.id, { metricoolBlogId: e.target.value })}>
                  <option value="">Elige la marca de Metricool…</option>
                  {brands.map((b) => <option key={b.blogId} value={b.blogId}>{b.name}{b.instagram ? ` · @${b.instagram}` : ''}</option>)}
                </select>
              ) : (
                <span className="muted"> Ponlo en Ajustes → Clientes ({cloudEnabled ? 'conecta Metricool para elegirla de una lista' : 'solo en la app real'}).</span>
              )}
            </div>
          )}

          {!manual && (<>
          <Field label="Redes">
            <div className="chips-row">
              <button className="chip-btn" aria-pressed={networks.includes('instagram')} onClick={() => setNetworks(networks.includes('instagram') ? networks.filter((n) => n !== 'instagram') : [...networks, 'instagram'])}><Instagram />Instagram</button>
              <button className="chip-btn" aria-pressed={networks.includes('tiktok')} disabled={story} onClick={() => setNetworks(networks.includes('tiktok') ? networks.filter((n) => n !== 'tiktok') : [...networks, 'tiktok'])}><Music2 />TikTok</button>
            </div>
          </Field>

          <Field label={type === 'POST' ? 'Imágenes o vídeo (varias = carrusel)' : type === 'REEL' ? 'Vídeo' : 'Imagen o vídeo'}>
            <div className="pub-media">
              {media.map((m, i) => (
                <div className="pub-thumb" key={m + i}>
                  <Thumb src={m} />
                  <span className="n">{i + 1}</span>
                  <button className="rm" aria-label="Quitar" onClick={() => setMedia(media.filter((_, k) => k !== i))}><X /></button>
                  {media.length > 1 && (
                    <div className="mv">
                      <button aria-label="Mover antes" onClick={() => move(i, -1)}><ArrowLeft /></button>
                      <button aria-label="Mover después" onClick={() => move(i, 1)}><ArrowRight /></button>
                    </div>
                  )}
                </div>
              ))}
              {Array.from({ length: uploading }, (_, i) => <div className="pub-thumb" key={'u' + i}><Loader2 className="spin" /></div>)}
              <button className="pub-add" onClick={() => file.current?.click()}><ImagePlus /><span>Añadir</span></button>
            </div>
            <input ref={file} type="file" hidden multiple={type === 'POST'} accept={type === 'REEL' ? 'video/*' : 'image/*,video/*'} onChange={(e) => { void addFiles(e.target.files); e.target.value = ''; }} />
            <div className="chips-row" style={{ marginTop: 8 }}>
              <label className="check-line sm"><input type="checkbox" checked={original} onChange={(e) => setOriginal(e.target.checked)} /> Calidad original (fotos sin comprimir)</label>
              <CanvaButtons client={client} only={story ? 'stories' : 'feed'} />
            </div>
          </Field>
          </>)}
          {manual && <div className="chips-row"><CanvaButtons client={client} only={story ? 'stories' : 'feed'} /></div>}

          {!story && (
            <>
              <Field label="Copy">
                <textarea className="textarea" style={{ minHeight: 140 }} value={copy} onChange={(e) => setCopy(e.target.value)} placeholder="Escribe el copy o pide 3 propuestas ✨" />
              </Field>
              <div className="ai-row">
                <input className="input" value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="Idea para el copy (opcional): nueva pizza de pistacho…" />
                <button className="btn sm" disabled={!!busy} onClick={aiCopies}>{busy === 'copy' ? <Loader2 className="spin" /> : <Sparkles />}3 copys</button>
              </div>
              {copyOpts.length > 0 && (
                <div className="opts">
                  {copyOpts.map((o, i) => (
                    <button key={i} className="opt" onClick={() => { setCopy(o.cta ? `${o.text}\n\n${o.cta}` : o.text); setCopyOpts([]); }}>
                      <small>Opción {i + 1}</small>
                      <span>{o.text}</span>
                      {o.cta && <em>{o.cta}</em>}
                    </button>
                  ))}
                </div>
              )}
              {!!client?.ctas?.length && (
                <div className="chips-row">
                  <span className="muted" style={{ fontSize: 12 }}>CTA:</span>
                  {client.ctas.map((c) => <button key={c} className="chip-btn" onClick={() => setCopy((x) => (x.includes(c) ? x : `${x.trim()}\n\n${c}`))}>{c}</button>)}
                </div>
              )}
              {client?.lastCopies?.[0] && <p className="muted" style={{ fontSize: 12, margin: 0 }}>Último copy de {client.name}: «{client.lastCopies[0].text.slice(0, 120)}{client.lastCopies[0].text.length > 120 ? '…' : ''}»</p>}

              <Field label="Hashtags">
                <textarea className="textarea" style={{ minHeight: 60 }} value={tags} onChange={(e) => setTags(e.target.value)} placeholder="#onda #pizza…" />
              </Field>
              <div className="chips-row">
                {(client?.hashtags ?? []).map((h) => <button key={h} className="chip-btn" aria-pressed={tagList.includes(h)} onClick={() => toggleTag(h)}><Hash />{h.replace(/^#/, '')}</button>)}
                <button className="btn sm" disabled={!!busy} onClick={aiTags}>{busy === 'tags' ? <Loader2 className="spin" /> : <Sparkles />}3 combinaciones</button>
              </div>
              {tagOpts.length > 0 && (
                <div className="opts">
                  {tagOpts.map((o, i) => (
                    <button key={i} className="opt" onClick={() => { setTags(o.tags.map((x) => (x.startsWith('#') ? x : '#' + x)).join(' ')); setTagOpts([]); }}>
                      <small>{o.label ?? `Combinación ${i + 1}`}</small>
                      <span>{o.tags.map((x) => (x.startsWith('#') ? x : '#' + x)).join(' ')}</span>
                    </button>
                  ))}
                </div>
              )}
              <label className="check-line sm"><input type="checkbox" checked={tagsInComment} onChange={(e) => setTagsInComment(e.target.checked)} /> Poner los hashtags en el primer comentario</label>

              {!manual && (<>
              <Field label="Colaboradores (usuarios de Instagram)">
                <input className="input" value={collab} onChange={(e) => setCollab(e.target.value)} placeholder="@usuario1 @usuario2" />
              </Field>
              {type === 'REEL' && <label className="check-line sm"><input type="checkbox" checked={onFeed} onChange={(e) => setOnFeed(e.target.checked)} /> Mostrar el reel también en el feed</label>}
              </>)}
            </>
          )}

          {!manual && (<>
          <div className="row2">
            <Field label="Día"><input className="input" type="date" min={today} value={date} onChange={(e) => { setTouched(true); setDate(e.target.value); }} /></Field>
            <Field label="Hora"><input className="input" type="time" value={time} onChange={(e) => { setTouched(true); setTime(e.target.value); }} /></Field>
          </div>
          <label className="check-line sm"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Publicar automáticamente (si no, Metricool os pedirá confirmarlo en el móvil)</label>
          </>)}
          {!manual && networks.includes('tiktok') && <p className="muted" style={{ fontSize: 12, margin: 0 }}>TikTok: se publica como vídeo público. Si vuestra cuenta de TikTok no está conectada en Metricool, dará error.</p>}
          {!manual && problems.length > 0 && <p className="note warn" style={{ margin: 0 }}>{problems.join(' · ')}</p>}
          {error && <p className="note bad" style={{ margin: 0 }}>{error}</p>}
        </div>

        {!manual && <aside className="pub-preview" aria-label="Vista previa">
          <div className="ig">
            <div className="ig-h"><span className={`ig-av sw-${client?.swatch ?? 'sand'}`}>{client?.name?.[0] ?? '·'}</span><b>{client?.igUsername ?? client?.name ?? 'marca'}</b></div>
            <div className={`ig-m${story || type === 'REEL' ? ' tall' : ''}`}>{media[0] ? <Thumb src={media[0]} /> : <span className="muted">Sin archivo</span>}{media.length > 1 && <span className="ig-n">1/{media.length}</span>}</div>
            {!story && <p className="ig-c"><b>{client?.igUsername ?? ''}</b> {text.slice(0, 260)}{text.length > 260 ? '…' : ''}</p>}
            <p className="muted" style={{ fontSize: 11.5, padding: '0 12px 12px', margin: 0 }}>{fmtShort(date)} · {time}{collab ? ` · con ${collab}` : ''}</p>
          </div>
        </aside>}
      </div>
    </Modal>
  );
}
