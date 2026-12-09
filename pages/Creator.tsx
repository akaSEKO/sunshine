// Creador: herramientas por marca. De momento, «Historias»: fotos con texto arriba y abajo, como las nuestras.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Brain, Download, ImagePlus, Images, Loader2, RefreshCw, Sparkles, Trash2, Wand2, X } from 'lucide-react';
import { useStore } from '../store/store';
import type { Client, StoryDesign, StoryFont, StoryKit, StoryTemplate } from '../domain/types';
import { planImgRefs, planMain } from '../domain/plans';
import { assignTopics, breakfastHours, finishDesign, hasMeals, pickExamples, storyKitOf, WD } from '../domain/storyKits';
import { addDays, fmtShort, weekday } from '../domain/dates';
import { usePlanImgs } from '../components/PlanDoc';
import { DaysPicker, Field, Modal, Seg, toast } from '../components/ui';
import { href } from '../router';
import { uploadMedia, useMedia, resolveMedia } from '../lib/media';
import { cloudEnabled } from '../lib/supabase';
import { learnStoryStyle, storyTexts } from '../lib/assistant';
import { canvasBlob, drawStory, fixTemplate, loadStoryFonts, openImage, STORY_FONTS, thumbB64 } from '../lib/storyRender';
import { anim, buzz, POP } from '../lib/motion';
import { ui } from '../lib/uisound';

/** Marcas que ya tienen el creador preparado (el resto sale en blanco y negro hasta configurarlo). */
const READY = ['sabor'];
const isReady = (c: Client) => READY.includes(c.id) || !!c.storyKit?.template;

export default function Creator({ id, tool }: { id?: string; tool?: string }) {
  const { state } = useStore();
  const client = id ? state.clients.find((c) => c.id === id) : undefined;
  if (id && !client) return <section className="card"><p>Esta marca no existe. <a href="#creador">Volver</a></p></section>;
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
    <a ref={ref} className={`cr-brand${isReady(c) ? '' : ' off'}`} href={href({ name: 'creador', id: c.id })} style={{ background: planMain(c) }} onClick={() => ui('tap')}>
      {imgs.logo ? <img src={imgs.logo} alt="" /> : <b>{c.name}</b>}
      <small>{c.name}{isReady(c) ? (n ? ` · ${n} ejemplos` : '') : ' · sin preparar'}</small>
    </a>
  );
}

function Brands() {
  const { state } = useStore();
  const clients = state.clients.filter((c) => !c.archived);
  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">Elige la marca y lo que queréis crear</p>
          <h1>Creador</h1>
        </div>
      </div>
      <div className="cr-brands">
        {[...clients].sort((a, b) => Number(isReady(b)) - Number(isReady(a))).map((c, i) => <BrandCard key={c.id} c={c} i={i} />)}
      </div>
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
      <a className="btn ghost sm" style={{ marginBottom: 10 }} href="#creador"><ArrowLeft />Creador</a>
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
type Topic = NonNullable<StoryDesign['topic']>;
interface Item { id: string; file: File; date: string; topic: Topic; design: StoryDesign; src?: 'vuestra' | 'nueva'; edited?: boolean; thumb?: string; thumbKey?: string }
type Mode = 'vuestras' | 'mitad' | 'nuevas';

/** Logo de la marca listo para dibujar. */
function useLogo(client: Client, t: StoryTemplate) {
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
      <a className="btn ghost sm" style={{ marginBottom: 10 }} href={href({ name: 'creador', id: client.id })}><ArrowLeft />{client.name}</a>
      <div className="page-head">
        <div>
          <p className="kicker">Creador · {client.name}</p>
          <h1>Historias</h1>
        </div>
        <Seg value={tab} onChange={(v) => { ui('tab'); setTab(v); }} options={[{ v: 'crear', l: 'Crear' }, { v: 'estilo', l: 'Estilo y ejemplos' }]} />
      </div>
      {tab === 'crear'
        ? <Create client={client} kit={kit} t={t} logo={logo} onStyle={() => setTab('estilo')} />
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
const designLine = (d: StoryDesign) => {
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
      const pick = refs.length <= 16 ? refs : refs.filter((_, i) => i % Math.ceil(refs.length / 16) === 0).slice(0, 16);
      const imgs: string[] = [];
      for (const r of pick) {
        const u = await resolveMedia(r);
        if (u) imgs.push(await thumbB64(u, 560));
      }
      if (!imgs.length) throw new Error('No hay ejemplos que leer.');
      const r = await learnStoryStyle(state, today, client.id, imgs, kit.rules);
      setKit({
        template: fixTemplate({ ...t, intro: r.intro ?? t.intro, title: r.title ?? t.title, info: r.info ?? t.info, color: r.color ?? t.color, accent: r.accent ?? t.accent, shade: (r.shade as StoryTemplate['shade']) ?? t.shade }),
        examples: r.examples?.length ? r.examples : saved?.examples,
        rules: saved?.rules?.trim() ? saved.rules : r.rules,
        summary: r.summary,
        learnedAt: new Date().toISOString(),
      });
      ui('pick');
      toast('¡Aprendido! Revisa la plantilla y los textos.');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy('');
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
          <Preview client={client} kit={kit} t={t} logo={logo} design={sample} />
          <div className="form">
            {([['intro', 'Frase de entrada'], ['title', 'Titular'], ['info', 'Línea pequeña (horario)']] as const).map(([k, l]) => (
              <div key={k} className="row2">
                <Field label={l}>
                  <select className="select" value={fontKey(t[k])} onChange={(e) => { const [family, w, it] = e.target.value.split('|'); setRole(k, { family, weight: Number(w), italic: it === 'i' }); }}>
                    {FONT_OPTS.map((o) => <option key={o.k} value={o.k}>{o.l}</option>)}
                  </select>
                </Field>
                <label className="check-line" style={{ alignSelf: 'end', paddingBottom: 10 }}><input type="checkbox" checked={!!t[k].upper} onChange={(e) => setRole(k, { upper: e.target.checked })} />MAYÚSCULAS</label>
              </div>
            ))}
            <div className="cr-colors">
              <label>Texto <input type="color" value={t.color} onChange={(e) => setT({ color: e.target.value })} /></label>
              <label>Círculos y líneas <input type="color" value={t.accent} onChange={(e) => setT({ accent: e.target.value })} /></label>
            </div>
            <label className="cr-range">Línea de arriba · {t.top}px <input type="range" min={120} max={420} value={t.top} onChange={(e) => setT({ top: Number(e.target.value) })} /></label>
            <label className="cr-range">Línea de abajo · {t.bottom}px <input type="range" min={1500} max={1860} value={t.bottom} onChange={(e) => setT({ bottom: Number(e.target.value) })} /></label>
            <label className="cr-range">Ancho del logo · {t.logoW}px <input type="range" min={120} max={480} value={t.logoW} onChange={(e) => setT({ logoW: Number(e.target.value) })} /></label>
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
        {busy === 'learn' && <p className="note" style={{ margin: '10px 0 0' }}><Loader2 className="spin" /> Banano está mirando vuestras historias…</p>}
        {kit.learnedAt && kit.summary && <p className="note" style={{ margin: '12px 0 0' }}>{kit.summary}</p>}
      </section>
    </div>
  );
}

/** Vista previa de la plantilla con una foto de ejemplo (o un degradado). */
function Preview({ client, kit, t, logo, design }: { client: Client; kit: StoryKit; t: StoryTemplate; logo: ImageBitmap | HTMLImageElement | null; design: StoryDesign }) {
  const c = useRef<HTMLCanvasElement>(null);
  const sample = useMedia(kit.refs[0] ?? planImgRefs(client).parrilla);
  useEffect(() => {
    let alive = true;
    (async () => {
      await loadStoryFonts(t);
      let img: any;
      if (sample) img = await openImage(sample, 900).catch(() => undefined);
      if (!img) {
        const g = document.createElement('canvas');
        g.width = 540;
        g.height = 960;
        const x = g.getContext('2d')!;
        const gr = x.createLinearGradient(0, 0, 540, 960);
        gr.addColorStop(0, planMain(client));
        gr.addColorStop(1, '#2a2a2a');
        x.fillStyle = gr;
        x.fillRect(0, 0, 540, 960);
        img = g;
      }
      if (alive && c.current) drawStory(c.current, img, t, design, logo, 0.32);
    })();
    return () => { alive = false; };
  }, [t, sample, design, logo, client]);
  return <canvas ref={c} className="cr-preview" />;
}

/* Crear: fotos → historias hechas → ZIP */
function Create({ client, kit, t, logo, onStyle }: { client: Client; kit: StoryKit; t: StoryTemplate; logo: ImageBitmap | HTMLImageElement | null; onStyle: () => void }) {
  const { state, today } = useStore();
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

  // Cada foto → su día, su tema y unos textos de los nuestros (lo editado a mano se respeta)
  useEffect(() => {
    const topics: Topic[] = meals ? assignTopics(dates, wds, des) : dates.map(() => 'otro');
    const picks = pickExamples(examples, topics.map((topic, i) => ({ wd: wds[i], topic })), seed);
    setItems((cur) => files.map((f, i) => {
      const old = cur.find((x) => x.id === f.id);
      if ((old?.edited || old?.src === 'nueva') && old.date === dates[i] && old.topic === topics[i]) return old;
      return { id: f.id, file: f.file, date: dates[i], topic: topics[i], design: finishDesign(picks[i] ?? {}, wds[i], topics[i]), src: 'vuestra', thumb: old?.thumb, thumbKey: old?.thumbKey };
    }));
  }, [files, dates.join(','), des, seed, examples]); // eslint-disable-line react-hooks/exhaustive-deps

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
      const r = await storyTexts(state, today, client.id, { examples: ex, rules: kit.rules, summary: kit.summary }, batch.map((x) => {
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

  const n = files.length;
  return (
    <div className="cr-create">
      {!examples.length && (
        <p className="note warn">Aún no hay textos de ejemplo de {client.name}. Primero, en <button className="linklike" onClick={onStyle}>Estilo y ejemplos</button>, subid vuestras historias para que Banano aprenda cómo son.</p>
      )}
      <section className="card">
        <div className="cr-opts">
          <button className="btn primary" onClick={() => input.current?.click()} disabled={!!busy}><ImagePlus />{n ? 'Añadir más fotos' : 'Elegir las fotos'}</button>
          <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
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
            <button className="btn primary big" disabled={!!busy} onClick={download}>
              {busy === 'zip' ? <Loader2 className="spin" /> : <Download />}Crear y descargar las {items.length} historias
            </button>
            {busy && <p className="note" style={{ margin: 0 }}><Loader2 className="spin" /> {prog || 'Empezando…'}</p>}
          </div>
          <div className="cr-grid">
            {items.map((it, i) => (
              <button key={it.id} className="cr-item" onClick={() => { ui('open'); setEdit(it); }}>
                {it.thumb ? <img src={it.thumb} alt="" /> : <span className="cr-ph"><Loader2 className="spin" /></span>}
                <small>{it.src === 'nueva' && <em className="cr-new">✦</em>}<b>{i + 1}</b> · {WD[weekday(it.date)].slice(0, 3)} {fmtShort(it.date).replace(/^\S+\s/, '')}{it.topic !== 'otro' && <i className={`cr-dot ${it.topic}`} title={it.topic} />}</small>
              </button>
            ))}
          </div>
          <p className="muted" style={{ fontSize: 12.5, margin: '12px 0 0' }}>Salen hechas y se descargan en un ZIP. Si queréis cambiar alguna, tocadla aquí o retocadla en Canva.</p>
        </section>
      )}
      {edit && (
        <EditItem it={edit} t={t} logo={logo} meals={meals} other={other} onClose={() => setEdit(null)} onSave={save}
          onDelete={() => { setFiles((cur) => cur.filter((x) => x.id !== edit.id)); setEdit(null); }} />
      )}
    </div>
  );
}

function EditItem({ it, t, logo, meals, other, onClose, onSave, onDelete }: { it: Item; t: StoryTemplate; logo: ImageBitmap | HTMLImageElement | null; meals: boolean; other: (it: Item) => StoryDesign; onClose: () => void; onSave: (x: Item) => void; onDelete: () => void }) {
  const [d, setD] = useState<StoryDesign>(it.design);
  const [topic, setTopic] = useState<Topic>(it.topic);
  const c = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      await loadStoryFonts(t);
      const img = await openImage(it.file, 1000);
      if (alive && c.current) drawStory(c.current, img as any, t, d, logo, 0.34);
    })();
    return () => { alive = false; };
  }, [d, t, it.file, logo]);
  const setB = (k: 'top' | 'bottom', f: 'intro' | 'title' | 'info', v: string) => setD((x) => ({ ...x, [k]: { size: 'normal', ...x[k], [f]: v } }));
  const wd = weekday(it.date);
  return (
    <Modal
      title={`Historia del ${WD[wd]} ${fmtShort(it.date).replace(/^\S+\s/, '')}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost danger left" onClick={onDelete}><Trash2 />Quitar</button>
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn primary" onClick={() => onSave({ ...it, topic, design: finishDesign(d, wd, topic) })}>Guardar</button>
        </>
      }
    >
      <div className="cr-edit">
        <canvas ref={c} className="cr-preview big" />
        <div className="form">
          <div className="chips-row">
            {meals && <Seg value={topic} onChange={(v) => { setTopic(v); setD(other({ ...it, topic: v })); }} options={wd === 0 ? [{ v: 'comida', l: 'Comida' }] : [{ v: 'desayuno', l: 'Desayuno' }, { v: 'comida', l: 'Comida' }]} />}
            <button className="btn sm" onClick={() => { ui('tap'); setD(other({ ...it, topic })); }}><Wand2 />Otro texto</button>
          </div>
          {(['top', 'bottom'] as const).map((k) => (
            <div key={k} className="cr-tgroup">
              <h3>{k === 'top' ? 'Arriba' : 'Abajo'}</h3>
              <input className="input it" placeholder="Frase de entrada" value={d[k]?.intro ?? ''} onChange={(e) => setB(k, 'intro', e.target.value)} />
              <input className="input up" placeholder="TITULAR" value={d[k]?.title ?? ''} onChange={(e) => setB(k, 'title', e.target.value)} />
              <input className="input" placeholder="Horario o detalle" value={d[k]?.info ?? ''} onChange={(e) => setB(k, 'info', e.target.value)} />
            </div>
          ))}
          <Field label="Logo"><Seg value={d.logo ?? 'auto'} onChange={(v) => setD((x) => ({ ...x, logo: v === 'auto' ? undefined : v }))} options={[{ v: 'auto', l: 'Auto' }, { v: 'arriba', l: 'Arriba' }, { v: 'abajo', l: 'Abajo' }, { v: 'no', l: 'Sin logo' }]} /></Field>
        </div>
      </div>
    </Modal>
  );
}
