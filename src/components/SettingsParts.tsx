import { isRefCopy, programmedCopies, refCopies } from '../domain/copies';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Brain, Check, ChevronDown, ExternalLink, FileText, GraduationCap, ImagePlus, Loader2, Plus, X } from 'lucide-react';
import { learnNow } from '../lib/brandMemory';
import { analyzeBrand, learnPerformance } from '../lib/assistant';
import { readPdfText } from '../lib/pdfPoems';
import { thumbB64 } from '../lib/storyRender';
import { planImgRefs, planMain, planPalette } from '../domain/plans';
import { uploadMedia, useMedia } from '../lib/media';
import { uid, useStore } from '../store/store';
import type { Client } from '../domain/types';
import { Field, toast } from './ui';
import { apiFetch } from '../lib/notify';
import { setBudget, spendRatio, useAiSpend } from '../lib/aiSpend';
import { AI_DEFAULT, type AiGroup, type AiTier } from '../domain/aiModels';
import { cloudEnabled } from '../lib/supabase';
import { Diagnostics } from './NotificationsCard';
import { plannerUrl } from '../lib/metricool';
import { loadCelebrate, playSfx, saveCelebrate, type CelebrateCfg } from '../lib/celebrate';

export function Section({ title, sub, children, defaultOpen }: { title: ReactNode; sub?: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  return (
    <details className="sect card" open={defaultOpen}>
      <summary>
        <div>
          <h2>{title}</h2>
          {sub && <span className="sub">{sub}</span>}
        </div>
        <ChevronDown className="chev" />
      </summary>
      <div className="sect-b">{children}</div>
    </details>
  );
}

function ListEditor({ items, onChange, placeholder, chips, multiline }: { items: string[]; onChange: (v: string[]) => void; placeholder: string; chips?: boolean; multiline?: boolean }) {
  const [v, setV] = useState('');
  const addAll = () => {
    const parts = chips ? v.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean).map((x) => (x.startsWith('#') ? x : '#' + x)) : [v.trim()].filter(Boolean);
    if (!parts.length) return;
    onChange([...new Set([...items, ...parts])]);
    setV('');
  };
  return (
    <div>
      <div className={chips ? 'chips-row' : 'list'}>
        {items.map((x) =>
          chips ? (
            <span key={x} className="chip-btn static">{x}<button aria-label={`Quitar ${x}`} onClick={() => onChange(items.filter((y) => y !== x))}><X /></button></span>
          ) : (
            <div className="trow" key={x}>
              <div className="body" style={{ cursor: 'default' }}><div className="title" style={{ fontWeight: 500 }}>{x}</div></div>
              <button className="icon-btn ghost" aria-label="Quitar" onClick={() => onChange(items.filter((y) => y !== x))}><X /></button>
            </div>
          ),
        )}
        {!items.length && <span className="muted" style={{ fontSize: 13 }}>Nada todavía.</span>}
      </div>
      <form style={{ display: 'flex', gap: 8, marginTop: 8 }} onSubmit={(e) => { e.preventDefault(); addAll(); }}>
        {multiline ? (
          <textarea className="textarea" style={{ minHeight: 60 }} value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} />
        ) : (
          <input className="input" value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} />
        )}
        <button className="btn" disabled={!v.trim()} aria-label="Añadir"><Plus /></button>
      </form>
    </div>
  );
}

function useBrands() {
  const [brands, setBrands] = useState<{ blogId: string; name: string; instagram?: string }[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!cloudEnabled) return;
    apiFetch('/api/metricool/brands', undefined, 'GET')
      .then(async (r) => {
        const j = await r?.json().catch(() => ({}));
        if (r?.ok) setBrands(j.brands ?? []);
        else if (r?.status !== 503) setErr(j?.error ?? '');
      })
      .catch(() => undefined);
  }, []);
  return { brands, err };
}

function Url({ c, up, k, label, ph }: { c: Client; up: (p: Partial<Client>) => void; k: 'canvaFeed' | 'canvaStories' | 'chatgptPhotoUrl'; label: string; ph: string }) {
  const [v, setV] = useState(c[k] ?? '');
  return (
    <Field label={label}>
      <div style={{ display: 'flex', gap: 8 }}>
        <input className="input" inputMode="url" value={v} placeholder={ph} onChange={(e) => setV(e.target.value)} onBlur={() => v !== (c[k] ?? '') && (/^https?:\/\//.test(v) || !v ? (up({ [k]: v || undefined }), toast('Enlace guardado')) : toast('Pega el enlace completo (https://…)'))} />
        {c[k] && <a className="icon-btn" href={c[k]} target="_blank" rel="noopener noreferrer" aria-label="Probar enlace"><ExternalLink /></a>}
      </div>
    </Field>
  );
}

/** Enlace al planificador de Metricool de la marca (se saca el blogId automáticamente). */
function McUrl({ c, up }: { c: Client; up: (p: Partial<Client>) => void }) {
  const [v, setV] = useState(c.metricoolBlogId ? plannerUrl(c) : '');
  const save = () => {
    const txt = v.trim();
    if (!txt) {
      if (c.metricoolBlogId) { up({ metricoolBlogId: undefined }); toast('Enlace de Metricool quitado'); }
      return;
    }
    const id = /^\d+$/.test(txt) ? txt : txt.match(/blogId=(\d+)/)?.[1];
    if (!id) return toast('Pega la dirección del planificador de Metricool de esta marca (lleva «blogId=»)');
    if (id !== c.metricoolBlogId) { up({ metricoolBlogId: id }); toast(`Metricool enlazado con ${c.name}`); }
    setV(plannerUrl({ metricoolBlogId: id }));
  };
  return (
    <Field label="Metricool · planificador de la marca">
      <div style={{ display: 'flex', gap: 8 }}>
        <input className="input" inputMode="url" value={v} placeholder={`Pega la dirección del planificador de ${c.name}`} onChange={(e) => setV(e.target.value)} onBlur={save} />
        {c.metricoolBlogId && <a className="icon-btn" href={plannerUrl(c)} target="_blank" rel="noopener noreferrer" aria-label="Probar enlace"><ExternalLink /></a>}
      </div>
    </Field>
  );
}

function PlanPhoto({ label, value, onChange, keep, fallback }: { label: string; value?: string; onChange: (v?: string) => void; keep?: boolean; fallback?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const url = useMedia(value ?? fallback);
  return (
    <div className="tpl-photo">
      <button type="button" className="tpl-photo-b" onClick={() => ref.current?.click()} aria-label={`Subir ${label}`}>
        {busy ? <span className="muted">Subiendo…</span> : url ? <img src={url} alt="" /> : <span><ImagePlus />{label}</span>}
      </button>
      {value && <button type="button" className="tpl-photo-x" aria-label={`Quitar ${label}`} onClick={() => onChange(undefined)}><X /></button>}
      <input ref={ref} type="file" accept="image/*" hidden onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        setBusy(true);
        try { onChange(await uploadMedia(f, 1800, keep)); } catch { toast('No se ha podido subir'); } finally { setBusy(false); }
      }} />
      <small>{label}{!value && fallback ? ' · de serie' : ''}</small>
    </div>
  );
}

function PlanTemplate({ c, up }: { c: Client; up: (p: Partial<Client>) => void }) {
  const pal = planPalette(c);
  const def = planImgRefs({ ...c, planLogo: undefined, planPhotos: undefined });
  const setPal = (p: string[]) => up({ planPalette: p });
  return (
    <div className="tpl-plan">
      <div className="label">Plan de contenido</div>
      <div className="tpl-colors">
        <label className="tpl-color"><input type="color" value={planMain(c)} onChange={(e) => up({ planColor: e.target.value })} /><span>Color principal</span></label>
      </div>
      <div className="label" style={{ marginTop: 10 }}>Colores del feed</div>
      <div className="tpl-colors">
        {pal.map((col, i) => (
          <span key={i} className="tpl-color sm">
            <input type="color" value={col} onChange={(e) => setPal(pal.map((x, k) => (k === i ? e.target.value : x)))} />
            {pal.length > 2 && <button type="button" aria-label="Quitar color" onClick={() => setPal(pal.filter((_, k) => k !== i))}><X /></button>}
          </span>
        ))}
        {pal.length < 8 && <button type="button" className="chip-btn" onClick={() => setPal([...pal, '#888888'])}><Plus />Color</button>}
      </div>
      <div className="tpl-photos">
        <PlanPhoto keep label="Logo" value={c.planLogo} fallback={def.logo} onChange={(v) => up({ planLogo: v })} />
        <PlanPhoto label="Foto parrilla" value={c.planPhotos?.parrilla} fallback={def.parrilla} onChange={(v) => up({ planPhotos: { ...c.planPhotos, parrilla: v } })} />
        <PlanPhoto label="Foto rodaje 1" value={c.planPhotos?.rodaje1} fallback={def.rodaje1} onChange={(v) => up({ planPhotos: { ...c.planPhotos, rodaje1: v } })} />
        <PlanPhoto label="Foto rodaje 2" value={c.planPhotos?.rodaje2} fallback={def.rodaje2} onChange={(v) => up({ planPhotos: { ...c.planPhotos, rodaje2: v } })} />
      </div>
      <p className="muted" style={{ fontSize: 12, margin: '6px 0 0' }}>El logo mejor en PNG con fondo transparente y en blanco (va sobre el color principal).</p>
    </div>
  );
}

/** Pilares de contenido: de qué hablan las publicaciones de la marca (Banano los reparte en cada plan). */
function Pillars({ c, up }: { c: Client; up: (p: Partial<Client>) => void }) {
  const [list, setList] = useState(c.pillars ?? []);
  useEffect(() => setList(c.pillars ?? []), [c.pillars]);
  const save = (l = list) => up({ pillars: l.filter((p) => p.name.trim()).map((p) => ({ name: p.name.trim(), desc: p.desc?.trim() || undefined, perMonth: p.perMonth || undefined })) });
  const set = (i: number, p: Partial<NonNullable<Client['pillars']>[number]>) => setList(list.map((x, k) => (k === i ? { ...x, ...p } : x)));
  return (
    <div className="pil">
      <div className="label">Pilares de contenido</div>
      <p className="muted" style={{ fontSize: 12.5, margin: '0 0 8px' }}>De qué hablan sus publicaciones. Banano los reparte en cada plan (si ponéis cuántas al mes, lo respeta).</p>
      {list.map((p, i) => (
        <div className="pil-row" key={i}>
          <input className="input" value={p.name} onChange={(e) => set(i, { name: e.target.value })} onBlur={() => save()} placeholder="Ej.: Familia y cenas compartidas" />
          <input className="input" value={p.desc ?? ''} onChange={(e) => set(i, { desc: e.target.value })} onBlur={() => save()} placeholder="Qué entra aquí (opcional)" />
          <input className="input pil-n" type="number" min={0} max={9} value={p.perMonth ?? ''} onChange={(e) => set(i, { perMonth: Number(e.target.value) || undefined })} onBlur={() => save()} placeholder="Al mes" aria-label="Publicaciones al mes" />
          <button type="button" className="icon-btn ghost sm" aria-label="Quitar pilar" onClick={() => { const l = list.filter((_, k) => k !== i); setList(l); save(l); }}><X /></button>
        </div>
      ))}
      <button type="button" className="chip-btn" onClick={() => setList([...list, { name: '' }])}><Plus />Añadir pilar</button>
    </div>
  );
}

/** Lo que ha funcionado: subís un informe (Metricool en CSV o PDF, o capturas de las estadísticas de Instagram) y Banano lo resume. */
function Performance({ c, up }: { c: Client; up: (p: Partial<Client>) => void }) {
  const { state, today } = useStore();
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const perf = c.performance;
  const read = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      const fs = [...files];
      const texts: string[] = [];
      const images: string[] = [];
      for (const f of fs) {
        if (f.type.startsWith('image/')) images.push(await thumbB64(f, 1400));
        else if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) texts.push(await readPdfText(f));
        else texts.push(await f.text());
      }
      const p = await learnPerformance(state, today, c.id, { text: texts.join('\n\n'), images, name: fs.map((f) => f.name).join(', ') });
      up({ performance: p });
      toast(`Banano ya sabe qué funciona en ${c.name}.`);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="perf">
      <div className="perf-h">
        <div className="label">Lo que ha funcionado</div>
        <button type="button" className="btn sm" disabled={busy || !cloudEnabled} onClick={() => file.current?.click()}>{busy ? <Loader2 className="spin" /> : <Plus />}{perf ? 'Actualizar con otro informe' : 'Subir un informe'}</button>
        <input ref={file} type="file" hidden multiple accept=".csv,.txt,.tsv,.pdf,image/*" onChange={(e) => { void read(e.target.files); e.target.value = ''; }} />
      </div>
      {perf ? (
        <div className="perf-b">
          <p style={{ margin: 0 }}>{perf.summary}{perf.period ? <span className="muted"> · {perf.period}</span> : null}</p>
          {perf.top.length > 0 && <ul>{perf.top.map((t) => <li key={t.what}><b>{t.what}</b> — {t.why}</li>)}</ul>}
          {perf.works.length > 0 && <p style={{ margin: 0 }}><b>Funciona:</b> {perf.works.join(' · ')}</p>}
          {perf.avoid.length > 0 && <p style={{ margin: 0 }}><b>Funciona peor:</b> {perf.avoid.join(' · ')}</p>}
          <p className="muted" style={{ fontSize: 12, margin: 0 }}>Del {new Date(perf.at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} · {perf.source} · <button type="button" className="linklike" onClick={() => up({ performance: undefined })}>Borrar</button></p>
        </div>
      ) : (
        <p className="muted" style={{ fontSize: 12.5, margin: 0 }}>
          Exportad el informe de la marca en Metricool (CSV o PDF) o haced capturas de las estadísticas de Instagram, y subidlo aquí. Banano entiende por qué funcionó lo que funcionó y lo tiene en cuenta en los planes, sin repetir lo mismo. No cuesta nada extra.
        </p>
      )}
    </div>
  );
}

/** Receta de edición de la marca (sale en cada «Crear post» y «Crear story»). */
function RecipeEditor({ c }: { c: Client }) {
  const { api } = useStore();
  const r = c.recipe ?? {};
  const [v, setV] = useState(r);
  useEffect(() => setV(c.recipe ?? {}), [c.recipe]);
  const save = () => { const clean = Object.fromEntries(Object.entries(v).filter(([, x]) => (x ?? '').trim())); api.updateClient(c.id, { recipe: Object.keys(clean).length ? clean : undefined }); };
  const f = (k: keyof NonNullable<Client['recipe']>, label: string, ph: string) => (
    <Field label={label}><input className="input" value={v[k] ?? ''} onChange={(e) => setV({ ...v, [k]: e.target.value })} onBlur={save} placeholder={ph} /></Field>
  );
  return (
    <div className="recipe-ed">
      <div className="label">Receta de edición (sale en cada «Crear post»)</div>
      <div className="row2">
        {f('color', 'Color / preset', 'Preset «Cálido 2» en Lightroom · LUT Kodak')}
        {f('fonts', 'Tipografías', 'Títulos: Anton · Texto: Montserrat')}
      </div>
      <div className="row2">
        {f('export', 'Exportar', 'Reels 1080×1920 60 fps · fotos 1080×1350')}
        {f('music', 'Música', 'Latina alegre, sin voz al principio')}
      </div>
      {f('notes', 'Siempre / nunca', 'Logo abajo a la derecha · nunca filtros fríos')}
    </div>
  );
}

function ClientTpl({ c, brands }: { c: Client; brands: { blogId: string; name: string; instagram?: string }[] | null }) {
  const { api } = useStore();
  const up = (p: Partial<Client>) => api.updateClient(c.id, p);
  const [ig, setIg] = useState(c.igUsername ?? '');
  return (
    <Section title={<span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><span className={`dot-sw sw-${c.swatch}`} />{c.name}</span>} sub={[planImgRefs(c).logo && 'Plan ✓', c.hashtags?.length && `${c.hashtags.length} hashtags`, c.ctas?.length && `${c.ctas.length} CTAs`, c.metricoolBlogId && 'Metricool ✓', (c.canvaFeed || c.canvaStories) && 'Canva ✓'].filter(Boolean).join(' · ') || 'Sin plantillas'}>
      <div className="form">
        <div className="row2">
          <Field label="Usuario de Instagram">
            <input className="input" value={ig} onChange={(e) => setIg(e.target.value)} onBlur={() => ig !== (c.igUsername ?? '') && up({ igUsername: ig.replace(/^@/, '') || undefined })} placeholder="big_laverapizza" />
          </Field>
          {brands?.length ? (
            <Field label="Marca en Metricool">
              <select className="select" value={c.metricoolBlogId ?? ''} onChange={(e) => up({ metricoolBlogId: e.target.value || undefined })}>
                <option value="">Sin asociar</option>
                {brands.map((b) => <option key={b.blogId} value={b.blogId}>{b.name}{b.instagram ? ` · @${b.instagram}` : ''}</option>)}
              </select>
            </Field>
          ) : <span />}
        </div>
        <McUrl c={c} up={up} />
        <PlanTemplate c={c} up={up} />
        <Url c={c} up={up} k="canvaFeed" label="Canva · carpeta o diseño del feed" ph={`Enlace de «feed ${c.name}»`} />
        <Url c={c} up={up} k="chatgptPhotoUrl" label="ChatGPT · conversación de edición de fotos" ph={`Enlace de la conversación «Edición de foto» de ${c.name}`} />
        <RecipeEditor c={c} />
        <Url c={c} up={up} k="canvaStories" label="Canva · historias" ph={`Enlace de «historias ${c.name}»`} />
        <Field label="Hashtags guardados"><ListEditor chips items={c.hashtags ?? []} onChange={(hashtags) => up({ hashtags })} placeholder="#onda #pizzanapoletana…" /></Field>
        <Field label="CTAs"><ListEditor items={c.ctas ?? []} onChange={(ctas) => up({ ctas })} placeholder="Reserva por DM 📩" /></Field>
        <Pillars c={c} up={up} />
        <Performance c={c} up={up} />
      </div>
    </Section>
  );
}

export function ClientTemplates() {
  const { state } = useStore();
  const { brands, err } = useBrands();
  return (
    <div className="sections nested">
      <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
        Hashtags y CTAs para preparar las publicaciones. Los enlaces de Canva abren la app de Canva en el móvil.
        {err ? <><br />Metricool: {err}</> : !brands && <><br />Metricool va en modo manual (plan Starter): «Programar» copia el texto y abre el planificador de la marca. Para enlazarlo, abrid en Metricool la Planificación de la marca, copiad la dirección y pegadla aquí.</>}
      </p>
      {state.clients.filter((c) => !c.archived).map((c) => <ClientTpl key={c.id} c={c} brands={brands} />)}
    </div>
  );
}

/** Ficha completa: texto todo lo largo que haga falta; Banano solo lo lee cuando trabaja en esta marca. */
/** Lo que Banano ha sacado de la marca (se ve en el paso «Aprender»). */
function BrandAnalysis({ c }: { c: Client }) {
  const { api } = useStore();
  const a = c.analysis;
  if (!a) return null;
  return (
    <div className="perf-b mem-analysis">
      <p style={{ margin: 0 }}>{a.summary}</p>
      <p style={{ margin: 0 }}><b>Personalidad:</b> {a.personality}</p>
      <p style={{ margin: 0 }}><b>A quién hablan:</b> {a.audience}</p>
      <p style={{ margin: 0 }}><b>Cómo escribir:</b> {a.voice}</p>
      {a.words.length > 0 && <p style={{ margin: 0 }}><b>Sus palabras:</b> {a.words.join(' · ')}</p>}
      {a.avoid.length > 0 && <p style={{ margin: 0 }}><b>Nunca:</b> {a.avoid.join(' · ')}</p>}
      {a.seo.length > 0 && <p style={{ margin: 0 }}><b>Búsquedas locales:</b> {a.seo.join(' · ')}</p>}
      {a.hashtags.length > 0 && <p style={{ margin: 0 }}><b>Hashtags de SEO local:</b> {a.hashtags.join(' ')}</p>}
      {a.gaps && <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>Le falta saber: {a.gaps}</p>}
      <p className="muted" style={{ fontSize: 12, margin: 0 }}>Del {new Date(a.at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} · <button type="button" className="linklike" onClick={() => api.updateClient(c.id, { analysis: undefined })}>Borrar</button></p>
    </div>
  );
}

/** Profesional: pestaña de textos técnicos y base de documentos técnicos de la marca (Banano los lee al escribir). */
function ProBaseEditor({ c }: { c: Client }) {
  const { api } = useStore();
  const pro = c.pro ?? {};
  const up = (p: Partial<NonNullable<Client['pro']>>) => api.updateClient(c.id, { pro: { ...pro, ...p } });
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState(pro.notes ?? '');
  useEffect(() => setNotes(c.pro?.notes ?? ''), [c.pro?.notes]);
  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    const docs = [...(pro.docs ?? [])];
    try {
      for (const f of Array.from(files)) {
        if (f.type !== 'application/pdf' && !f.name.toLowerCase().endsWith('.pdf')) { toast(`«${f.name}» no es un PDF.`); continue; }
        if (docs.some((d) => d.name === f.name && d.size === f.size)) continue;
        let chars: number | undefined;
        try { chars = (await readPdfText(f, 60)).replace(/\s+/g, '').length; } catch { chars = undefined; }
        const ref = await uploadMedia(f, 0, true);
        docs.push({ id: uid(), name: f.name, ref, at: new Date().toISOString(), size: f.size, chars });
      }
      up({ docs });
    } catch (e) {
      toast((e as Error).message || 'No se ha podido subir.');
    } finally {
      setBusy(false);
    }
  };
  const docs = pro.docs ?? [];
  return (
    <div className="pro-base">
      <label className="psu-check">
        <input type="checkbox" checked={!!pro.on} onChange={(e) => up({ on: e.target.checked })} />
        <GraduationCap /> Pestaña «Profesional» en las publicaciones de {c.name}
      </label>
      {pro.on && (
        <>
          <p className="muted" style={{ fontSize: 12.5, margin: 0 }}>
            Para los textos técnicos que van dentro de las fotos (en Canva). Los copys siguen cercanos y con SEO local: lo técnico se queda aquí.
          </p>
          <Field label="Datos técnicos de la marca (Banano los usa ya, solo para no equivocarse)">
            <textarea className="textarea" style={{ minHeight: 70 }} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== (pro.notes ?? '') && up({ notes: notes.trim() || undefined })} placeholder="Nombres correctos de técnicas, qué se puede y qué no se puede prometer, términos que hay que evitar…" />
          </Field>
          <div className="label">Documentos técnicos (PDF)</div>
          {docs.length > 0 && (
            <ul className="pro-docs">
              {docs.map((d) => (
                <li key={d.id}>
                  <FileText />
                  <span><b>{d.name}</b><small>{d.size ? `${Math.max(1, Math.round(d.size / 1024))} KB · ` : ''}{d.chars === undefined ? 'sin comprobar' : d.chars > 200 ? 'texto legible' : 'parece escaneado (habrá que pasarlo a texto)'}</small></span>
                  <button type="button" aria-label="Quitar" onClick={() => { if (confirm(`¿Quitar «${d.name}»?`)) up({ docs: docs.filter((x) => x.id !== d.id) }); }}><X /></button>
                </li>
              ))}
            </ul>
          )}
          <label className={`btn sm${busy ? ' disabled' : ''}`} style={{ alignSelf: 'flex-start' }}>
            {busy ? <Loader2 className="spin" /> : <Plus />}Añadir PDF
            <input type="file" accept="application/pdf,.pdf" multiple hidden disabled={busy} onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
          </label>
          <p className="note" style={{ margin: 0, fontSize: 12.5 }}>
            Banano lee todos estos PDFs (las primeras 40 páginas de cada uno) al escribir los textos de «Profesional», para poner los datos exactos. Los escaneados (0 letras) no se pueden leer: pasadlos a texto.
          </p>
        </>
      )}
    </div>
  );
}

/** Memoria de una marca, por pasos grandes: 1 copys, 2 información, 3 lo más importante, 4 aprender (y extra: profesional). */
function BrandMemory({ c }: { c: Client }) {
  const { api, state, today } = useStore();
  const up = (p: Partial<Client>) => api.updateClient(c.id, p);
  const copies = refCopies(c, state.posts);
  const programmed = programmedCopies(c, state.posts);
  const auto = c.autoKnowledge ?? [];
  const [step, setStep] = useState(1);
  const [brief, setBrief] = useState(c.brief ?? '');
  useEffect(() => setBrief(c.brief ?? ''), [c.brief]);
  const saveBrief = () => { const v = brief.trim() || undefined; if ((v ?? '') !== (c.brief ?? '').trim()) up({ brief: v }); };
  const [busy, setBusy] = useState('');
  const learn = async () => {
    saveBrief();
    const cur = { ...c, brief: brief.trim() || undefined };
    try {
      if (cur.brief || copies.length) {
        setBusy('Banano está leyendo la información y los copys…');
        up({ analysis: await analyzeBrand(state, today, cur) });
      }
      setBusy('Repasando planes, biblioteca y lo que dice el cliente…');
      const add = await learnNow(state, today, { ...cur, learnedAt: undefined });
      up({ autoKnowledge: [...auto, ...add].slice(-40), learnedAt: new Date().toISOString() });
      toast(`Listo: Banano ya conoce ${c.name}${add.length ? ` (+${add.length} cosas nuevas)` : ''}.`);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy('');
    }
  };
  const steps = [
    { n: 1, t: 'Copys', s: copies.length ? `${copies.length} guardados` : 'Pegad copys que os gusten', done: copies.length >= 3 },
    { n: 2, t: 'Información general', s: c.brief ? `${c.brief.length} letras` : 'Todo sobre el sitio', done: (c.brief ?? '').length > 200 },
    { n: 3, t: 'Lo más importante', s: (c.knowledge ?? []).length ? `${(c.knowledge ?? []).length} datos` : 'Lo que nunca puede fallar', done: (c.knowledge ?? []).length > 0 },
    { n: 4, t: 'Aprender', s: c.analysis ? `Hecho el ${new Date(c.analysis.at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}` : 'Un solo botón', done: !!c.analysis },
  ];
  const next = (n: number) => () => setStep(n);
  return (
    <Section
      title={<span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><span className={`dot-sw sw-${c.swatch}`} />{c.name}</span>}
      sub={`${steps.filter((x) => x.done).length} de 4 pasos · ${copies.length} copys`}
    >
      <div className="mem-steps">
        {steps.map((x) => (
          <button key={x.n} type="button" className={`mem-step${step === x.n ? ' on' : ''}${x.done ? ' done' : ''}`} onClick={() => setStep(x.n)}>
            <span className="mem-n">{x.done ? <Check /> : x.n}</span>
            <b>{x.t}</b>
            <small>{x.s}</small>
          </button>
        ))}
        <button type="button" className={`mem-step extra${step === 5 ? ' on' : ''}${c.pro?.on ? ' done' : ''}`} onClick={() => setStep(5)}>
          <span className="mem-n"><GraduationCap /></span>
          <b>Extra: Profesional</b>
          <small>{c.pro?.on ? 'Activado' : 'Solo marcas técnicas'}</small>
        </button>
      </div>

      <div className="mem-panel">
        {step === 1 && (
          <>
            <h4>Paso 1 · Copys de {c.name}</h4>
            <p className="muted">Pegad aquí copys vuestros de esta marca (uno por cuadro). <b>Son el modelo:</b> Banano escribe igual que estos, por encima de todo lo demás. Con 3 o más ya copia vuestro estilo.</p>
            <ListEditor
              multiline
              items={copies.map((x) => x.text)}
              onChange={(v) => up({ lastCopies: [
                ...copies.filter((x) => v.includes(x.text)).map((x) => ({ ...x, ref: true })),
                ...v.filter((text) => !copies.some((x) => x.text === text)).map((text) => ({ at: new Date().toISOString(), text, ref: true })),
                ...programmed.map((x) => ({ ...x, ref: false })),
              ] })}
              placeholder="Pega un copy vuestro de esta marca"
            />
            {programmed.length > 0 && (
              <details className="mem-prog">
                <summary>Programados desde Sunshine ({programmed.length}) · no marcan el estilo</summary>
                <p className="muted">Se guardan para que Banano no los repita. Si uno os encanta, pasadlo a modelo.</p>
                {programmed.map((x) => (
                  <div key={x.at + x.text.slice(0, 20)} className="mem-prog-i">
                    <span>{x.text.length > 220 ? `${x.text.slice(0, 220)}…` : x.text}</span>
                    <button type="button" className="btn sm ghost" onClick={() => up({ lastCopies: (c.lastCopies ?? []).map((y) => (y === x ? { ...y, ref: true } : { ...y, ref: isRefCopy(y, state.posts) })) })}>Usar como modelo</button>
                  </div>
                ))}
              </details>
            )}
            <button type="button" className="btn primary mem-next" onClick={next(2)}>Siguiente: información general</button>
          </>
        )}
        {step === 2 && (
          <>
            <h4>Paso 2 · Información general</h4>
            <p className="muted">Decidle todo lo que queráis del sitio. No hace falta orden: dónde está, quién lo lleva y cómo se llaman, cómo son y cómo hablan, la carta y los precios, las reseñas (TripAdvisor, Google…), la historia del local, el horario…</p>
            <textarea className="textarea" style={{ minHeight: 200 }} value={brief} onChange={(e) => setBrief(e.target.value)} onBlur={saveBrief} placeholder={`Todo sobre ${c.name}…`} />
            <button type="button" className="btn primary mem-next" onClick={() => { saveBrief(); setStep(3); }}>Siguiente: lo más importante</button>
          </>
        )}
        {step === 3 && (
          <>
            <h4>Paso 3 · Lo más importante</h4>
            <p className="muted">Lo que nunca puede fallar: datos exactos, cómo se hace algo, el tono, y lo que no hay que decir nunca. Una cosa por cuadro.</p>
            <ListEditor multiline items={c.knowledge ?? []} onChange={(knowledge) => up({ knowledge })} placeholder="Las masas fermentan 48 h · Nunca decir «barato» · El domingo cierran…" />
            <button type="button" className="btn primary mem-next" onClick={next(4)}>Siguiente: aprender</button>
          </>
        )}
        {step === 4 && (
          <>
            <h4>Paso 4 · Aprender</h4>
            <p className="muted">Un solo botón: Banano lee los copys, la información y lo más importante, saca la personalidad de {c.name} y repasa los planes, la biblioteca y lo que dice el cliente. Pulsadlo cada vez que cambiéis algo.</p>
            <button type="button" className="btn primary mem-learn" disabled={!!busy || !cloudEnabled} onClick={() => void learn()}>
              {busy ? <Loader2 className="spin" /> : <Brain />}{busy || (c.analysis ? 'Volver a aprender' : 'Aprender')}
            </button>
            {!cloudEnabled && <p className="muted" style={{ fontSize: 12.5 }}>En la vista previa Banano no está conectado.</p>}
            <BrandAnalysis c={c} />
            {auto.length > 0 && (
              <div className="mem-auto">
                <div className="label">Lo que ha aprendido solo{c.learnedAt ? ` · ${new Date(c.learnedAt).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}` : ''}</div>
                <ul className="mem-auto-list">
                  {auto.map((k) => (
                    <li key={k.at + k.text}>
                      <span>{k.text}</span>
                      <button type="button" aria-label="Olvidar" onClick={() => up({ autoKnowledge: auto.filter((x) => x !== k) })}><X /></button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
        {step === 5 && <ProBaseEditor c={c} />}
      </div>
    </Section>
  );
}

export function AssistantMemory() {
  const { state } = useStore();
  return (
    <div className="sections nested">
      <p className="muted" style={{ fontSize: 13.5, marginTop: 0 }}>
        Elegid una marca y seguid los 4 pasos: copys, información, lo más importante y «Aprender». Banano lo usa para escribir copys y planes.
      </p>
      {state.clients.filter((c) => !c.archived).map((c) => <BrandMemory key={c.id} c={c} />)}
    </div>
  );
}

/** Conectar Metricool por su MCP (funciona con el plan Starter): una vez, entrando en Metricool y aceptando. */
/** Lo que Metricool deja enviar desde Sunshine (lo demás se termina con el aviso al móvil). */
function McCaps() {
  const [c, setC] = useState<{ fields: Record<string, boolean>; tools?: string[]; technical?: unknown; last?: { at: string; ok: boolean; error?: string } | null } | null>(null);
  useEffect(() => {
    apiFetch('/api/metricool/capabilities', undefined, 'GET').then(async (r) => r?.ok && setC(await r.json())).catch(() => undefined);
  }, []);
  if (!c) return null;
  const names: Record<string, string> = { location: 'ubicación', music: 'música de reels', trial: 'reels de prueba', cover: 'portada del reel', aiLabel: 'etiqueta de IA', paid: 'colaboración pagada', userTags: 'etiquetar personas', firstComment: 'primer comentario', collaborators: 'colaboradores' };
  const yes = Object.keys(names).filter((k) => c.fields[k]);
  const no = Object.keys(names).filter((k) => !c.fields[k]);
  return (
    <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>
      Metricool deja enviar desde Sunshine: {yes.map((k) => names[k]).join(', ') || '—'}.{no.length ? ` Con aviso al móvil: ${no.map((k) => names[k]).join(', ')}.` : ''}{' '}
      <button type="button" className="linklike" onClick={async () => {
        await navigator.clipboard?.writeText(JSON.stringify({ ultimoIntento: c.last ?? null, herramientas: c.technical ?? c.tools ?? {} }, null, 1)).catch(() => undefined);
        toast('Copiado: pegádselo a Claude si algo de Metricool falla.');
      }}>Copiar datos técnicos (para Claude)</button>
      {c.last && (
        <span className={`mc-last${c.last.ok ? ' ok' : ''}`}>
          Último intento de programar ({new Date(c.last.at).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}): {c.last.ok ? 'bien ✓' : `falló · ${c.last.error ?? ''}`}
        </span>
      )}
    </p>
  );
}

function MetricoolConnect() {
  const [st, setSt] = useState<{ api: boolean; mcp: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => apiFetch('/api/metricool/status', undefined, 'GET').then(async (r) => r?.ok && setSt(await r.json())).catch(() => undefined);
  useEffect(() => {
    if (!cloudEnabled) return;
    void load();
    const q = new URLSearchParams(location.search).get('metricool');
    if (q) {
      toast(q === 'ok' ? '¡Metricool conectado! Ya se programa directamente desde Sunshine.' : `Metricool: ${q}`);
      history.replaceState(null, '', location.pathname + location.hash);
    }
  }, []);
  const connect = async () => {
    setBusy(true);
    try {
      const r = await apiFetch('/api/metricool/connect', {});
      const j = await r?.json().catch(() => ({}));
      if (!r?.ok || !j?.url) throw new Error(j?.error ?? 'No se ha podido empezar');
      location.href = j.url;
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  };
  const off = async () => {
    if (!confirm('¿Desconectar Metricool? Programar volverá a ser copiando el texto a mano.')) return;
    await apiFetch('/api/metricool/disconnect', {});
    void load();
  };
  return (
    <div className="mc-conn">
      <div className="mc-conn-h">
        <b>Metricool</b>
        {st && <span className={`pill ${st.api || st.mcp ? 'ok' : ''}`}>{st.api ? 'Conectado (API)' : st.mcp ? 'Conectado' : 'Sin conectar'}</span>}
      </div>
      {!cloudEnabled ? (
        <p className="muted" style={{ margin: 0 }}>En la vista previa no se puede conectar.</p>
      ) : st?.api ? (
        <p className="muted" style={{ margin: 0 }}>Conectado con la API (plan Advanced).</p>
      ) : st?.mcp ? (
        <>
          <p style={{ margin: 0 }}>Sunshine programa directamente en Metricool, propone la mejor hora para los posts y lee las estadísticas de Instagram cada semana.</p>
          <McCaps />
          <button className="btn sm ghost" style={{ justifySelf: 'start' }} onClick={off}>Desconectar</button>
        </>
      ) : (
        <>
          <p style={{ margin: 0 }}>Con vuestro plan (Starter) se puede conectar igual, por la conexión que Metricool da a los asistentes. Al pulsar, se abre Metricool: entráis con vuestra cuenta y aceptáis. Vuestra contraseña solo se escribe en Metricool.</p>
          <button className="btn primary" style={{ justifySelf: 'start' }} disabled={busy} onClick={connect}>{busy ? <Loader2 className="spin" /> : <ExternalLink />}Conectar Metricool</button>
        </>
      )}
    </div>
  );
}

/** ¿Banano tiene su clave puesta en Cloudflare? (lo dice el servidor, sin enseñar la clave) */
function BananoStatus() {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    if (!cloudEnabled) return;
    fetch('/api/health').then((r) => r.json()).then((j) => setOk(!!j?.secrets?.ANTHROPIC_API_KEY)).catch(() => undefined);
  }, []);
  return (
    <div className="mc-conn">
      <div className="mc-conn-h">
        <b>Banano (el ayudante)</b>
        {ok !== null && <span className={`pill ${ok ? 'ok' : ''}`}>{ok ? 'Conectado' : 'Sin clave'}</span>}
      </div>
      {ok === false ? (
        <p style={{ margin: 0 }}>Falta la clave <code>ANTHROPIC_API_KEY</code> en Cloudflare (sunshine → Settings → Variables and Secrets → tipo Secret). Se crea en console.anthropic.com → API Keys.</p>
      ) : (
        <p className="muted" style={{ margin: 0 }}>{ok ? 'Todo listo: la clave está guardada en Cloudflare.' : 'Comprobando…'}</p>
      )}
    </div>
  );
}

/** Dónde se guardan los vídeos y hasta qué tamaño. */
function VideoStorage() {
  const [l, setL] = useState<{ r2?: boolean; maxMB?: number } | null>(null);
  useEffect(() => {
    if (!cloudEnabled) return;
    void apiFetch('/api/media/limits', {}).then((r) => (r?.ok ? r.json() : null)).then(setL).catch(() => setL(null));
  }, []);
  return (
    <div className="conn-line">
      <b>Vídeos</b>
      <span className="muted">
        {!cloudEnabled ? 'En la vista previa se guardan en este navegador.'
          : !l ? 'Comprobando…'
          : l.r2 ? 'Vídeos grandes activados (Cloudflare R2): se suben por trozos, sin límite práctico.'
          : `Hasta ${l.maxMB ?? 50} MB por archivo.`}
        {' '}Los vídeos de lo ya publicado se borran solos 7 días después (Metricool tiene su copia); las fotos se quedan.
      </span>
    </div>
  );
}

/** Qué modelo de Claude usa Banano: uno para lo que escribe y otro para lo rápido. Se guarda para los dos. */
function BananoModels() {
  const [v, setV] = useState<Record<AiGroup, AiTier> | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!cloudEnabled) return setV({ ...AI_DEFAULT });
    void apiFetch('/api/ai/models', {}).then((r) => (r?.ok ? r.json() : null)).then((x) => setV(x ?? { ...AI_DEFAULT })).catch(() => setV({ ...AI_DEFAULT }));
  }, []);
  const set = async (g: AiGroup, t: AiTier) => {
    if (!v) return;
    const next = { ...v, [g]: t };
    setV(next);
    if (!cloudEnabled) return;
    setBusy(true);
    try { await apiFetch('/api/ai/models', { set: next }); toast('Guardado: Banano ya usa ese modelo.'); } catch { toast('No se ha podido guardar.'); } finally { setBusy(false); }
  };
  const row = (g: AiGroup, title: string, what: string) => (
    <div className="ai-row">
      <div><b>{title}</b><small>{what}</small></div>
      <div className="pk-chips" role="group" aria-label={title}>
        {((g === 'escribir' ? ['sonnet', 'opus'] : ['haiku', 'sonnet', 'opus']) as AiTier[]).map((t) => (
          <button key={t} type="button" disabled={busy || !v} aria-pressed={v?.[g] === t} onClick={() => void set(g, t)}>{t === 'haiku' ? 'Haiku' : t === 'sonnet' ? 'Sonnet' : 'Opus'}</button>
        ))}
      </div>
    </div>
  );
  return (
    <div className="conn-line ai-models">
      <b>Modelo de Banano</b>
      {row('escribir', 'Para escribir y crear', 'Copys, planes, Profesional, textos de historias, memoria de la marca, ideas, estilo de historias y Canva')}
      {row('resto', 'Para lo rápido', 'Chat, repartir archivos, encajar copys, guion de rodaje, «Esta no me gusta» e historias de reserva')}
      <span className="muted" style={{ fontSize: 12 }}>Para escribir, nunca Haiku. Sonnet: escribe muy bien · Opus: el mejor (el doble de caro que Sonnet) · Haiku, solo para lo rápido. Lo que se repite se guarda en caché y sale más barato.</span>
    </div>
  );
}

/** Saldo de Banano: cuánto habéis recargado y cuánto lleva gastado (aviso al 95 %). */
export function BananoBudget() {
  const [s, setS] = useAiSpend();
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const r = spendRatio(s);
  const save = async () => {
    const n = Number(amount.replace(',', '.'));
    if (!(n > 0)) return toast('Escribid cuánto habéis recargado (por ejemplo 20).');
    setBusy(true);
    try { setS(await setBudget(n)); setAmount(''); toast('Apuntado. Os aviso cuando llevéis el 95 %.'); } catch { toast('No se ha podido guardar.'); } finally { setBusy(false); }
  };
  return (
    <div className="ai-budget">
      <b>Saldo de Banano</b>
      {s?.budget ? (
        <>
          <div className="ai-bar" aria-hidden="true"><i className={r! >= 0.95 ? 'bad' : r! >= 0.8 ? 'warn' : ''} style={{ width: `${Math.min(100, r! * 100)}%` }} /></div>
          <span className="muted">Gastado {s.spent.toFixed(2)} $ de {s.budget} $ ({Math.round(r! * 100)} %) desde la última recarga{s.since ? ` (${new Date(s.since).toLocaleDateString('es-ES')})` : ''}.</span>
        </>
      ) : (
        <span className="muted">Apuntad cuánto recargáis y os aviso (en la app y con una notificación) cuando hayáis gastado el 95 %.</span>
      )}
      <div className="ai-budget-in">
        <input className="input" inputMode="decimal" placeholder="Lo que habéis recargado, en $" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Cantidad recargada en dólares" />
        <button className="btn primary" disabled={busy || !cloudEnabled} onClick={() => void save()}>He recargado</button>
      </div>
      <span className="muted" style={{ fontSize: 12 }}>Anthropic no deja leer el saldo con la clave, así que Sunshine suma lo que cuesta cada respuesta. Puede variar unos céntimos respecto a la consola.</span>
    </div>
  );
}

export function Connections() {
  return (
    <div>
      <Diagnostics />
      <BananoStatus />
      <BananoModels />
      <BananoBudget />
      <MetricoolConnect />
      <VideoStorage />
      <p className="muted" style={{ fontSize: 12.5, marginBottom: 0 }}>Las claves nunca se escriben en la app ni en el chat: solo en Cloudflare.</p>
    </div>
  );
}

export function CelebrateSettings() {
  const [c, setC] = useState<CelebrateCfg>(loadCelebrate);
  const set = (p: Partial<CelebrateCfg>) => {
    const n = { ...c, ...p };
    setC(n);
    saveCelebrate(n);
  };
  return (
    <div style={{ marginTop: 18 }}>
      <div className="label">Al completar algo (en este dispositivo)</div>
      <label className="check-line"><input type="checkbox" checked={c.sound} onChange={(e) => { set({ sound: e.target.checked }); if (e.target.checked) playSfx('subido'); }} /> Sonido de celebración</label>
      <label className="check-line"><input type="checkbox" checked={c.confetti} onChange={(e) => set({ confetti: e.target.checked })} /> Confeti</label>
      <label className="check-line"><input type="checkbox" checked={c.notify} onChange={(e) => set({ notify: e.target.checked })} /> Notificación de «¡Felicidades!»</label>
      <div className="chips-row" style={{ marginTop: 6 }}>
        <span className="muted" style={{ fontSize: 12.5 }}>Escuchar:</span>
        <button className="chip-btn" onClick={() => playSfx('terminado')}>Terminado</button>
        <button className="chip-btn" onClick={() => playSfx('programado')}>Programado</button>
        <button className="chip-btn" onClick={() => playSfx('subido')}>Subido</button>
      </div>
    </div>
  );
}
