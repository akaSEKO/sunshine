// Creador: herramientas por marca. De momento, «Historias»: fotos con texto arriba y abajo, como las nuestras.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Brain, CalendarCheck, Layers, Check, Download, ThumbsDown, ImagePlus, Images, Loader2, Palette, RefreshCw, Sparkles, Trash2, Undo2, Wand2, X, ChevronRight } from 'lucide-react';
import { BrandChips } from '../components/BrandChips';
import { useBrandPick } from '../lib/brandPick';
import { useStore } from '../store/store';
import type { Client, StoryBlock, StoryDesign, StoryFont, StoryKit, StoryTemplate } from '../domain/types';
import { planImgRefs, planMain } from '../domain/plans';
import { assignTopics, breakfastHours, finishDesign, hasMeals, pickExamples, storyKitOf, WD } from '../domain/storyKits';
import { addDays, fmtShort, weekday } from '../domain/dates';
import { usePlanImgs } from '../components/PlanDoc';
import { DaysPicker, Field, Modal, Seg, toast, BackLink } from '../components/ui';
import { go as goTo, href } from '../router';
import { uploadMedia, useMedia, resolveMedia } from '../lib/media';
import { cloudEnabled } from '../lib/supabase';
import { learnStoryStyle, storyTexts } from '../lib/assistant';
import { canvasBlob, drawStory, fixTemplate, fontAvailable, loadStoryFonts, openImage, STORY_FONTS, thumbB64 } from '../lib/storyRender';
import { anim, buzz, POP } from '../lib/motion';
import { ui } from '../lib/uisound';
import { StoryCanvas, useStoryImage, type Role, type Side } from '../components/StoryCanvas';
import { CanvaImport, canvaDesignInfo, canvaStatus } from '../components/CanvaImport';
import { StoryFix } from '../components/StoryFix';
import { StoryBatch } from './StoryBatch';
import { markStoryDone, scheduleStory, storyRuleOf, storyTimeOf } from '../lib/storySchedule';

/** Marcas que ya tienen el creador preparado (todas pueden entrar; las preparadas salen primero). */
const READY = ['sabor'];
const isReady = (c: Client) => READY.includes(c.id) || !!c.storyKit?.template || !!c.storyKit?.examples?.length;

export default function Creator({ id, tool }: { id?: string; tool?: string }) {
  const { state } = useStore();
  const client = id ? state.clients.find((c) => c.id === id) : undefined;
  if (id && id !== 'lote' && !client) return <section className="card"><p>Esta marca no existe. <a href="#creador">Volver</a></p></section>;
  if (id === 'lote') return <StoryBatch />;
  if (client && tool === 'historias') return <StoryCreator client={client} />;
  if (client) return <BrandTools client={client} />;
  return <Brands />;
}

/* ---------- Marcas ---------- */
function BrandCard({ c, i }: { c: Client; i: number }) {
  const imgs = usePlanImgs(c);
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    anim(ref.current, [{ opacity: 0, translate: '0 18px', scale: 0.92 }, { opacity: 1, translate: '0 0', scale: 1 }], { ...POP, delay: 40 + i * 45, fill: 'backwards' });
  }, [i]);
  const n = c.storyKit?.refs.length ?? 0;
  return (
    <a ref={ref} className={`cr-brand${isReady(c) ? '' : ' fresh'}`} href={href({ name: 'creador', id: c.id })} style={{ background: planMain(c) }} onClick={() => ui('tap')}>
      {imgs.logo ? <img src={imgs.logo} alt="" /> : <b>{c.name}</b>}
      <small>{c.name}{isReady(c) ? (n ? ` · ${n} ejemplos` : '') : ' · sin ejemplos'}</small>
    </a>
  );
}

function Brands() {
  const { state } = useStore();
  const [brand] = useBrandPick();
  const clients = state.clients.filter((c) => !c.archived);
  const one = brand !== 'all' ? clients.find((c) => c.id === brand) : undefined;
  const pickRef = useRef<HTMLDivElement>(null);
  const tools: { k: string; t: string; d: string; icon: typeof Layers; c: string; c2: string; go: () => void }[] = [
    { k: 'lote', t: 'Historias en lote', d: 'Varias marcas a la vez: soltad las fotos y salen 2 semanas de historias', icon: Layers, c: '#ffd36b', c2: '#ff9f1c', go: () => goTo({ name: 'creador', id: 'lote' }) },
    { k: 'historias', t: one ? `Historias de ${one.name}` : 'Historias de una marca', d: one ? 'Fotos con texto, con su estilo' : 'Elegid la marca abajo', icon: Images, c: '#ff9cc6', c2: '#ff5c9a', go: () => (one ? goTo({ name: 'creador', id: one.id, tool: 'historias' }) : pickRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })) },
    { k: 'foto', t: 'Edición de foto', d: 'Retoques con vuestras conversaciones de ChatGPT', icon: Wand2, c: '#a9b8ff', c2: '#5468ff', go: () => goTo({ name: 'fotos' }) },
  ];
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Creador</h1>
        </div>
      </div>
      <BrandChips />
      <div className="crt-list">
        {tools.map((t) => {
          const I = t.icon;
          return (
            <button key={t.k} type="button" className="crt-item" onClick={() => { ui('enter'); t.go(); }}>
              <span className="app-ic" style={{ ['--c' as string]: t.c, ['--c2' as string]: t.c2, width: 48, height: 48, borderRadius: 15 }}><I size={22} color="#fff" /></span>
              <span><b>{t.t}</b><small>{t.d}</small></span>
              <ChevronRight className="crt-chev" />
            </button>
          );
        })}
      </div>
      {!one && (
        <div ref={pickRef}>
          <h3 className="crt-pick-h">Elige la marca</h3>
          <div className="cr-brands">
            {[...clients].sort((a, b) => Number(isReady(b)) - Number(isReady(a))).map((c, i) => <BrandCard key={c.id} c={c} i={i} />)}
          </div>
        </div>
      )}
    </>
  );
}

/* ---------- Herramientas de una marca ---------- */
function BrandTools({ client }: { client: Client }) {
  const tiles = [
    {
      key: 'historias', label: 'Historias', sub: isReady(client) ? 'Subid las fotos y salen hechas' : 'Fotos con texto, como las vuestras', icon: Images, c: '#ff9cc6', c2: '#ff5c9a',
    },
  ];
  return (
    <>
      <BackLink to={{ name: 'creador' }}>Creador</BackLink>
      <div className="page-head">
        <div>
          <p className="kicker">Creador</p>
          <h1>{client.name}</h1>
        </div>
      </div>
      <div className="cr-tools">
        {tiles.map((t, i) => {
          const Icon = t.icon;
          return (
            <a key={t.key} className="cr-tool" href={href({ name: 'creador', id: client.id, tool: t.key })} onClick={() => { ui('enter'); buzz(8); }}
              ref={(el) => { if (el && !el.dataset.in) { el.dataset.in = '1'; anim(el, [{ opacity: 0, scale: 0.7 }, { opacity: 1, scale: 1 }], { ...POP, delay: 60 + i * 60, fill: 'backwards' }); } }}>
              <span className="app-ic" style={{ ['--c' as string]: t.c, ['--c2' as string]: t.c2, width: 64, height: 64, borderRadius: 20 }}><Icon size={28} color="#fff" strokeWidth={2} /></span>
              <span><b>{t.label}</b><small>{t.sub}</small></span>
            </a>
          );
        })}
      </div>
    </>
  );
}

/* ---------- Historias ---------- */
export type Topic = NonNullable<StoryDesign['topic']>;
export interface Item { id: string; file: File; date: string; topic: Topic; design: StoryDesign; src?: 'vuestra' | 'nueva'; edited?: boolean; thumb?: string; thumbKey?: string; ok?: boolean }
type Mode = 'vuestras' | 'mitad' | 'nuevas';

/** Logo de la marca listo para dibujar. */
export function useLogo(client: Client, t: StoryTemplate) {
  const [logo, setLogo] = useState<ImageBitmap | HTMLImageElement | null>(null);
  const ref = t.logo ?? planImgRefs(client).logo;
  useEffect(() => {
    let alive = true;
    (async () => {
      const u = ref ? await resolveMedia(ref) : undefined;
      const im = u ? await openImage(u).catch(() => null) : null;
      if (alive) setLogo(im);
    })();
    return () => { alive = false; };
  }, [ref]);
  return logo;
}

function StoryCreator({ client }: { client: Client }) {
  const { state, api, today } = useStore();
  const saved = client.storyKit;
  const kit = useMemo(() => storyKitOf(client.id, saved), [client.id, saved]);
  const t = useMemo(() => fixTemplate(kit.template), [kit.template]);
  const logo = useLogo(client, t);
  const [tab, setTab] = useState<'crear' | 'estilo'>(kit.template || kit.refs.length ? 'crear' : 'estilo');
  const setKit = (p: Partial<StoryKit>) => api.updateClient(client.id, { storyKit: { refs: [], ...saved, ...p } });
  return (
    <>
      <BackLink to={{ name: 'creador', id: client.id }}>{client.name}</BackLink>
      <div className="page-head">
        <div>
          <p className="kicker">Creador · {client.name}</p>
          <h1>Historias</h1>
        </div>
        <Seg value={tab} onChange={(v) => { ui('tab'); setTab(v); }} options={[{ v: 'crear', l: 'Crear' }, { v: 'estilo', l: 'Estilo y ejemplos' }]} />
      </div>
      {tab === 'crear'
        ? <Create client={client} kit={kit} t={t} logo={logo} onStyle={() => setTab('estilo')} setKit={setKit} />
        : <StyleTab client={client} kit={kit} saved={saved} t={t} logo={logo} setKit={setKit} today={today} state={state} />}
    </>
  );
}

/* Estilo: ejemplos (la memoria), aprender, plantilla, textos y reglas */
function RefThumb({ src, onDel }: { src: string; onDel: () => void }) {
  const url = useMedia(src);
  return (
    <div className="cr-ref">
      {url ? <img src={url} alt="" /> : <span />}
      <button aria-label="Quitar este ejemplo" onClick={onDel}><X /></button>
    </div>
  );
}

const fontKey = (f: StoryFont) => `${f.family}|${f.weight}|${f.italic ? 'i' : ''}`;
const FONT_OPTS = STORY_FONTS.flatMap((f) => f.weights.flatMap((w) => (f.italic ? [false, true] : [false]).map((it) => ({
  k: `${f.family}|${w}|${it ? 'i' : ''}`,
  l: `${f.label} ${w === 400 ? '' : w === 300 ? 'fina' : w === 700 ? 'negrita' : 'extranegrita'}${it ? ' cursiva' : ''}`.replace(/\s+/g, ' ').trim(),
}))));
/** Tipografía: las de serie, o cualquier otra por su nombre (Google Fonts) o subiendo el archivo (.ttf, .otf, .woff2). */
function FontPicker({ f, onChange }: { f: StoryFont; onChange: (p: Partial<StoryFont>) => void }) {
  const bundled = FONT_OPTS.some((o) => o.k === fontKey(f)) && !f.src;
  const [other, setOther] = useState(!bundled);
  const [name, setName] = useState(bundled ? '' : f.family);
  const [w, setW] = useState(f.weight || 400);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const tryName = async () => {
    if (!name.trim()) return;
    setBusy(true); setMsg('');
    const cand: StoryFont = { ...f, family: name.trim(), weight: w, src: undefined };
    const ok = await fontAvailable(cand).catch(() => false);
    setBusy(false);
    if (ok) { onChange({ family: cand.family, weight: w, src: undefined }); setMsg('✓ Cargada de Google Fonts'); }
    else setMsg('No está en Google Fonts con ese nombre. Si es de Canva o de pago, subid el archivo de la fuente.');
  };
  const upload = async (fl: FileList | null) => {
    const x = fl?.[0];
    if (!x) return;
    if (!/\.(ttf|otf|woff2?)$/i.test(x.name)) return toast('Tiene que ser un archivo de fuente (.ttf, .otf o .woff2).');
    setBusy(true);
    try {
      const ref = await uploadMedia(x, 0, true);
      const family = name.trim() || x.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
      onChange({ family, weight: w, src: ref });
      setName(family);
      setMsg('✓ Fuente subida (solo la usáis vosotros)');
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="font-pick">
      <select className="select" value={other ? '__otra' : fontKey(f)} onChange={(e) => {
        if (e.target.value === '__otra') return setOther(true);
        setOther(false);
        const [family, ww, it] = e.target.value.split('|');
        onChange({ family, weight: Number(ww), italic: it === 'i', src: undefined });
      }}>
        {FONT_OPTS.map((o) => <option key={o.k} value={o.k}>{o.l}</option>)}
        <option value="__otra">{bundled ? 'Otra tipografía…' : `${f.family}${f.src ? ' (subida)' : ''}`}</option>
      </select>
      {other && (
        <div className="font-other">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre exacto (p. ej. Archivo Black)" onKeyDown={(e) => e.key === 'Enter' && void tryName()} />
          <select className="select" value={w} onChange={(e) => setW(Number(e.target.value))} aria-label="Grosor">
            {[300, 400, 500, 600, 700, 800, 900].map((x) => <option key={x} value={x}>{x === 400 ? 'Normal' : x < 400 ? 'Fina' : x >= 800 ? 'Extranegrita' : x === 700 ? 'Negrita' : 'Seminegrita'}</option>)}
          </select>
          <button type="button" className="btn sm" disabled={busy} onClick={() => void tryName()}>{busy ? <Loader2 className="spin" /> : null}Probar</button>
          <button type="button" className="btn sm ghost" disabled={busy} onClick={() => file.current?.click()}>Subir archivo</button>
          <input ref={file} type="file" accept=".ttf,.otf,.woff,.woff2" hidden onChange={(e) => { void upload(e.target.files); e.target.value = ''; }} />
          {msg && <small className="muted">{msg}</small>}
        </div>
      )}
    </div>
  );
}

export const designLine = (d: StoryDesign) => {
  const b = (x?: StoryDesign['top']) => (x ? [x.intro, x.title?.toUpperCase(), x.info].filter(Boolean).join(' · ') : '');
  return [b(d.top), b(d.bottom)].filter(Boolean).join('  ⟶  ').replace(/\{(dia|DIA)\}/gi, '[día]').replace(/\{h[-hc]?\}/gi, '[horario]');
};

function StyleTab({ client, kit, saved, t, logo, setKit, today, state }: { client: Client; kit: StoryKit; saved?: StoryKit; t: StoryTemplate; logo: ImageBitmap | HTMLImageElement | null; setKit: (p: Partial<StoryKit>) => void; today: string; state: any }) {
  const [busy, setBusy] = useState<'' | 'up' | 'learn'>('');
  const [prog, setProg] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const refs = saved?.refs ?? [];
  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy('up');
    const out = [...refs];
    try {
      const list = [...files].slice(0, 80);
      for (let i = 0; i < list.length; i++) {
        setProg(`${i + 1}/${list.length}`);
        out.push(await uploadMedia(list[i], 1080));
      }
      setKit({ refs: out.slice(-80) });
      toast(`${list.length} ejemplos guardados.`);
    } catch (e) {
      setKit({ refs: out });
      toast('No se han podido subir todas: ' + (e as Error).message);
    } finally {
      setBusy('');
      setProg('');
    }
  };
  const learn = async () => {
    setBusy('learn');
    try {
      // Hasta 64 ejemplos, en tandas de 16 (la primera dice el estilo; todas transcriben sus textos)
      const all = refs.length <= 64 ? refs : refs.filter((_, i) => i % Math.ceil(refs.length / 64) === 0).slice(0, 64);
      const chunks: string[][] = [];
      for (let i = 0; i < all.length; i += 16) chunks.push(all.slice(i, i + 16));
      if (!chunks.length) throw new Error('No hay ejemplos que leer.');
      const notes = [kit.rules, kit.keep && `No cambia nunca: ${kit.keep}`, kit.vary && `Varía: ${kit.vary}`].filter(Boolean).join('\n');
      let first: Awaited<ReturnType<typeof learnStoryStyle>> | null = null;
      const found: StoryDesign[] = [];
      for (let c = 0; c < chunks.length; c++) {
        setProg(chunks.length > 1 ? `Banano está leyendo… ${Math.min(all.length, (c + 1) * 16)}/${all.length}` : '');
        const imgs: string[] = [];
        for (const r of chunks[c]) {
          const u = await resolveMedia(r);
          if (u) imgs.push(await thumbB64(u, 560));
        }
        if (!imgs.length) continue;
        const r = await learnStoryStyle(state, today, client.id, imgs, notes);
        first ??= r;
        for (const e of r.examples ?? []) if (!found.some((x) => designLine(x) === designLine(e))) found.push(e);
      }
      if (!first) throw new Error('No hay ejemplos que leer.');
      const r = first;
      // Las tipografías que habéis elegido vosotros (por nombre o subidas) no se tocan
      const mine = (cur: StoryFont) => !!cur.src || !STORY_FONTS.some((f) => f.family === cur.family);
      const role = (k: 'intro' | 'title' | 'info') => (mine(t[k]) ? t[k] : r[k] ?? t[k]);
      setKit({
        template: fixTemplate({ ...t, intro: role('intro'), title: role('title'), info: role('info'), color: r.color ?? t.color, accent: r.accent ?? t.accent, shade: (r.shade as StoryTemplate['shade']) ?? t.shade }),
        examples: found.length ? found.slice(0, 80) : saved?.examples,
        rules: saved?.rules?.trim() ? saved.rules : r.rules,
        summary: r.summary,
        fontsSeen: r.fontsSeen,
        layout: r.layout,
        learnedAt: new Date().toISOString(),
        fresh: 0,
      });
      ui('pick');
      toast('¡Aprendido! Revisa la plantilla y los textos.');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy('');
      setProg('');
    }
  };
  const setT = (p: Partial<StoryTemplate>) => setKit({ template: { ...t, ...p } });
  const setRole = (k: 'intro' | 'title' | 'info', p: Partial<StoryFont>) => setT({ [k]: { ...t[k], ...p } });
  const sample = useMemo(() => finishDesign(kit.examples?.find((e) => e.top && e.bottom) ?? kit.examples?.[0] ?? { top: { intro: '¡Buenos días!', title: 'Hoy hay desayunos', info: 'Te esperamos' } }, 2, kit.examples?.[0]?.topic ?? 'otro'), [kit.examples]);
  const examples = kit.examples ?? [];

  return (
    <div className="cr-style">
      <section className="card">
        <div className="card-h"><h2>Plantilla</h2><button className="btn sm ghost" onClick={() => setKit({ template: undefined })}><RefreshCw />{saved?.template ? 'Volver a la de serie' : 'De serie'}</button></div>
        <div className="cr-design">
          <div className="sc-stage">
            <TemplateCanvas client={client} kit={kit} t={t} logo={logo} design={sample} onGuide={(w, y) => setT(w === 'top' ? { top: Math.max(120, Math.min(420, y)) } : { bottom: Math.max(1500, Math.min(1860, y)) })} />
            <p className="sc-tip">Arrastra las líneas discontinuas: el texto nunca pasa de ahí</p>
          </div>
          <div className="form">
            {([['intro', 'Frase de entrada'], ['title', 'Titular'], ['info', 'Línea pequeña (horario)']] as const).map(([k, l]) => (
              <div key={k} className="row2">
                <Field label={l}>
                  <FontPicker f={t[k]} onChange={(p) => setRole(k, p)} />
                </Field>
                <label className="check-line" style={{ alignSelf: 'end', paddingBottom: 10 }}><input type="checkbox" checked={!!t[k].upper} onChange={(e) => setRole(k, { upper: e.target.checked })} />MAYÚSCULAS</label>
              </div>
            ))}
            <div className="cr-sizes">
              <span className="muted">Tamaños de letra (como en Canva, historia de 1080 × 1920):</span>
              {(['Entrada', 'Titular', 'Línea pequeña'] as const).map((l, k) => (
                <label key={l}>{l}
                  <input className="input" type="number" min={16} max={240} value={t.sizes.normal[k]} onChange={(e) => {
                    const v = Math.max(16, Math.min(240, Number(e.target.value) || 0));
                    if (!v) return;
                    const r = v / t.sizes.normal[k];
                    const sizes = Object.fromEntries(Object.entries(t.sizes).map(([key, arr]) => [key, arr.map((x, j) => (j === k ? (key === 'normal' ? v : Math.round(x * r)) : x))])) as StoryTemplate['sizes'];
                    setT({ sizes });
                  }} />
                </label>
              ))}
            </div>
            <div className="cr-colors">
              <label>Texto <input type="color" value={t.color} onChange={(e) => setT({ color: e.target.value })} /></label>
              <label>Círculos y líneas <input type="color" value={t.accent} onChange={(e) => setT({ accent: e.target.value })} /></label>
            </div>
            <div className="sc-row">
              <span>Logo</span>
              <label className="btn sm">{t.logo ? 'Cambiar logo' : 'Subir logo (PNG sin fondo)'}<input type="file" accept="image/png,image/svg+xml,image/webp,image/jpeg" hidden onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                try { setT({ logo: await uploadMedia(f, 1200, true) }); toast('Logo cambiado'); } catch (er) { toast((er as Error).message); }
              }} /></label>
              {t.logo && <button type="button" className="btn sm ghost" onClick={() => setT({ logo: undefined })}>Usar el de la marca</button>}
            </div>
            <label className="sc-range"><span>Tamaño del logo</span><input type="range" min={120} max={480} value={t.logoW} onChange={(e) => setT({ logoW: Number(e.target.value) })} /><b>{Math.round((t.logoW / 1080) * 100)}%</b></label>
            <Field label="Foto"><Seg value={t.shade} onChange={(v) => setT({ shade: v })} options={[{ v: 'ninguno', l: 'Tal cual' }, { v: 'bordes', l: 'Sombra arriba y abajo' }, { v: 'oscurecer', l: 'Más oscura' }]} /></Field>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-h"><h2>Textos de ejemplo</h2><span className="sub">{examples.length}</span></div>
        <p className="muted" style={{ marginTop: 0, fontSize: 13.5 }}>Así son vuestras historias: Banano las imita y, sin Banano, se usan tal cual (con el día y el horario que toca).</p>
        <div className="cr-exs">
          {examples.map((e, i) => (
            <div key={i} className="cr-ex">
              {e.topic && e.topic !== 'otro' && <span className={`cr-topic ${e.topic}`}>{e.topic}</span>}
              <span>{designLine(e)}</span>
              <button className="icon-btn" aria-label="Quitar" onClick={() => setKit({ examples: examples.filter((_, j) => j !== i) })}><X /></button>
            </div>
          ))}
        </div>
        <Field label="Reglas (horarios, días, qué se dice…)">
          <textarea className="textarea" style={{ minHeight: 80 }} value={kit.rules ?? ''} onChange={(e) => setKit({ rules: e.target.value })} />
        </Field>
      </section>

      <section className="card">
        <div className="card-h">
          <h2>Ejemplos en foto (la memoria de Banano)</h2>
          <span className="sub">{refs.length} historias</span>
        </div>
        <p className="muted" style={{ marginTop: 0, fontSize: 13.5 }}>Subid historias que ya habéis hecho para {client.name}. Banano aprende de ellas las letras, los colores y los textos.</p>
        <div className="cr-refs">
          <button className="cr-ref add" onClick={() => input.current?.click()} disabled={!!busy}>
            {busy === 'up' ? <Loader2 className="spin" /> : <ImagePlus />}
            <small>{busy === 'up' ? prog : 'Añadir'}</small>
          </button>
          {[...refs].reverse().map((r) => <RefThumb key={r} src={r} onDel={() => setKit({ refs: refs.filter((x) => x !== r) })} />)}
        </div>
        <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
        <div className="chips-row" style={{ marginTop: 12 }}>
          <button className="btn primary" disabled={!!busy || !refs.length || !cloudEnabled} onClick={learn}>
            {busy === 'learn' ? <Loader2 className="spin" /> : <Brain />}{kit.learnedAt ? 'Volver a aprender' : 'Que Banano aprenda el estilo'}
          </button>
          {!cloudEnabled && <span className="muted" style={{ fontSize: 12.5 }}>En la vista previa Banano no puede mirar fotos.</span>}
        </div>
        {busy === 'learn' && <p className="note" style={{ margin: '10px 0 0' }}><Loader2 className="spin" /> {prog || 'Banano está mirando vuestras historias…'}</p>}
        {!!kit.fresh && <p className="note warn" style={{ margin: '12px 0 0' }}>{kit.fresh} {kit.fresh === 1 ? 'ejemplo nuevo' : 'ejemplos nuevos'} (de Canva o aprobados con OK) desde la última vez: dadle a «Volver a aprender».</p>}
        {kit.learnedAt && kit.summary && <p className="note" style={{ margin: '12px 0 0' }}>{kit.summary}</p>}
        {kit.fontsSeen && <p className="note" style={{ margin: '8px 0 0' }}><b>Tipografías que cree Banano:</b> {kit.fontsSeen}. Elegidlas abajo en «Plantilla» (si no están, «Otra tipografía…» por su nombre o subiendo el archivo).</p>}
        <div className="cr-keep">
          <Field label="Lo que no cambia nunca">
            <textarea className="textarea" rows={2} defaultValue={kit.keep ?? ''} onBlur={(e) => e.target.value !== (kit.keep ?? '') && setKit({ keep: e.target.value.trim() || undefined })} placeholder="El logo siempre abajo, el horario siempre en la línea pequeña…" />
          </Field>
          <Field label="Lo que sí tiene que variar">
            <textarea className="textarea" rows={2} defaultValue={kit.vary ?? ''} onBlur={(e) => e.target.value !== (kit.vary ?? '') && setKit({ vary: e.target.value.trim() || undefined })} placeholder="Las frases de entrada, el plato que se nombra, arriba o abajo según la foto…" />
          </Field>
        </div>
      </section>
    </div>
  );
}

/** Plantilla en directo con una foto de ejemplo (o un degradado), con las líneas de arriba y abajo para arrastrar. */
function TemplateCanvas({ client, kit, t, logo, design, onGuide }: { client: Client; kit: StoryKit; t: StoryTemplate; logo: ImageBitmap | HTMLImageElement | null; design: StoryDesign; onGuide: (w: Side, y: number) => void }) {
  const sample = useMedia(kit.refs[0] ?? planImgRefs(client).parrilla);
  const photo = useStoryImage(sample, 1200);
  const fallback = useMemo(() => {
    const g = document.createElement('canvas');
    g.width = 540;
    g.height = 960;
    const x = g.getContext('2d')!;
    const gr = x.createLinearGradient(0, 0, 540, 960);
    gr.addColorStop(0, planMain(client));
    gr.addColorStop(1, '#2a2a2a');
    x.fillStyle = gr;
    x.fillRect(0, 0, 540, 960);
    return g;
  }, [client]);
  return <StoryCanvas img={photo ?? (sample ? null : fallback)} t={t} design={design} logo={logo} onGuide={onGuide} />;
}

/* Crear: fotos → historias hechas → ZIP */
function Create({ client, kit, t, logo, onStyle, setKit }: { client: Client; kit: StoryKit; t: StoryTemplate; logo: ImageBitmap | HTMLImageElement | null; onStyle: () => void; setKit: (p: Partial<StoryKit>) => void }) {
  const { state, today, api } = useStore();
  const [canva, setCanva] = useState<'' | 'all' | 'new'>('');
  const [newPages, setNewPages] = useState(0);
  // Diseño de Canva enlazado: si tiene páginas nuevas, se avisa (y se separan con un toque)
  useEffect(() => {
    if (!kit.canva?.id || !cloudEnabled) return;
    let alive = true;
    void (async () => {
      const st = await canvaStatus();
      if (!st.connected) return;
      const d = await canvaDesignInfo(kit.canva!.id);
      if (alive && d.pages && d.pages > (kit.canva!.pages ?? 0)) setNewPages(d.pages - (kit.canva!.pages ?? 0));
    })().catch(() => undefined);
    return () => { alive = false; };
  }, [kit.canva?.id, kit.canva?.pages]);
  useEffect(() => {
    const q = new URLSearchParams(location.search).get('canva');
    if (!q) return;
    toast(q === 'ok' ? 'Canva conectado. Ya podéis traer las fotos.' : `Canva: ${q}`);
    history.replaceState(null, '', location.pathname + location.hash);
  }, []);
  /** Historia aprobada («OK»): su texto y su imagen se guardan como ejemplo para acertar cada vez más. */
  const approve = async (it: Item) => {
    setItems((cur) => cur.map((x) => (x.id === it.id ? { ...x, ok: !x.ok } : x)));
    if (it.ok) return;
    ui('pick');
    const line = designLine(it.design);
    const ex = kit.examples ?? [];
    const { days: _d, ...design } = it.design;
    void _d;
    try {
      await loadStoryFonts(t);
      const img = await openImage(it.file, 1400);
      const cv = document.createElement('canvas');
      drawStory(cv, img as any, t, it.design, logo, 0.55);
      if ('close' in img) (img as ImageBitmap).close();
      const ref = await uploadMedia(new File([await canvasBlob(cv, 0.86)], 'ok.jpg', { type: 'image/jpeg' }), 1080);
      const dup = ex.some((e) => designLine(e) === line);
      if (!dup) keep.current = true;
      setKit({
        examples: dup ? ex : [...ex, design].slice(-80),
        refs: [...kit.refs, ref].slice(-120),
        fresh: (kit.fresh ?? 0) + 1,
      });
      toast('Guardada como ejemplo: Banano aprenderá de ella.');
    } catch (e) {
      toast('No se ha podido guardar como ejemplo: ' + (e as Error).message);
    }
  };
  const meals = hasMeals(kit);
  const examples = kit.examples ?? [];
  const ruleDays = state.rules.find((r) => r.clientId === client.id && r.type === 'story' && r.active)?.days;
  const [days, setDays] = useState<number[]>(ruleDays?.length ? ruleDays : [0, 1, 2, 3, 4, 5, 6]);
  const [start, setStart] = useState(addDays(today, 1));
  const [files, setFiles] = useState<{ id: string; file: File }[]>([]);
  const [nDes, setNDes] = useState<number | null>(null);
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e6) + 1);
  const [items, setItems] = useState<Item[]>([]);
  const [mode, setMode] = useState<Mode>('vuestras');
  const [busy, setBusy] = useState<'' | 'texts' | 'zip'>('');
  const [prog, setProg] = useState('');
  const [edit, setEdit] = useState<Item | null>(null);
  const [fix, setFix] = useState<Item | null>(null);
  const [tanda, setTanda] = useState<number | null>(null);
  const [hour, setHour] = useState(() => storyTimeOf(storyRuleOf(state, client.id)));
  const [sent, setSent] = useState<Record<string, string>>({});
  const input = useRef<HTMLInputElement>(null);

  // Avisar antes de cerrar con historias sin descargar
  useEffect(() => {
    if (!files.length) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [files.length]);

  const datesFor = (n: number) => {
    const out: string[] = [];
    let d = start;
    const ok = days.length ? days : [0, 1, 2, 3, 4, 5, 6];
    for (let guard = 0; out.length < n && guard < 2000; guard++, d = addDays(d, 1)) if (ok.includes(weekday(d))) out.push(d);
    return out;
  };
  const dates = useMemo(() => datesFor(files.length), [files.length, start, days.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  const wds = dates.map((d) => weekday(d));
  const maxDes = wds.filter((w) => w !== 0).length;
  const des = Math.min(nDes ?? Math.round(files.length / 2), maxDes);

  // Al guardar un ejemplo (OK) o traer de Canva no se vuelven a repartir los textos de las que ya están
  const exKey = JSON.stringify(examples);
  const keep = useRef(false);
  // Cada foto → su día, su tema y unos textos de los nuestros (lo editado a mano se respeta)
  useEffect(() => {
    const topics: Topic[] = meals ? assignTopics(dates, wds, des) : dates.map(() => 'otro');
    const picks = pickExamples(examples, topics.map((topic, i) => ({ wd: wds[i], topic })), seed);
    setItems((cur) => files.map((f, i) => {
      const old = cur.find((x) => x.id === f.id);
      if (old && (old.edited || old.src === 'nueva' || keep.current) && old.date === dates[i] && old.topic === topics[i]) return old;
      return { id: f.id, file: f.file, date: dates[i], topic: topics[i], design: finishDesign(picks[i] ?? {}, wds[i], topics[i]), src: 'vuestra', thumb: old?.thumb, thumbKey: old?.thumbKey };
    }));
    keep.current = false;
  }, [files, dates.join(','), des, seed, exKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Miniaturas: se rehacen cuando cambia el texto o la plantilla
  const tKey = JSON.stringify(t) + (logo ? 'L' : '');
  const running = useRef(false);
  useEffect(() => {
    if (running.current) return;
    const todo = items.filter((x) => x.thumbKey !== tKey + JSON.stringify(x.design));
    if (!todo.length) return;
    running.current = true;
    (async () => {
      await loadStoryFonts(t);
      for (const it of todo.slice(0, 6)) {
        const key = tKey + JSON.stringify(it.design);
        try {
          const img = await openImage(it.file, 700);
          const cv = document.createElement('canvas');
          drawStory(cv, img as any, t, it.design, logo, 0.25);
          if ('close' in img) (img as ImageBitmap).close();
          const url = URL.createObjectURL(await canvasBlob(cv, 0.8));
          setItems((cur) => cur.map((x) => (x.id === it.id && tKey + JSON.stringify(x.design) === key ? { ...x, thumb: url, thumbKey: key } : x)));
        } catch {
          setItems((cur) => cur.map((x) => (x.id === it.id ? { ...x, thumbKey: key } : x)));
        }
      }
      running.current = false;
      setItems((cur) => [...cur]); // sigue con las que falten
    })();
  }, [items, tKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (list: FileList | null) => {
    if (!list?.length) return;
    const add = [...list].filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|heic|webp)$/i.test(f.name)).sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true }));
    setFiles((cur) => [...cur, ...add.map((file, i) => ({ id: `${Date.now()}-${cur.length + i}`, file }))]);
    ui('pick');
  };

  /** Banano escribe textos nuevos al estilo de los nuestros para las historias marcadas (sin mirar las fotos: no hace falta). */
  const write = async (list: Item[], which: Set<string>): Promise<Item[]> => {
    const out = [...list];
    const ex = examples.map((e) => finishDesign(e, 2, e.topic ?? 'otro'));
    const todo = out.filter((x) => which.has(x.id) && !x.edited);
    const B = 25;
    for (let s = 0; s < todo.length; s += B) {
      setProg(`Banano está escribiendo… ${Math.min(todo.length, s + B)}/${todo.length}`);
      const batch = todo.slice(s, s + B);
      const r = await storyTexts(state, today, client.id, { examples: ex, rules: kit.rules, summary: kit.summary, keep: kit.keep, vary: kit.vary, lessons: kit.lessons }, batch.map((x) => {
        const wd = weekday(x.date);
        const h = x.topic === 'desayuno' ? breakfastHours(wd) : undefined;
        return { i: out.indexOf(x) + 1, date: fmtShort(x.date), weekday: WD[wd], topic: x.topic === 'otro' ? 'historia' : x.topic, hours: h?.h };
      }));
      for (const d of r) {
        const j = d.i - 1;
        if (!out[j] || out[j].edited || !which.has(out[j].id)) continue;
        const { i: _i, ...design } = d;
        void _i;
        out[j] = { ...out[j], design: finishDesign(design, weekday(out[j].date), out[j].topic), src: 'nueva' };
      }
      setItems((cur) => cur.map((x) => out.find((y) => y.id === x.id) ?? x));
    }
    return out;
  };

  /** Prepara los textos según el botón (sin descargar): todas vuestras, mitad y mitad o todas nuevas. */
  const generate = async (m: Mode) => {
    if (!items.length || busy) return;
    ui('tap');
    setMode(m);
    // primero, vuestros textos repartidos de nuevo
    const topics = items.map((x) => x.topic);
    const picks = pickExamples(examples, items.map((x, i) => ({ wd: weekday(x.date), topic: topics[i] })), seed + 7919);
    setSeed((s) => s + 7919);
    const base = items.map((x, i) => (x.edited ? x : { ...x, design: finishDesign(picks[i] ?? {}, weekday(x.date), x.topic), src: 'vuestra' as const }));
    setItems(base);
    if (m === 'vuestras') return;
    const which = new Set(base.filter((_, i) => m === 'nuevas' || i % 2 === 1).map((x) => x.id));
    setBusy('texts');
    try {
      await write(base, which);
      toast(m === 'nuevas' ? 'Textos nuevos listos. Revisadlos y, si os gustan, descargad.' : 'Mitad vuestros, mitad nuevos. Revisadlos y, si os gustan, descargad.');
    } catch (e) {
      toast('Banano no ha podido escribir ahora; se quedan vuestros textos. (' + (e as Error).message + ')');
      setMode('vuestras');
    } finally {
      setBusy('');
      setProg('');
    }
  };

  const zip = async (list: Item[]) => {
    const { zipSync } = await import('fflate');
    await loadStoryFonts(t);
    const files: Record<string, Uint8Array> = {};
    const cv = document.createElement('canvas');
    for (let i = 0; i < list.length; i++) {
      setProg(`Preparando las historias… ${i + 1}/${list.length}`);
      const it = list[i];
      const img = await openImage(it.file, 2400);
      drawStory(cv, img as any, t, it.design, logo, 1);
      if ('close' in img) (img as ImageBitmap).close();
      const b = await canvasBlob(cv, 0.92);
      const tag = it.topic === 'otro' ? '' : ` ${it.topic}`;
      files[`${String(i + 1).padStart(3, '0')} · ${it.date} ${WD[weekday(it.date)]}${tag}.jpg`] = new Uint8Array(await b.arrayBuffer());
    }
    const data = zipSync(files, { level: 0 });
    const name = `Historias ${client.name} ${fmtShort(list[0].date)} - ${fmtShort(list[list.length - 1].date)}.zip`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: 'application/zip' }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 8000);
    ui('pick');
    toast(`ZIP con ${list.length} historias descargado.`);
  };

  /** Descarga las historias tal como se ven. */
  const download = async () => {
    if (!items.length) return;
    setBusy('zip');
    try {
      await zip(items);
    } catch (e) {
      toast('No se ha podido crear el ZIP: ' + (e as Error).message);
    } finally {
      setBusy('');
      setProg('');
    }
  };

  const save = (x: Item) => {
    setItems((cur) => cur.map((y) => (y.id === x.id ? { ...x, edited: true } : y)));
    setEdit(null);
  };
  const other = (it: Item): StoryDesign => {
    const pool = examples.filter((e) => (e.topic ?? 'otro') === it.topic && (!e.days || e.days.includes(weekday(it.date))));
    const e = (pool.length ? pool : examples)[Math.floor(Math.random() * (pool.length || examples.length))] ?? {};
    return finishDesign(e, weekday(it.date), it.topic);
  };

  /* «Esta no me gusta»: Banano la rehace; si el fallo era de la plantilla, cambia todas; lo aprendido se guarda */
  const fixApply = (it: Item, d: StoryDesign, tpl: StoryTemplate | null, lesson?: string) => {
    setItems((cur) => cur.map((x) => (x.id === it.id ? { ...x, design: d, edited: true, ok: false } : x)));
    const p: Partial<StoryKit> = {};
    if (tpl) p.template = tpl;
    if (lesson) p.lessons = [...(kit.lessons ?? []).filter((l) => l !== lesson), lesson].slice(-30);
    if (Object.keys(p).length) { keep.current = true; setKit(p); }
  };
  const fixLike = (it: Item, d: StoryDesign) => {
    const x = { ...it, design: d, edited: true, ok: false };
    setItems((cur) => cur.map((y) => (y.id === it.id ? x : y)));
    setFix(null);
    void approve(x);
  };

  /** Todas (o las de OK) directas a Metricool, cada una en su día a la hora de la marca. */
  const program = async () => {
    if (!items.length || busy) return;
    if (!client.metricoolBlogId) return toast(`${client.name} no está en Metricool: descargad el ZIP y subidlas a mano.`);
    if (!cloudEnabled) return toast('En la vista previa no se programa.');
    const okN = items.filter((x) => x.ok).length;
    let list = items.filter((x) => !sent[x.id]);
    if (okN && okN < items.length && !confirm(`Hay ${items.length - okN} sin OK. ¿Programarlas también? (Cancelar = solo las ${okN} con OK)`)) list = list.filter((x) => x.ok);
    if (list.some((x) => `${x.date}T${hour}` < `${today}T${new Date().toTimeString().slice(0, 5)}`)) return toast('Alguna es de una hora que ya ha pasado: cambiad el día de empezar o la hora.');
    setBusy('zip');
    let ok = 0;
    let err = '';
    try {
      await loadStoryFonts(t);
      const cv = document.createElement('canvas');
      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        setProg(`Programando en Metricool… ${i + 1}/${list.length}`);
        try {
          const img = await openImage(it.file, 2400);
          drawStory(cv, img as any, t, it.design, logo, 1);
          if ('close' in img) (img as ImageBitmap).close();
          const id = await scheduleStory(client, await canvasBlob(cv, 0.92), it.date, hour);
          markStoryDone(api, state, client.id, it.date, id, hour);
          setSent((s) => ({ ...s, [it.id]: id }));
          ok++;
        } catch (e) {
          err ||= (e as Error).message;
        }
      }
    } finally {
      setBusy('');
      setProg('');
    }
    ui(ok ? 'pick' : 'tap');
    toast(ok === list.length ? `${ok} historias programadas en Metricool a las ${hour}.` : `${ok} de ${list.length} programadas. Metricool dice: «${err.slice(0, 140)}». Pulsad otra vez para reintentar las que faltan.`);
  };

  const n = files.length;
  const shown = tanda === null ? items : items.slice(tanda * 10, tanda * 10 + 10);
  const tandas = Math.ceil(items.length / 10);
  const okShown = shown.filter((x) => x.ok).length;
  return (
    <div className="cr-create">
      {!examples.length && (
        <p className="note warn">Aún no hay textos de ejemplo de {client.name}. Primero, en <button className="linklike" onClick={onStyle}>Estilo y ejemplos</button>, subid vuestras historias para que Banano aprenda cómo son.</p>
      )}
      {newPages > 0 && (
        <p className="note cr-canva-new">
          <span>Hay {newPages} {newPages === 1 ? 'página nueva' : 'páginas nuevas'} en Canva{kit.canva?.title ? ` («${kit.canva.title}»)` : ''}.</span>
          <button className="btn sm primary" onClick={() => { setCanva('new'); setNewPages(0); }}>Traer y separar</button>
        </p>
      )}
      <section className="card">
        <div className="cr-opts">
          <button className="btn primary" onClick={() => input.current?.click()} disabled={!!busy}><ImagePlus />{n ? 'Añadir más fotos' : 'Elegir las fotos'}</button>
          <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
          <button className="btn" onClick={() => setCanva('all')} disabled={!!busy}><Palette />Coger de Canva</button>
          <Field label="Empezar el"><input className="input" type="date" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} /></Field>
          <Field label="Días que se sube"><DaysPicker value={days} onChange={setDays} /></Field>
        </div>
        {meals && n > 0 && (
          <div className="cr-split">
            <label>
              <span>Desayunos</span>
              <input className="input" type="number" min={0} max={maxDes} value={des} onChange={(e) => setNDes(Math.max(0, Math.min(maxDes, Number(e.target.value) || 0)))} />
            </label>
            <label>
              <span>Comidas</span>
              <input className="input" type="number" min={n - maxDes} max={n} value={n - des} onChange={(e) => setNDes(Math.max(0, Math.min(maxDes, n - (Number(e.target.value) || 0))))} />
            </label>
            <p className="muted"><i className="cr-dot" />desayuno · <i className="cr-dot comida" />comida. De {n} fotos. Los domingos no hay desayunos: van comidas. Los desayunos llevan su horario (sábados de 9:30); las comidas, sin horario.</p>
          </div>
        )}
        <p className="muted" style={{ fontSize: 12.5, margin: '10px 0 0' }}>Cada foto es una historia, por orden, una por día{ruleDays?.length ? ' (los días de la regla de stories de la marca)' : ''}. Las fotos tal cual, sin texto.</p>
      </section>

      {items.length > 0 && (
        <section className="card">
          <div className="card-h">
            <h2>{items.length} historias · {fmtShort(items[0].date)} → {fmtShort(items[items.length - 1].date)}</h2>
            <span className="chips-row" style={{ gap: 6 }}>
              <button className="btn sm ghost" disabled={!!busy} onClick={() => { if (confirm('¿Quitar todas las fotos?')) { setFiles([]); setItems([]); } }}><Trash2 />Quitar todas</button>
            </span>
          </div>
          <div className="cr-modes">
            <span className="cr-modes-l">Textos</span>
            {([
              ['vuestras', 'Todas vuestras', 'Las frases de vuestras historias'],
              ['mitad', 'Mitad y mitad', 'Mitad vuestras, mitad nuevas de Banano'],
              ['nuevas', 'Todas nuevas', 'Banano las escribe con vuestro estilo'],
            ] as const).map(([m, l, sub]) => {
              const needs = m !== 'vuestras' && !cloudEnabled;
              return (
                <button key={m} className={`cr-mode${mode === m ? ' on' : ''}`} disabled={!!busy || needs} onClick={() => void generate(m)} title={needs ? 'En la vista previa Banano no puede escribir' : undefined}>
                  {busy === 'texts' && mode === m ? <Loader2 className="spin" /> : m === 'vuestras' ? <RefreshCw /> : <Sparkles />}
                  <span><b>{l}</b><small>{sub}</small></span>
                </button>
              );
            })}
          </div>
          <p className="muted" style={{ fontSize: 12.5, margin: '0 0 12px' }}>Pulsad otra vez el mismo botón para otra combinación. Las de Banano llevan una ✦ en la miniatura.</p>
          <div className="cr-go">
            {client.metricoolBlogId && (
              <>
                <button className="btn primary big" disabled={!!busy} onClick={() => void program()}>
                  {busy === 'zip' && prog.startsWith('Programando') ? <Loader2 className="spin" /> : <CalendarCheck />}Programar {Object.keys(sent).length ? 'las que faltan' : `las ${items.length}`} en Metricool
                </button>
                <label className="cr-hour">a las <input className="input" type="time" value={hour} onChange={(e) => e.target.value && setHour(e.target.value)} /></label>
              </>
            )}
            <button className={`btn ${client.metricoolBlogId ? '' : 'primary big'}`} disabled={!!busy} onClick={download}>
              {busy === 'zip' && !prog.startsWith('Programando') ? <Loader2 className="spin" /> : <Download />}{client.metricoolBlogId ? 'Descargar ZIP' : `Crear y descargar las ${items.length} historias`}
            </button>
            {busy && <p className="note" style={{ margin: 0 }}><Loader2 className="spin" /> {prog || 'Empezando…'}</p>}
          </div>
          <div className="cr-tanda">
            {tanda === null ? (
              <button className="btn sm" onClick={() => { ui('tap'); setTanda(0); }} disabled={items.length <= 10}>Revisar de 10 en 10</button>
            ) : (
              <>
                <b>Tanda {tanda + 1} de {tandas}</b>
                <span className="muted">{okShown} de {shown.length} con OK</span>
                <span style={{ flex: 1 }} />
                {tanda > 0 && <button className="btn sm ghost" onClick={() => setTanda(tanda - 1)}>Anteriores</button>}
                {tanda < tandas - 1
                  ? <button className={`btn sm${okShown === shown.length ? ' primary' : ''}`} onClick={() => { ui('tap'); setTanda(tanda + 1); }}>{okShown === shown.length ? 'Perfectas: siguientes 10' : 'Siguientes 10'}</button>
                  : <button className="btn sm" onClick={() => setTanda(null)}>Verlas todas</button>}
              </>
            )}
          </div>
          <div className="cr-grid">
            {shown.map((it) => { const i = items.indexOf(it); return (
              <div key={it.id} className="cr-item-w">
                <button className="cr-item" onClick={() => { ui('open'); setEdit(it); }}>
                  {it.thumb ? <img src={it.thumb} alt="" /> : <span className="cr-ph"><Loader2 className="spin" /></span>}
                  <small>{it.src === 'nueva' && <em className="cr-new">✦</em>}<b>{i + 1}</b> · {WD[weekday(it.date)].slice(0, 3)} {fmtShort(it.date).replace(/^\S+\s/, '')}{it.topic !== 'otro' && <i className={`cr-dot ${it.topic}`} title={it.topic} />}</small>
                </button>
                <span className="cr-acts">
                  <button className="cr-no" onClick={() => { ui('open'); setFix(it); }} title="Esta no me gusta: marcar qué falla"><ThumbsDown /></button>
                  <button className={`cr-ok${it.ok ? ' on' : ''}`} onClick={() => void approve(it)} aria-pressed={!!it.ok} title="Me gusta: guardarla como ejemplo">{it.ok ? <Check /> : null}OK</button>
                </span>
                {sent[it.id] && <span className="cr-sent">✓ en Metricool</span>}
              </div>
            ); })}
          </div>
          <p className="muted" style={{ fontSize: 12.5, margin: '12px 0 0' }}>Salen hechas y se descargan en un ZIP. Si queréis cambiar alguna, tocadla aquí o retocadla en Canva.</p>
        </section>
      )}
      {canva && (
        <CanvaImport client={client} kit={kit} setKit={setKit} state={state} today={today} onlyNew={canva === 'new'} onClose={() => setCanva('')}
          onAdd={(fl) => { keep.current = true; setFiles((cur) => [...cur, ...fl.map((file, i) => ({ id: `${Date.now()}-c${cur.length + i}`, file }))]); }} />
      )}
      {fix && (
        <StoryFix clientId={client.id} file={fix.file} t={t} logo={logo} design={fix.design} lessons={kit.lessons ?? []}
          onClose={() => setFix(null)} onApply={(d, tpl, lesson) => fixApply(fix, d, tpl, lesson)} onLike={(d) => fixLike(fix, d)} />
      )}
      {edit && (
        <EditItem it={edit} t={t} logo={logo} meals={meals} other={other} onClose={() => setEdit(null)} onSave={save}
          onDelete={() => { setFiles((cur) => cur.filter((x) => x.id !== edit.id)); setEdit(null); }} />
      )}
    </div>
  );
}

export function EditItem({ it, t, logo, meals, other, onClose, onSave, onDelete }: { it: Item; t: StoryTemplate; logo: ImageBitmap | HTMLImageElement | null; meals: boolean; other: (it: Item) => StoryDesign; onClose: () => void; onSave: (x: Item) => void; onDelete: () => void }) {
  const [d, setD] = useState<StoryDesign>(it.design);
  const [topic, setTopic] = useState<Topic>(it.topic);
  const [sel, setSel] = useState<{ side: Side; role: Role } | null>(null);
  const img = useStoryImage(it.file, 1400);
  const wd = weekday(it.date);
  const blk = sel ? d[sel.side] : undefined;
  const setBlock = (side: Side, p: Partial<StoryBlock> | null) =>
    setD((x) => {
      if (p === null) { const { [side]: _gone, ...rest } = x; void _gone; return rest; }
      return { ...x, [side]: { size: 'normal', ...x[side], ...p } };
    });
  const choose = (side: Side, role: Role) => {
    ui('tap');
    if (!d[side]) setBlock(side, { title: '' });
    setSel({ side, role });
  };
  const ROLE: Record<Role, string> = { intro: 'Frase de entrada', title: 'Titular', info: 'Horario o detalle' };
  return (
    <Modal
      title={`Historia del ${WD[wd]} ${fmtShort(it.date).replace(/^\S+\s/, '')}`}
      onClose={onClose}
      cls="sc-modal"
      footer={
        <>
          <button className="btn ghost danger left" onClick={onDelete}><Trash2 />Quitar</button>
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn primary" onClick={() => onSave({ ...it, topic, design: finishDesign(d, wd, topic) })}>Guardar</button>
        </>
      }
    >
      <div className="sc-studio">
        <div className="sc-stage">
          <StoryCanvas img={img} t={t} design={d} logo={logo} sel={sel} onSelect={choose} onMove={(side, dy) => setBlock(side, { dy })} />
          <p className="sc-tip">Toca un texto para cambiarlo · arrástralo arriba o abajo</p>
        </div>
        <div className="sc-panel">
          {sel && blk ? (
            <>
              <div className="sc-roles">
                {(['intro', 'title', 'info'] as const).map((r) => (
                  <button key={r} type="button" aria-pressed={sel.role === r} onClick={() => setSel({ ...sel, role: r })}>{ROLE[r]}</button>
                ))}
              </div>
              <textarea
                key={sel.side + sel.role}
                autoFocus
                rows={2}
                className={`input sc-text ${sel.role === 'intro' ? 'it' : sel.role === 'title' ? 'up' : ''}`}
                placeholder={ROLE[sel.role]}
                value={blk[sel.role] ?? ''}
                onChange={(e) => setBlock(sel.side, { [sel.role]: e.target.value })}
              />
              <label className="sc-range">
                <span>Tamaño</span>
                <input type="range" min={0.6} max={1.5} step={0.05} value={blk.scale ?? 1} onChange={(e) => setBlock(sel.side, { scale: Number(e.target.value) })} />
                <b>{Math.round((blk.scale ?? 1) * 100)}%</b>
              </label>
              <div className="sc-row">
                <span>Marca</span>
                {([['ninguna', 'Nada'], ['circulo', 'Círculo'], ['subrayado', 'Subrayado']] as const).map(([v, l]) => (
                  <button key={v} type="button" className="chip-btn" aria-pressed={(blk.mark ?? 'ninguna') === v} onClick={() => setBlock(sel.side, { mark: v, markOn: v === 'ninguna' ? undefined : sel.role })}>{l}</button>
                ))}
              </div>
              <div className="sc-row">
                {!!blk.dy && <button type="button" className="btn sm ghost" onClick={() => setBlock(sel.side, { dy: undefined })}><Undo2 />A su sitio</button>}
                <button type="button" className="btn sm ghost danger" onClick={() => { setBlock(sel.side, null); setSel(null); }}><Trash2 />Quitar el texto de {sel.side === 'top' ? 'arriba' : 'abajo'}</button>
                <button type="button" className="btn sm" onClick={() => setSel(null)}><Check />Listo</button>
              </div>
            </>
          ) : (
            <>
              <div className="chips-row">
                {meals && <Seg value={topic} onChange={(v) => { setTopic(v); setD(other({ ...it, topic: v })); }} options={wd === 0 ? [{ v: 'comida', l: 'Comida' }] : [{ v: 'desayuno', l: 'Desayuno' }, { v: 'comida', l: 'Comida' }]} />}
                <button className="btn sm" onClick={() => { ui('tap'); setD(other({ ...it, topic })); }}><Wand2 />Otro texto</button>
              </div>
              <Field label="Logo"><Seg value={d.logo ?? 'auto'} onChange={(v) => setD((x) => ({ ...x, logo: v === 'auto' ? undefined : v }))} options={[{ v: 'auto', l: 'Auto' }, { v: 'arriba', l: 'Arriba' }, { v: 'abajo', l: 'Abajo' }, { v: 'no', l: 'Sin logo' }]} /></Field>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
