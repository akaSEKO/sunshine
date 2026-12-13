// Biblioteca de referencias (reels y carruseles de Instagram que os gustan, por marca):
// - InboxHost: lo que llega con el atajo del iPhone pide marca y tipo al abrir la app.
// - IdeaDetail / openIdea: la ficha de una referencia, con «Ver en Instagram».
// - LibraryPicker: elegir una referencia para una publicación del plan.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, Clapperboard, Copy, ExternalLink, Film, GalleryHorizontal, ImagePlus, Instagram, Library, Loader2, PenLine, Sparkles, Trash2, X } from 'lucide-react';
import { useStore } from '../store/store';
import type { Client, ContentIdea, IdeaKind } from '../domain/types';
import { ideaTitle, platformOf } from '../domain/ideas';
import { monthUpper, planMain } from '../domain/plans';
import { resolveMedia, uploadMedia, useMedia } from '../lib/media';
import { analyzeIdeas, type IdeaForAI } from '../lib/assistant';
import { thumbB64 } from '../lib/storyRender';
import type { AppState } from '../domain/types';
import type { ISODate } from '../domain/dates';
import { apiFetch } from '../lib/notify';
import { cloudEnabled } from '../lib/supabase';
import { DictTextarea } from './Mic';
import { Field, Modal, Seg, toast } from './ui';
import { ui } from '../lib/uisound';

/** Título propuesto a partir del texto del post: la primera frase, sin emojis, menciones ni hashtags. */
export function proposeTitle(caption?: string): string {
  if (!caption) return '';
  const clean = caption
    .replace(/#[\p{L}\p{N}_]+/gu, '')
    .replace(/@[\w.]+/g, '')
    .replace(/\p{Extended_Pictographic}|️|‍/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  const first = clean.replace(/([.!?¡¿])\s+/g, '$1\n').split('\n')[0]?.trim() ?? '';
  const t = first.replace(/[.:;,\s]+$/, '');
  return t.length > 60 ? t.slice(0, 57).replace(/\s+\S*$/, '') + '…' : t;
}

export const kindIcon = (k?: IdeaKind) => (k === 'Carrusel' ? <GalleryHorizontal /> : k === 'Historia' ? <Film /> : <Clapperboard />);
const allShots = (i: ContentIdea) => [...(i.shot ? [i.shot] : []), ...(i.shots ?? [])];

async function fetchLink(url: string): Promise<{ title?: string; author?: string; thumb?: string; caption?: string; hashtags?: string[] } | null> {
  const r = await apiFetch('/api/link', { url }).catch(() => null);
  if (!r?.ok) return null;
  return r.json();
}
async function dataUrlToRef(d?: string): Promise<string | undefined> {
  if (!d) return undefined;
  if (!d.startsWith('data:')) return d;
  try {
    const blob = await (await fetch(d)).blob();
    return await uploadMedia(new File([blob], 'portada.jpg', { type: blob.type || 'image/jpeg' }), 720);
  } catch {
    return undefined;
  }
}

/* ───────── Análisis de Banano ───────── */

/** Lo que Banano recibe de una referencia: textos, portada y hasta 3 capturas. */
export async function ideaPayload(i: ContentIdea, n: number): Promise<IdeaForAI> {
  const srcs = [i.thumb, ...allShots(i)].filter((x): x is string => !!x).slice(0, 4);
  const images: string[] = [];
  for (const sref of srcs) {
    const url = await resolveMedia(sref);
    const b = url ? await thumbB64(url, 640).catch(() => undefined) : undefined;
    if (b) images.push(b);
  }
  return { n, kind: i.kind, title: i.title, desc: i.desc, link: i.link, linkTitle: i.linkTitle, caption: i.caption, hashtags: i.hashtags, images };
}
export const analysisPatch = (i: ContentIdea, x: { title?: string; summary: string; how: string; style?: string; season?: string; months?: number[] }): Partial<ContentIdea> => ({
  ...(i.title?.trim() || !x.title ? {} : { title: x.title }),
  ai: { summary: x.summary, how: x.how, style: x.style || undefined, season: x.season || undefined, months: (x.months ?? []).filter((m) => m >= 1 && m <= 12), at: new Date().toISOString() },
});
/** Al guardar una referencia nueva, Banano la mira solo (en segundo plano). */
export async function autoAnalyze(state: AppState, today: ISODate, idea: ContentIdea, save: (patch: Record<string, Partial<ContentIdea>>) => void) {
  if (!cloudEnabled || !idea.clientId) return;
  try {
    const r = await analyzeIdeas(state, today, idea.clientId, [await ideaPayload(idea, 1)]);
    if (r[0]) save({ [idea.id]: analysisPatch(idea, r[0]) });
  } catch {
    /* sin ayudante o sin conexión: se puede analizar luego desde la biblioteca */
  }
}

/* ───────── Ficha ───────── */

let openFn: ((id: string) => void) | null = null;
/** Abre la ficha de una referencia de la biblioteca desde cualquier sitio (p. ej. un plano del guion). */
export const openIdea = (id: string) => openFn?.(id);

export function IdeaHost() {
  const { state } = useStore();
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    openFn = setId;
    return () => {
      openFn = null;
    };
  }, []);
  const idea = id ? state.ideas.find((i) => i.id === id) : undefined;
  return idea ? <IdeaDetail idea={idea} onClose={() => setId(null)} /> : null;
}

function Shot({ src }: { src: string }) {
  const url = useMedia(src);
  return url ? <img src={url} alt="" /> : <span className="media-loading" />;
}

export function IdeaDetail({ idea: i, onClose, onEdit }: { idea: ContentIdea; onClose: () => void; onEdit?: () => void }) {
  const { state, api } = useStore();
  const client = state.clients.find((c) => c.id === i.clientId);
  const shots = allShots(i);
  const cover = useMedia(i.thumb);
  const plan = i.usedInPlan ? state.plans.find((p) => p.id === i.usedInPlan) : undefined;
  const pf = platformOf(i.link);
  const copy = (t: string) => {
    void navigator.clipboard?.writeText(t).then(() => toast('Copiado.'), () => toast('No se ha podido copiar.'));
  };
  return (
    <Modal
      title={ideaTitle(i)}
      sub={[client?.name, i.kind, i.linkTitle].filter(Boolean).join(' · ')}
      onClose={onClose}
      footer={
        <>
          {onEdit && <button className="btn" onClick={onEdit}><PenLine />Editar</button>}
          <button className="btn ghost" onClick={() => { const before = i; api.removeIdea(i.id); toast('Idea borrada.', () => api.upsertIdea(before)); onClose(); }}><Trash2 />Borrar</button>
          <span style={{ flex: 1 }} />
          {i.link && (
            <a className="btn primary" href={i.link} target="_blank" rel="noreferrer">
              {pf === 'instagram' ? <Instagram /> : <ExternalLink />}Ver en {pf === 'instagram' ? 'Instagram' : pf === 'tiktok' ? 'TikTok' : pf === 'youtube' ? 'YouTube' : 'la web'}
            </a>
          )}
        </>
      }
    >
      <div className="lb-detail">
        {(cover || shots.length > 0) && (
          <div className="lb-imgs">
            {cover && <img src={cover} alt="" />}
            {shots.map((s) => <Shot key={s} src={s} />)}
          </div>
        )}
        {plan && <p className="pill ok" style={{ margin: 0 }}>En el plan de {monthUpper(plan.month).toLowerCase()}</p>}
        {i.desc && (
          <div>
            <div className="label">Qué se ve</div>
            <p className="lb-p">{i.desc}</p>
          </div>
        )}
        {i.ai && (
          <div className="ib-ai-box">
            <p><Sparkles /> {i.ai.summary}</p>
            {i.ai.how && <pre>{i.ai.how}</pre>}
            {i.ai.style && <p className="lb-style"><b>Estilo del copy:</b> {i.ai.style}</p>}
          </div>
        )}
        {i.caption && (
          <div>
            <div className="lb-row-h">
              <div className="label">Texto del post</div>
              <button className="btn sm ghost" onClick={() => copy(i.caption!)}><Copy />Copiar</button>
            </div>
            <p className="lb-p lb-caption">{i.caption}</p>
          </div>
        )}
        {!!i.hashtags?.length && (
          <div>
            <div className="lb-row-h">
              <div className="label">Hashtags</div>
              <button className="btn sm ghost" onClick={() => copy(i.hashtags!.join(' '))}><Copy />Copiar</button>
            </div>
            <p className="lb-tags">{i.hashtags.join(' ')}</p>
          </div>
        )}
        {!i.desc && !i.ai && !i.caption && <p className="muted" style={{ margin: 0 }}>Sin descripción todavía.</p>}
      </div>
    </Modal>
  );
}

/* ───────── Lo que llega del atajo ───────── */

const SKIP_KEY = 'sunshine.inbox.later';
let reopenFn: (() => void) | null = null;
/** Vuelve a enseñar lo que se dejó para «Luego». */
export const reopenInbox = () => reopenFn?.();

export function InboxHost({ ready }: { ready: boolean }) {
  const { state } = useStore();
  const [later, setLater] = useState<string[]>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(SKIP_KEY) ?? '[]');
    } catch {
      return [];
    }
  });
  useEffect(() => {
    reopenFn = () => {
      setLater([]);
      try {
        sessionStorage.removeItem(SKIP_KEY);
      } catch {
        /* nada */
      }
    };
    return () => {
      reopenFn = null;
    };
  }, []);
  const pending = state.ideas.filter((i) => i.inbox && !later.includes(i.id)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const cur = pending[0];
  if (!ready || !cur) return null;
  const skip = () => {
    const n = [...later, cur.id];
    setLater(n);
    try {
      sessionStorage.setItem(SKIP_KEY, JSON.stringify(n));
    } catch {
      /* nada */
    }
  };
  return <InboxSheet key={cur.id} idea={cur} left={pending.length - 1} onLater={skip} />;
}

function InboxSheet({ idea, left, onLater }: { idea: ContentIdea; left: number; onLater: () => void }) {
  const { state, api, today } = useStore();
  const clients = state.clients.filter((c) => !c.archived);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [cid, setCid] = useState('');
  const [kind, setKind] = useState<IdeaKind | undefined>(idea.kind);
  const [info, setInfo] = useState<{ caption?: string; hashtags?: string[]; thumb?: string; author?: string }>({ caption: idea.caption, hashtags: idea.hashtags, thumb: idea.thumb });
  const [title, setTitle] = useState(proposeTitle(idea.caption));
  const [seen, setSeen] = useState(idea.desc ?? '');
  const [shots, setShots] = useState<string[]>(allShots(idea));
  const [busy, setBusy] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const thumb = useMedia(info.thumb);
  const touchedTitle = useRef(false);

  // Si Instagram no dejó leerlo desde el atajo, se vuelve a intentar desde aquí
  useEffect(() => {
    if (idea.caption || !idea.link || !cloudEnabled || platformOf(idea.link) !== 'instagram') return;
    let alive = true;
    setBusy('link');
    void fetchLink(idea.link).then((r) => {
      if (!alive) return;
      setBusy('');
      if (!r) return;
      setInfo((x) => ({ ...x, caption: r.caption ?? x.caption, hashtags: r.hashtags ?? x.hashtags, thumb: x.thumb ?? r.thumb, author: r.author }));
      if (!touchedTitle.current && r.caption) setTitle(proposeTitle(r.caption));
    });
    return () => {
      alive = false;
    };
  }, [idea.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const pickBrand = (id: string) => {
    ui('pick');
    setCid(id);
    setStep(kind ? 3 : 2);
  };
  const pickKind = (k: IdeaKind) => {
    ui('pick');
    setKind(k);
    setStep(3);
  };
  const addShots = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy('shot');
    try {
      const refs: string[] = [];
      for (const f of [...files].slice(0, 6)) refs.push(await uploadMedia(f, 1080));
      setShots((s) => [...s, ...refs]);
    } catch (e) {
      toast('No se ha podido subir: ' + (e as Error).message);
    } finally {
      setBusy('');
    }
  };
  const save = async () => {
    setBusy('save');
    const t = title.trim();
    const saved: ContentIdea = {
      ...idea,
      inbox: undefined,
      clientId: cid,
      kind,
      title: t || undefined,
      text: t,
      desc: seen.trim() || undefined,
      caption: info.caption,
      hashtags: info.hashtags,
      thumb: await dataUrlToRef(info.thumb),
      linkTitle: idea.linkTitle ?? (info.author ? `@${info.author}` : undefined),
      shot: shots[0],
      shots: shots.length > 1 ? shots.slice(1) : undefined,
    };
    api.upsertIdea(saved);
    void autoAnalyze(state, today, saved, api.patchIdeas);
    ui('pick');
    toast(`Guardado en la biblioteca de ${clients.find((c) => c.id === cid)?.name ?? 'la marca'}.`);
    setBusy('');
  };
  const discard = () => {
    const before = idea;
    api.removeIdea(idea.id);
    toast('Descartado.', () => api.upsertIdea(before));
  };
  const client = clients.find((c) => c.id === cid);

  return (
    <Modal
      title={step === 1 ? '¿De qué marca es?' : step === 2 ? '¿Reel o carrusel?' : 'Guardar en la biblioteca'}
      sub={<span className="lb-from"><Instagram /> Ha llegado de Instagram{left > 0 ? ` · quedan ${left} más` : ''}</span>}
      onClose={onLater}
      footer={
        step === 3 ? (
          <>
            <button className="btn ghost" onClick={() => setStep(kind && idea.kind ? 1 : 2)}><ChevronLeft />Atrás</button>
            <span style={{ flex: 1 }} />
            <button className="btn primary" disabled={!!busy && busy !== 'link'} onClick={save}>{busy === 'save' ? <Loader2 className="spin" /> : <Check />}Guardar</button>
          </>
        ) : (
          <>
            <button className="btn ghost danger" onClick={discard}><X />Descartar</button>
            <span style={{ flex: 1 }} />
            {step === 2 && <button className="btn ghost" onClick={() => setStep(1)}><ChevronLeft />Atrás</button>}
            <button className="btn" onClick={onLater}>Luego</button>
          </>
        )
      }
    >
      <div className="lb-in">
        <div className="lb-in-prev">
          {thumb ? <img src={thumb} alt="" /> : <span className="lb-in-noimg"><Instagram /></span>}
          <div>
            <b>{info.author ? `@${info.author}` : idea.linkTitle ?? 'Post de Instagram'}</b>
            <small>{busy === 'link' ? 'Leyendo el post…' : info.caption ? info.caption.slice(0, 120) + (info.caption.length > 120 ? '…' : '') : idea.link ?? 'Captura'}</small>
          </div>
        </div>

        {step === 1 && (
          <div className="lb-brands">
            {clients.map((c) => (
              <button key={c.id} type="button" className="lb-brand" style={{ ['--c' as string]: planMain(c) }} onClick={() => pickBrand(c.id)}>
                <span>{c.name}</span>
              </button>
            ))}
          </div>
        )}

        {step === 2 && (
          <div className="lb-kinds">
            {(['Reel', 'Carrusel'] as IdeaKind[]).map((k) => (
              <button key={k} type="button" className="lb-kind" onClick={() => pickKind(k)}>
                {kindIcon(k)}
                <b>{k}</b>
              </button>
            ))}
          </div>
        )}

        {step === 3 && (
          <div className="form">
            <div className="lb-chosen">
              {client && <span className="ib-brand" style={{ background: planMain(client) }}>{client.name}</span>}
              <Seg value={kind ?? 'Reel'} onChange={setKind} options={[{ v: 'Reel', l: 'Reel' }, { v: 'Carrusel', l: 'Carrusel' }]} />
            </div>
            <Field label="Título (propuesto por Banano)">
              <input className="input" value={title} onChange={(e) => { touchedTitle.current = true; setTitle(e.target.value); }} placeholder="Ej.: Masa madre de 48 horas" />
            </Field>
            <Field label="¿Qué se ve?">
              <DictTextarea value={seen} onChange={setSeen} placeholder="Ej.: plano cenital amasando, luego la pizza saliendo del horno a cámara lenta…" minHeight={90} />
            </Field>
            <Field label="Capturas (opcional)">
              <div className="lb-shots">
                {shots.map((s) => (
                  <div className="lb-shot" key={s}>
                    <Shot src={s} />
                    <button type="button" aria-label="Quitar" onClick={() => setShots((x) => x.filter((y) => y !== s))}><X /></button>
                  </div>
                ))}
                <button type="button" className="lb-shot add" onClick={() => file.current?.click()} disabled={busy === 'shot'}>
                  {busy === 'shot' ? <Loader2 className="spin" /> : <ImagePlus />}
                </button>
                <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => { void addShots(e.target.files); e.target.value = ''; }} />
              </div>
            </Field>
            {!!info.hashtags?.length && <p className="lb-tags" style={{ margin: 0 }}>{info.hashtags.join(' ')}</p>}
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ───────── Elegir una referencia para el plan ───────── */

export function LibraryPicker({ client, kind, onPick, onClose }: { client: Client; kind?: IdeaKind; onPick: (i: ContentIdea) => void; onClose: () => void }) {
  const { state } = useStore();
  const [scope, setScope] = useState<'marca' | 'todas'>('marca');
  const [k, setK] = useState<'todo' | IdeaKind>(kind === 'Reel' || kind === 'Carrusel' ? kind : 'todo');
  const list = useMemo(
    () =>
      state.ideas
        .filter((i) => !i.inbox && (scope === 'todas' || i.clientId === client.id))
        .filter((i) => k === 'todo' || i.kind === k)
        .sort((a, b) => Number(!!a.usedInPlan) - Number(!!b.usedInPlan) || b.createdAt.localeCompare(a.createdAt)),
    [state.ideas, scope, k, client.id],
  );
  return (
    <Modal title="Cambiar por uno de la biblioteca" sub="Se rellenan el nombre, la idea, los planos y el estilo del copy." onClose={onClose} wide>
      <div className="lb-pick-bar">
        <Seg value={scope} onChange={setScope} options={[{ v: 'marca', l: client.name }, { v: 'todas', l: 'Todas las marcas' }]} />
        <Seg value={k} onChange={setK} options={[{ v: 'todo', l: 'Todo' }, { v: 'Reel', l: 'Reels' }, { v: 'Carrusel', l: 'Carruseles' }]} />
      </div>
      {list.length === 0 ? (
        <div className="empty lb-empty">
          <Library />
          <p>No hay nada guardado{scope === 'marca' ? ` de ${client.name}` : ''}{k !== 'todo' ? ` (${k.toLowerCase()}s)` : ''}. Compartid un post de Instagram a Sunshine con el atajo, o añadidlo en la biblioteca.</p>
        </div>
      ) : (
        <div className="lb-grid">
          {list.map((i) => <PickCard key={i.id} idea={i} showBrand={scope === 'todas'} onPick={() => onPick(i)} />)}
        </div>
      )}
    </Modal>
  );
}

function PickCard({ idea: i, showBrand, onPick }: { idea: ContentIdea; showBrand: boolean; onPick: () => void }) {
  const { state } = useStore();
  const img = useMedia(i.thumb ?? i.shot);
  const client = state.clients.find((c) => c.id === i.clientId);
  return (
    <button type="button" className="lb-card" onClick={onPick}>
      <span className="lb-card-img" style={{ background: client ? planMain(client) : '#333' }}>
        {img && <img src={img} alt="" />}
        <span className="lb-card-k">{kindIcon(i.kind)}{i.kind ?? 'Idea'}</span>
      </span>
      <span className="lb-card-b">
        {showBrand && client && <small>{client.name}</small>}
        <b>{ideaTitle(i)}</b>
        <span>{i.ai?.summary ?? i.desc ?? i.caption ?? ''}</span>
      </span>
    </button>
  );
}

/** Pasa una referencia a una publicación del plan: nombre, idea y planos (uno por línea). */
export function fromLibrary(i: ContentIdea): { concept: string; description: string; how?: string; ideaId: string; refUrl?: string; format?: 'Reel' | 'Carrusel' } {
  const sentences = (t?: string) => (t ?? '').replace(/([.!?])\s+/g, '$1\n').split(/\n+/).map((x) => x.trim()).filter((x) => x.length > 3);
  const how = i.ai?.how?.trim() || sentences(i.desc).join('\n') || undefined;
  return {
    concept: ideaTitle(i),
    description: i.ai?.summary ?? i.desc ?? sentences(i.caption)[0] ?? '',
    how,
    ideaId: i.id,
    refUrl: i.link,
    format: i.kind === 'Reel' ? 'Reel' : i.kind === 'Carrusel' ? 'Carrusel' : undefined,
  };
}
