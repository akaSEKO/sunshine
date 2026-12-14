// Biblioteca: referencias (reels, carruseles, historias) e ideas propias por marca, con su texto y hashtags de Instagram.
// Banano las analiza (qué son, cómo se harían, en qué época encajan) y las usa al generar los planes de contenido.
import Flash from './Flash';
import { useEffect, useMemo, useRef, useState, type ClipboardEvent } from 'react';
import { Brain, Compass, ExternalLink, Instagram, Search, ImagePlus, Lightbulb, Link2, Loader2, PenLine, Plus, Sparkles, Trash2, X, SlidersHorizontal } from 'lucide-react';
import { BrandChips, BrandLogo } from '../components/BrandChips';
import { useBrandPick } from '../lib/brandPick';
import { uid, useStore } from '../store/store';
import type { Client, ContentIdea, IdeaKind } from '../domain/types';
import { IDEA_KINDS, MONTHS, ideaTitle, kindOfLink, linksIn, platformOf } from '../domain/ideas';
import { monthUpper, planMain } from '../domain/plans';
import { analyzeIdeas, scoutLibrary, type IdeaForAI, type ScoutResult } from '../lib/assistant';
import { apiFetch } from '../lib/notify';
import { cloudEnabled } from '../lib/supabase';
import { uploadMedia, useMedia } from '../lib/media';
import { Field, Modal, Seg, toast } from '../components/ui';
import { IdeaDetail, analysisPatch, autoAnalyze, ideaPayload, proposeTitle, reopenInbox } from '../components/Library';
import { DictTextarea } from '../components/Mic';
import { ui } from '../lib/uisound';

/** Título y miniatura de un enlace (Instagram: texto, hashtags y portada cuando lo deja leer). */
async function fetchLink(url: string): Promise<{ platform?: string; title?: string; author?: string; thumb?: string; caption?: string; hashtags?: string[]; error?: string } | null> {
  const r = await apiFetch('/api/link', { url }).catch(() => null);
  if (!r?.ok) return null;
  return r.json();
}
async function dataUrlToRef(d: string): Promise<string | undefined> {
  try {
    const blob = await (await fetch(d)).blob();
    return await uploadMedia(new File([blob], 'miniatura.jpg', { type: blob.type || 'image/jpeg' }), 720);
  } catch {
    return undefined;
  }
}
const PLATFORM: Record<string, string> = { instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', otro: 'Enlace' };
const seasonLabel = (i: ContentIdea) => {
  const m = i.ai?.months ?? [];
  if (!i.ai?.season && !m.length) return '';
  const months = m.length && m.length < 12 ? m.map((x) => MONTHS[x - 1]?.slice(0, 3)).join(', ') : '';
  return [i.ai?.season, months].filter(Boolean).join(' · ');
};

export default function IdeaBox({ clientId, embedded }: { clientId?: string; embedded?: boolean }) {
  const { state, api, today } = useStore();
  const clients = state.clients.filter((c) => !c.archived);
  const [localBrand, setLocalBrand] = useState<string>(clientId ?? 'todas');
  const [gBrand, setGBrand] = useBrandPick();
  // Fuera de la ficha de una marca, la marca es la elegida en toda la app («all» = todas)
  const brand = embedded ? localBrand : gBrand === 'all' ? 'todas' : gBrand;
  const setBrand = (b: string) => (embedded ? setLocalBrand(b) : setGBrand(b === 'todas' ? 'all' : b));
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [kind, setKind] = useState<'todos' | IdeaKind>('todos');
  const [show, setShow] = useState<'todas' | 'libres' | 'usadas'>('todas');
  const [editing, setEditing] = useState<ContentIdea | 'new' | null>(null);
  const [busy, setBusy] = useState('');
  useEffect(() => { if (clientId) setLocalBrand(clientId); }, [clientId]);

  const inbox = state.ideas.filter((i) => i.inbox).length;
  const [viewing, setViewing] = useState<ContentIdea | null>(null);
  const all = state.ideas.filter((i) => !i.inbox && (brand === 'todas' || i.clientId === brand));
  const list = all
    .filter((i) => kind === 'todos' || i.kind === kind)
    .filter((i) => (show === 'libres' ? !i.usedInPlan && !i.usedIn : show === 'usadas' ? !!(i.usedInPlan || i.usedIn) : true))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const pending = all.filter((i) => !i.ai);

  /** Banano analiza las ideas nuevas, por marca y de 6 en 6 (con su captura o miniatura). */
  const analyze = async () => {
    if (!pending.length) return;
    let done = 0;
    try {
      const byBrand = new Map<string, ContentIdea[]>();
      for (const i of pending) byBrand.set(i.clientId, [...(byBrand.get(i.clientId) ?? []), i]);
      for (const [cid, ideas] of byBrand) {
        for (let s = 0; s < ideas.length; s += 6) {
          const batch = ideas.slice(s, s + 6);
          setBusy(`Banano está mirando las ideas… ${done + 1}-${done + batch.length} de ${pending.length}`);
          const payload: IdeaForAI[] = [];
          for (let k = 0; k < batch.length; k++) payload.push(await ideaPayload(batch[k], k + 1));
          const r = await analyzeIdeas(state, today, cid, payload);
          const patches: Record<string, Partial<ContentIdea>> = {};
          for (const x of r) {
            const i = batch[x.n - 1];
            if (i) patches[i.id] = analysisPatch(i, x);
          }
          api.patchIdeas(patches);
          done += batch.length;
        }
      }
      ui('pick');
      toast(`Banano ha analizado ${done} ${done === 1 ? 'idea' : 'ideas'}. Ya las tiene en cuenta para los planes.`);
    } catch (e) {
      toast(`Banano no ha podido terminar (${done} hechas): ${(e as Error).message}`);
    } finally {
      setBusy('');
    }
  };

  const cur = clients.find((c) => c.id === brand);
  const [scout, setScout] = useState(false);
  return (
    <>
      {!embedded && (
        <div className="page-head">
          <div>
            <h1>Biblioteca</h1>
          </div>
          <button className="btn primary" onClick={() => { ui('open'); setEditing('new'); }}><Plus />Añadir</button>
        </div>
      )}
      {!embedded && <Flash embedded />}
      {!embedded && <BrandChips />}
      {inbox > 0 && (
        <button className="note lb-inbox" onClick={reopenInbox}>
          📲 {inbox === 1 ? 'Hay 1 post' : `Hay ${inbox} posts`} de Instagram por clasificar · <b>Elegir marca</b>
        </button>
      )}
      <section className="card ib-bar">
        {filtersOpen && (
          <div className="ib-filters">
            <Seg value={kind} onChange={setKind} options={[{ v: 'todos', l: 'Todo' }, ...IDEA_KINDS.map((k) => ({ v: k, l: k }))]} />
            <Seg value={show} onChange={setShow} options={[{ v: 'todas', l: 'Todas' }, { v: 'libres', l: 'Sin usar' }, { v: 'usadas', l: 'Usadas' }]} />
          </div>
        )}
        <div className="ib-ai">
          <button type="button" className={`btn sm fbtn2${kind !== 'todos' || show !== 'todas' ? ' on' : ''}`} aria-expanded={filtersOpen} onClick={() => setFiltersOpen((o) => !o)}><SlidersHorizontal />Filtros{(kind !== 'todos' ? 1 : 0) + (show !== 'todas' ? 1 : 0) ? <em>{(kind !== 'todos' ? 1 : 0) + (show !== 'todas' ? 1 : 0)}</em> : null}</button>
          {embedded && <button className="btn sm" onClick={() => setEditing('new')}><Plus />Nueva idea</button>}
          <button className="btn sm primary" disabled={!pending.length || !!busy || !cloudEnabled} onClick={analyze}>
            {busy ? <Loader2 className="spin" /> : <Brain />}Analizar con Banano{pending.length ? ` (${pending.length} ${pending.length === 1 ? 'nueva' : 'nuevas'})` : ''}
          </button>
          <button className="btn sm" disabled={!cur} title={cur ? undefined : 'Elegid una marca'} onClick={() => setScout(true)}><Compass />Buscar parecidos</button>
          {!cloudEnabled && <span className="muted" style={{ fontSize: 12 }}>En la vista previa Banano no puede analizar.</span>}
        </div>
        {busy && <p className="note" style={{ margin: '10px 0 0' }}><Loader2 className="spin" /> {busy}</p>}
      </section>

      {list.length === 0 && !(brand === 'todas' && !embedded) ? (
        <section className="card ib-empty">
          <Lightbulb />
          <p><b>{all.length ? 'Nada con estos filtros.' : `Todavía no hay nada${cur ? ` de ${cur.name}` : ''}.`}</b><br />Desde Instagram, «Compartir» → «Enviar a Sunshine» (el atajo del iPhone) y aquí se guarda con su texto y sus hashtags. También podéis añadir ideas propias. Banano las tiene en cuenta al hacer los planes, cada una en su época.</p>
          <button className="btn primary" onClick={() => setEditing('new')}><Plus />Añadir</button>
        </section>
      ) : (
        brand === 'todas' && !embedded ? (
          // En «Todas», una carpeta por marca (1.26): tocadla para ver lo suyo
          [<div key="folders" className="ib-folders">
            {clients.map((c) => {
              const n = list.filter((i) => i.clientId === c.id).length;
              const free = list.filter((i) => i.clientId === c.id && !i.usedInPlan && !i.usedIn).length;
              return (
                <button key={c.id} type="button" className={`ib-folder sw-${c.swatch}`} onClick={() => { ui('tap'); setBrand(c.id); }}>
                  <BrandLogo c={c} />
                  <b>{c.name}</b>
                  <small>{n} {n === 1 ? 'idea' : 'ideas'}{n ? ` · ${free} sin usar` : ''}</small>
                </button>
              );
            })}
          </div>].concat(
            // Las de marcas archivadas o borradas no se pierden: van al final
            list.some((i) => !clients.some((c) => c.id === i.clientId))
              ? [
                  <section key="otras" className="ib-group">
                    <span className="ib-group-h" style={{ background: '#8a8a8a' }}>Otras<small>{list.filter((i) => !clients.some((c) => c.id === i.clientId)).length}</small></span>
                    <div className="ib-grid">
                      {list.filter((i) => !clients.some((c) => c.id === i.clientId)).map((i) => <IdeaCard key={i.id} idea={i} client={state.clients.find((c) => c.id === i.clientId)} showBrand onEdit={() => setEditing(i)} onOpen={() => setViewing(i)} />)}
                    </div>
                  </section>,
                ]
              : [],
          )
        ) : (
          <div className="ib-grid" style={cur ? { ['--c' as string]: planMain(cur) } : undefined}>
            {list.map((i) => <IdeaCard key={i.id} idea={i} client={state.clients.find((c) => c.id === i.clientId)} showBrand={false} onEdit={() => setEditing(i)} onOpen={() => setViewing(i)} />)}
          </div>
        )
      )}
      {scout && cur && <ScoutSheet client={cur} onClose={() => setScout(false)} />}
      {viewing && <IdeaDetail idea={state.ideas.find((x) => x.id === viewing.id) ?? viewing} onClose={() => setViewing(null)} onEdit={() => { setEditing(viewing); setViewing(null); }} />}
      {editing && <IdeaEditor idea={editing === 'new' ? undefined : editing} defaultClient={brand !== 'todas' ? brand : clients[0]?.id} fixedClient={embedded ? clientId : undefined} onClose={() => setEditing(null)} />}
    </>
  );
}

function IdeaCard({ idea: i, client, showBrand, onEdit, onOpen }: { idea: ContentIdea; client?: Client; showBrand: boolean; onEdit: () => void; onOpen: () => void }) {
  const { state, api } = useStore();
  const img = useMedia(i.thumb ?? i.shot);
  const plan = i.usedInPlan ? state.plans.find((p) => p.id === i.usedInPlan) : undefined;
  const pf = platformOf(i.link);
  const season = seasonLabel(i);
  return (
    <article className="ib-card" style={client ? { ['--c' as string]: planMain(client) } : undefined}>
      <button className={`ib-img${img ? '' : ' empty'}`} onClick={onOpen} aria-label="Ver">
        {img ? <img src={img} alt="" loading="lazy" /> : <span className="ib-noimg"><Lightbulb /></span>}
        {i.kind && <span className={`ib-kind k-${i.kind.toLowerCase()}`}>{i.kind}</span>}
        {plan && <span className="ib-used">En el plan de {monthUpper(plan.month).toLowerCase()}</span>}
      </button>
      <div className="ib-body">
        <button className="linklike ib-title" onClick={onOpen}>{ideaTitle(i)}</button>
        <div className="ib-foot">
          {showBrand && client && <span className="ib-brand">{client.name}</span>}
          {season ? <span className="ib-season">{season}</span> : i.ai ? <span className="ib-season all">Todo el año</span> : <span className="ib-pending">Sin analizar</span>}
          <span style={{ flex: 1 }} />
          {i.link && <a className="icon-btn ghost sm" href={i.link} target="_blank" rel="noreferrer" aria-label={`Abrir en ${PLATFORM[pf ?? 'otro']}`}><ExternalLink /></a>}
          <button className="icon-btn ghost sm" aria-label="Editar" onClick={onEdit}><PenLine /></button>
          <button className="icon-btn ghost sm" aria-label="Borrar" onClick={() => { const before = i; api.removeIdea(i.id); toast('Idea borrada.', () => api.upsertIdea(before)); }}><Trash2 /></button>
        </div>
      </div>
    </article>
  );
}

/** Nueva idea o editar una: marca, tipo, título, descripción, enlace(s) y captura. */
export function IdeaEditor({ idea, defaultClient, fixedClient, onClose, seed, onSaved, heading }: { idea?: ContentIdea; defaultClient?: string; fixedClient?: string; onClose: () => void; seed?: Partial<ContentIdea>; onSaved?: (i: ContentIdea) => void; heading?: string }) {
  const { state, api, today } = useStore();
  const clients = state.clients.filter((c) => !c.archived);
  const [cid, setCid] = useState(idea?.clientId ?? fixedClient ?? seed?.clientId ?? defaultClient ?? clients[0]?.id ?? '');
  const [kind, setKind] = useState<IdeaKind>(idea?.kind ?? seed?.kind ?? 'Reel');
  const [title, setTitle] = useState(idea?.title ?? (idea && !idea.title ? idea.text : seed?.title ?? ''));
  const [desc, setDesc] = useState(idea?.desc ?? seed?.desc ?? '');
  const [link, setLink] = useState(idea?.link ?? seed?.link ?? '');
  const [shot, setShot] = useState(idea?.shot);
  const [info, setInfo] = useState<{ title?: string; thumb?: string; platform?: string; caption?: string; hashtags?: string[] } | null>(idea?.linkTitle || idea?.thumb || idea?.caption ? { title: idea.linkTitle, thumb: idea.thumb, caption: idea.caption, hashtags: idea.hashtags } : null);
  const [busy, setBusy] = useState('');
  const shotUrl = useMedia(shot);
  const infoThumb = useMedia(info?.thumb);
  const file = useRef<HTMLInputElement>(null);
  const links = useMemo(() => linksIn(link), [link]);
  const many = !idea && links.length > 1;
  const pf = platformOf(links[0]);

  // Al pegar un enlace de TikTok o YouTube, su título y su miniatura
  useEffect(() => {
    if (many || links.length !== 1 || (pf !== 'tiktok' && pf !== 'youtube' && pf !== 'instagram') || !cloudEnabled) return;
    if (idea?.link === links[0] && info) return;
    let alive = true;
    const t = setTimeout(async () => {
      setBusy('link');
      const r = await fetchLink(links[0]);
      if (!alive) return;
      setBusy('');
      if (r?.title || r?.thumb || r?.caption) {
        setInfo({ title: r.platform === 'instagram' ? (r.author ? `@${r.author}` : undefined) : r.title, thumb: r.thumb, platform: r.platform, caption: r.caption, hashtags: r.hashtags });
        if (r.caption) setTitle((t) => t || proposeTitle(r.caption));
      }
    }, 400);
    return () => { alive = false; clearTimeout(t); };
  }, [links.join(' ')]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const k = links[0] && kindOfLink(links[0]);
    if (k && !idea) setKind(k);
  }, [links[0]]); // eslint-disable-line react-hooks/exhaustive-deps

  const addShot = async (f?: File | null) => {
    if (!f) return;
    setBusy('shot');
    try {
      setShot(await uploadMedia(f, 1080));
    } catch (e) {
      toast('No se ha podido subir la captura: ' + (e as Error).message);
    } finally {
      setBusy('');
    }
  };
  const onPaste = (e: ClipboardEvent) => {
    const f = [...e.clipboardData.files].find((x) => x.type.startsWith('image/'));
    if (f) {
      e.preventDefault();
      void addShot(f);
    }
  };

  const save = async () => {
    if (!cid) return;
    setBusy('save');
    try {
      if (many) {
        // Una idea por enlace; las de TikTok y YouTube traen su título y miniatura
        let n = 0;
        for (const l of links) {
          const id = uid();
          const base: ContentIdea = { id, clientId: cid, text: '', kind: kindOfLink(l) ?? kind, link: l, desc: desc.trim() || undefined, createdAt: new Date().toISOString(), createdBy: state.currentUser };
          api.upsertIdea(base);
          n++;
          const p = platformOf(l);
          if (cloudEnabled && (p === 'tiktok' || p === 'youtube')) {
            setBusy(`Leyendo enlaces… ${n}/${links.length}`);
            const r = await fetchLink(l);
            if (r) api.upsertIdea({ ...base, linkTitle: r.title, thumb: r.thumb ? await dataUrlToRef(r.thumb) : undefined });
          }
        }
        toast(`${links.length} ideas guardadas. ${links.some((l) => platformOf(l) === 'instagram') ? 'A las de Instagram añadidles una captura para que Banano las vea.' : ''}`);
      } else {
        const thumb = info?.thumb?.startsWith('data:') ? await dataUrlToRef(info.thumb) : info?.thumb;
        const t = title.trim();
        const next: ContentIdea = {
          ...(idea ?? { id: uid(), createdAt: new Date().toISOString(), createdBy: state.currentUser }),
          clientId: cid, kind, title: t || undefined, text: t || idea?.text || '', desc: desc.trim() || undefined,
          link: links[0] ?? (link.trim() || undefined), shot, thumb: links[0] ? thumb : undefined, linkTitle: links[0] ? info?.title : undefined,
          caption: links[0] ? info?.caption : undefined, hashtags: links[0] && info?.hashtags?.length ? info.hashtags : undefined,
        };
        // Si cambia lo que se ve, Banano la vuelve a mirar
        if (idea?.ai && (idea.title !== next.title || idea.desc !== next.desc || idea.shot !== next.shot || idea.link !== next.link || idea.kind !== next.kind)) next.ai = undefined;
        api.upsertIdea(next);
        if (!next.ai) void autoAnalyze(state, today, next, api.patchIdeas);
        if (onSaved) onSaved(next);
        else toast(idea ? 'Guardado.' : 'Guardado en la biblioteca.');
      }
      ui('pick');
      onClose();
    } finally {
      setBusy('');
    }
  };

  const can = !!cid && (many || !!title.trim() || !!links.length || !!shot || !!desc.trim());
  return (
    <Modal
      title={heading ?? (idea ? 'Editar' : 'Añadir a la biblioteca')}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn primary" disabled={!can || (!!busy && busy !== 'link')} onClick={save}>
            {busy && busy !== 'link' && busy !== 'shot' ? <Loader2 className="spin" /> : null}
            {many ? `Guardar ${links.length} ideas` : 'Guardar'}
          </button>
        </>
      }
    >
      <div className="form" onPaste={onPaste}>
        {!fixedClient && (
          <Field label="Marca">
            <div className="ib-brands">
              {clients.map((c) => (
                <button type="button" key={c.id} className={`ib-brand-btn${cid === c.id ? ' on' : ''}`} style={{ ['--c' as string]: planMain(c) }} onClick={() => setCid(c.id)}>{c.name}</button>
              ))}
            </div>
          </Field>
        )}
        <Field label="Tipo"><Seg value={kind} onChange={setKind} options={IDEA_KINDS.map((k) => ({ v: k, l: k }))} /></Field>
        {!many && <Field label="Título"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={info?.title ? info.title.slice(0, 60) : 'Ej.: Carrusel «Tu pizza según tu signo»'} /></Field>}
        <Field label={many ? 'Nota para todas (opcional)' : '¿Qué se ve?'}>
          <DictTextarea value={desc} onChange={setDesc} minHeight={70} placeholder="Qué se ve, qué nos gusta, cómo lo adaptaríamos…" />
        </Field>
        <Field label="Enlace (opcional) · Instagram, TikTok, YouTube">
          <textarea className="textarea ib-links" rows={many ? 4 : 1} value={link} onChange={(e) => setLink(e.target.value)} placeholder="Pega el enlace (o varios, uno por línea, para guardar muchos de golpe)" />
        </Field>
        {many && <p className="note" style={{ margin: 0 }}><Link2 /> Se guardará una idea por cada enlace ({links.length}). Las de TikTok y YouTube traen su título y su miniatura; a las de Instagram, añadidles después una captura.</p>}
        {!many && pf === 'instagram' && !shot && !info?.caption && busy !== 'link' && <p className="note warn" style={{ margin: 0 }}>Si Instagram no deja leer el post, añadid una captura para que Banano vea de qué va.</p>}
        {!many && busy === 'link' && <p className="note" style={{ margin: 0 }}><Loader2 className="spin" /> Leyendo el enlace…</p>}
        {!many && (info?.title || info?.caption) && (
          <div className="ib-linkinfo">
            {infoThumb && <img src={infoThumb} alt="" />}
            <span><small>{PLATFORM[info.platform ?? pf ?? 'otro']}{info.caption && info.title ? ` · ${info.title}` : ''}</small>{info.caption ? info.caption.slice(0, 160) + (info.caption.length > 160 ? '…' : '') : info.title}</span>
          </div>
        )}
        {!many && (
          <Field label="Captura de pantalla (opcional)">
            <div className="ib-shot">
              {shotUrl ? (
                <div className="ib-shot-img"><img src={shotUrl} alt="" /><button type="button" aria-label="Quitar la captura" onClick={() => setShot(undefined)}><X /></button></div>
              ) : (
                <button type="button" className="ib-shot-add" onClick={() => file.current?.click()} disabled={busy === 'shot'}>
                  {busy === 'shot' ? <Loader2 className="spin" /> : <ImagePlus />}
                  <span>Añadir captura<small>o pégala aquí (⌘V)</small></span>
                </button>
              )}
              <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { void addShot(e.target.files?.[0]); e.target.value = ''; }} />
            </div>
          </Field>
        )}
        {idea?.ai && <p className="muted" style={{ fontSize: 12.5, margin: 0 }}>Si cambiáis la idea, Banano la volverá a analizar.</p>}
      </div>
    </Modal>
  );
}

const igTag = (t: string) => `https://www.instagram.com/explore/tags/${encodeURIComponent(t.replace(/^#/, '').toLowerCase())}/`;
const igSearch = (q: string) => `https://www.instagram.com/explore/search/keyword/?q=${encodeURIComponent(q)}`;

/** Banano repasa la biblioteca de la marca: el estilo, dónde buscar más en Instagram e ideas en esa línea. */
function ScoutSheet({ client, onClose }: { client: Client; onClose: () => void }) {
  const { state, api, today } = useStore();
  const refs = state.ideas.filter((i) => i.clientId === client.id && !i.inbox);
  const accounts = [...new Set(refs.map((i) => i.linkTitle).filter((x): x is string => !!x && x.startsWith('@')))].slice(0, 8);
  const [res, setRes] = useState<ScoutResult | null>(null);
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState<string[]>([]);
  const enough = refs.length >= 3;
  useEffect(() => {
    if (!enough || !cloudEnabled) return;
    let alive = true;
    scoutLibrary(state, today, client.id).then((r) => alive && setRes(r), (e) => alive && setErr((e as Error).message));
    return () => {
      alive = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const save = (x: ScoutResult['ideas'][number]) => {
    const now = new Date().toISOString();
    api.upsertIdea({ id: uid(), clientId: client.id, kind: x.kind, title: x.title, text: x.title, desc: x.summary, createdAt: now, createdBy: state.currentUser, ai: { summary: x.summary, how: x.how, at: now } });
    setSaved((s) => [...s, x.title]);
    toast(`«${x.title}» guardada en la biblioteca de ${client.name}.`);
  };
  return (
    <Modal wide title={`Buscar parecidos · ${client.name}`} sub="Banano mira lo que habéis guardado y os dice dónde buscar más en Instagram. Lo que os guste, mandadlo con el atajo «Enviar a Sunshine»." onClose={onClose}>
      {!enough ? (
        <p className="note" style={{ margin: 0 }}>Guardad al menos 3 referencias de {client.name} para que Banano entienda el estilo (ahora hay {refs.length}).</p>
      ) : !cloudEnabled ? (
        <p className="note" style={{ margin: 0 }}>En la vista previa Banano no puede buscar.</p>
      ) : err ? (
        <p className="note warn" style={{ margin: 0 }}>{err}</p>
      ) : !res ? (
        <p className="note" style={{ margin: 0 }}><Loader2 className="spin" /> Banano está repasando {refs.length} referencias…</p>
      ) : (
        <div className="sc2">
          {res.style && <p className="sc2-style"><Sparkles /> {res.style}</p>}
          <div>
            <div className="label">Hashtags donde buscar</div>
            <div className="sc2-links">
              {res.hashtags.map((h) => (
                <a key={h.tag} className="sc2-link" href={igTag(h.tag)} target="_blank" rel="noreferrer" title={h.why}><Instagram />#{h.tag.replace(/^#/, '')}</a>
              ))}
            </div>
          </div>
          <div>
            <div className="label">Búsquedas</div>
            <div className="sc2-links">
              {res.searches.map((q) => (
                <a key={q.q} className="sc2-link" href={igSearch(q.q)} target="_blank" rel="noreferrer" title={q.why}><Search />{q.q}</a>
              ))}
            </div>
          </div>
          {accounts.length > 0 && (
            <div>
              <div className="label">Cuentas que ya os gustan</div>
              <div className="sc2-links">
                {accounts.map((a) => (
                  <a key={a} className="sc2-link" href={`https://www.instagram.com/${a.slice(1)}/`} target="_blank" rel="noreferrer"><Instagram />{a}</a>
                ))}
              </div>
            </div>
          )}
          <div>
            <div className="label">Ideas nuevas en esa línea</div>
            <div className="sc2-ideas">
              {res.ideas.map((x) => (
                <article key={x.title} className="sc2-idea">
                  <small>{x.kind}{x.inspired ? ` · como «${x.inspired}»` : ''}</small>
                  <b>{x.title}</b>
                  <p>{x.summary}</p>
                  <pre>{x.how}</pre>
                  <button className="btn sm" disabled={saved.includes(x.title)} onClick={() => save(x)}>{saved.includes(x.title) ? 'Guardada ✓' : <><Plus />Guardar en la biblioteca</>}</button>
                </article>
              ))}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
