// Historias en lote: varias marcas a la vez. Se eligen las marcas, se sueltan las fotos de cada una y salen
// 2 semanas de historias con sus días y su hora. Se revisan (OK o «esta no me gusta») y un botón las programa todas.
import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarCheck, Check, Download, ImagePlus, Loader2, RefreshCw, Sparkles, ThumbsDown, Trash2 } from 'lucide-react';
import { useStore } from '../store/store';
import type { Client, StoryDesign, StoryKit, StoryTemplate } from '../domain/types';
import { assignTopics, finishDesign, hasMeals, pickExamples, storyKitOf, WD, breakfastHours } from '../domain/storyKits';
import { addDays, fmtShort, weekday } from '../domain/dates';
import { BackLink, DaysPicker, Field, toast } from '../components/ui';
import { href } from '../router';
import { uploadMedia } from '../lib/media';
import { cloudEnabled } from '../lib/supabase';
import { storyTexts } from '../lib/assistant';
import { canvasBlob, drawStory, fixTemplate, loadStoryFonts, openImage } from '../lib/storyRender';
import { markStoryDone, scheduleStory, storyRuleOf, storyTimeOf } from '../lib/storySchedule';
import { ui } from '../lib/uisound';
import { StoryFix } from '../components/StoryFix';
import { designLine, EditItem, useLogo, type Item, type Topic } from './Creator';

const DAYS = 14;
interface Status { n: number; ok: number; sent: number; need: number; mc: boolean }
interface Handle { program: (onlyOk: boolean) => Promise<{ ok: number; total: number; err: string }>; zip: () => Promise<void> }

export function StoryBatch() {
  const { state, today } = useStore();
  const clients = state.clients.filter((c) => !c.archived);
  const [sel, setSel] = useState<string[]>(() => clients.filter((c) => c.metricoolBlogId && (c.storyKit?.examples?.length || storyKitOf(c.id, c.storyKit).examples?.length)).map((c) => c.id));
  const [start, setStart] = useState(addDays(today, 1));
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState('');
  const handles = useRef<Record<string, Handle>>({});
  const chosen = clients.filter((c) => sel.includes(c.id));
  const tot = chosen.reduce((a, c) => { const s = status[c.id]; return s ? { n: a.n + s.n, ok: a.ok + s.ok, sent: a.sent + s.sent } : a; }, { n: 0, ok: 0, sent: 0 });
  const inMc = chosen.filter((c) => c.metricoolBlogId);

  const programAll = async () => {
    if (!tot.n || busy) return;
    if (!cloudEnabled) return toast('En la vista previa no se programa.');
    const pend = inMc.reduce((a, c) => a + (status[c.id] ? status[c.id].n - status[c.id].ok : 0), 0);
    const onlyOk = tot.ok > 0 && pend > 0 && !confirm(`Hay ${pend} sin OK. ¿Programarlas también? (Cancelar = solo las ${tot.ok} con OK)`);
    setBusy(true);
    let ok = 0;
    let total = 0;
    const errs: string[] = [];
    for (const c of inMc) {
      const h = handles.current[c.id];
      if (!h) continue;
      setProg(`Programando ${c.name}…`);
      const r = await h.program(onlyOk);
      ok += r.ok;
      total += r.total;
      if (r.err) errs.push(`${c.name}: ${r.err}`);
    }
    setBusy(false);
    setProg('');
    ui(ok ? 'pick' : 'tap');
    toast(ok === total ? `Listo: ${ok} historias programadas en Metricool.` : `${ok} de ${total} programadas. ${errs[0]?.slice(0, 160) ?? ''} Pulsad otra vez para reintentar las que faltan.`);
  };

  return (
    <>
      <BackLink to={{ name: 'creador' }}>Creador</BackLink>
      <div className="page-head">
        <div>
          <p className="kicker">Creador · 2 semanas de historias</p>
          <h1>Historias en lote</h1>
        </div>
      </div>
      <section className="card">
        <p className="muted" style={{ marginTop: 0 }}>Elegid las marcas, soltad las fotos de cada una (una foto = una historia, por orden) y salen hechas con sus días y su hora. Revisadlas con <b>OK</b> o <b>👎</b> y programadlas todas de golpe.</p>
        <div className="sb-brands">
          {clients.map((c) => {
            const on = sel.includes(c.id);
            const ex = storyKitOf(c.id, c.storyKit).examples?.length ?? 0;
            return (
              <button key={c.id} type="button" className={`sb-brand${on ? ' on' : ''}`} aria-pressed={on} onClick={() => { ui('tap'); setSel((s) => (on ? s.filter((x) => x !== c.id) : [...s, c.id])); }}>
                <span className={`dot-sw sw-${c.swatch ?? 'mint'}`} />
                <b>{c.name}</b>
                <small>{!ex ? 'sin ejemplos' : c.metricoolBlogId ? `${ex} ejemplos` : 'sin Metricool (ZIP)'}</small>
              </button>
            );
          })}
        </div>
        <div className="cr-opts" style={{ marginTop: 12 }}>
          <Field label="Empezar el"><input className="input" type="date" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} /></Field>
          <p className="muted" style={{ alignSelf: 'end', margin: '0 0 10px', fontSize: 13 }}>Hasta el {fmtShort(addDays(start, DAYS - 1))} (2 semanas).</p>
        </div>
      </section>

      {chosen.map((c) => (
        <BrandBatch key={c.id} client={c} start={start}
          onStatus={(s) => setStatus((x) => (JSON.stringify(x[c.id]) === JSON.stringify(s) ? x : { ...x, [c.id]: s }))}
          register={(h) => { handles.current[c.id] = h; }} />
      ))}

      {tot.n > 0 && (
        <div className="sb-dock">
          <span><b>{tot.n}</b> historias · {tot.ok} con OK{tot.sent ? ` · ${tot.sent} ya en Metricool` : ''}</span>
          {busy && <span className="muted"><Loader2 className="spin" /> {prog}</span>}
          <span style={{ flex: 1 }} />
          <button className="btn primary big" disabled={busy || !inMc.length} onClick={() => void programAll()}>
            {busy ? <Loader2 className="spin" /> : <CalendarCheck />}Programar todas en Metricool
          </button>
        </div>
      )}
    </>
  );
}

function BrandBatch({ client, start, onStatus, register }: { client: Client; start: string; onStatus: (s: Status) => void; register: (h: Handle) => void }) {
  const { state, api, today } = useStore();
  const saved = client.storyKit;
  const kit = useMemo(() => storyKitOf(client.id, saved), [client.id, saved]);
  const t = useMemo(() => fixTemplate(kit.template), [kit.template]);
  const logo = useLogo(client, t);
  const rule = storyRuleOf(state, client.id);
  const [days, setDays] = useState<number[]>(rule?.days?.length ? rule.days : [0, 1, 2, 3, 4, 5, 6]);
  const [hour, setHour] = useState(() => storyTimeOf(rule));
  const [files, setFiles] = useState<{ id: string; file: File }[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e6) + 1);
  const [sent, setSent] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState('');
  const [edit, setEdit] = useState<Item | null>(null);
  const [fix, setFix] = useState<Item | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const examples = kit.examples ?? [];
  const meals = hasMeals(kit);
  const setKit = (p: Partial<StoryKit>) => api.updateClient(client.id, { storyKit: { refs: [], ...saved, ...p } });

  const dates = useMemo(() => {
    const out: string[] = [];
    for (let i = 0; i < DAYS; i++) { const d = addDays(start, i); if (days.includes(weekday(d))) out.push(d); }
    return out;
  }, [start, days.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  const need = dates.length;

  // Cada foto → su día y unos textos de los vuestros (lo tocado a mano se respeta)
  useEffect(() => {
    const use = files.slice(0, need);
    const ds = dates.slice(0, use.length);
    const wds = ds.map(weekday);
    const topics: Topic[] = meals ? assignTopics(ds, wds, Math.round(use.length / 2)) : ds.map(() => 'otro');
    const picks = pickExamples(examples, topics.map((topic, i) => ({ wd: wds[i], topic })), seed);
    setItems((cur) => use.map((f, i) => {
      const old = cur.find((x) => x.id === f.id);
      if (old && (old.edited || old.src === 'nueva') && old.date === ds[i] && old.topic === topics[i]) return old;
      return { id: f.id, file: f.file, date: ds[i], topic: topics[i], design: finishDesign(picks[i] ?? {}, wds[i], topics[i]), src: 'vuestra', ok: old?.ok && old.date === ds[i] ? old.ok : undefined, thumb: old?.thumb, thumbKey: old?.thumbKey };
    }));
  }, [files, dates.join(','), seed, JSON.stringify(examples)]); // eslint-disable-line react-hooks/exhaustive-deps

  // Miniaturas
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
      setItems((cur) => [...cur]);
    })();
  }, [items, tKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const okN = items.filter((x) => x.ok).length;
  const sentN = items.filter((x) => sent[x.id]).length;
  useEffect(() => { onStatus({ n: items.length, ok: okN, sent: sentN, need, mc: !!client.metricoolBlogId }); }, [items.length, okN, sentN, need]); // eslint-disable-line react-hooks/exhaustive-deps

  const render = async (it: Item, cv: HTMLCanvasElement) => {
    const img = await openImage(it.file, 2400);
    drawStory(cv, img as any, t, it.design, logo, 1);
    if ('close' in img) (img as ImageBitmap).close();
    return canvasBlob(cv, 0.92);
  };
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const sentRef = useRef(sent);
  sentRef.current = sent;
  register({
    program: async (onlyOk) => {
      const list = itemsRef.current.filter((x) => !sentRef.current[x.id] && (!onlyOk || x.ok));
      let ok = 0;
      let err = '';
      if (list.some((x) => `${x.date}T${hour}` < `${today}T${new Date().toTimeString().slice(0, 5)}`)) return { ok: 0, total: list.length, err: 'alguna es de una hora que ya ha pasado' };
      await loadStoryFonts(t);
      const cv = document.createElement('canvas');
      for (const it of list) {
        try {
          const id = await scheduleStory(client, await render(it, cv), it.date, hour);
          markStoryDone(api, state, client.id, it.date, id, hour);
          setSent((s) => ({ ...s, [it.id]: id }));
          ok++;
        } catch (e) { err ||= (e as Error).message; }
      }
      return { ok, total: list.length, err };
    },
    zip: () => handlesZip(),
  });

  const pick = (list: FileList | null) => {
    if (!list?.length) return;
    const add = [...list].filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|heic|webp)$/i.test(f.name)).sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true }));
    setFiles((cur) => [...cur, ...add.map((file, i) => ({ id: `${client.id}-${Date.now()}-${cur.length + i}`, file }))]);
    if (files.length + add.length > need) toast(`${client.name}: sobran ${files.length + add.length - need} fotos (solo hay ${need} días en las 2 semanas).`);
    ui('pick');
  };

  /** Banano escribe la mitad con vuestro estilo (la otra mitad, vuestras frases). */
  const half = async () => {
    if (!cloudEnabled) return toast('En la vista previa Banano no puede escribir.');
    setBusy('texts');
    try {
      const ex = examples.map((e) => finishDesign(e, 2, e.topic ?? 'otro'));
      const todo = items.filter((x, i) => i % 2 === 1 && !x.edited);
      const r = await storyTexts(state, today, client.id, { examples: ex, rules: kit.rules, summary: kit.summary, keep: kit.keep, vary: kit.vary, lessons: kit.lessons }, todo.map((x) => {
        const wd = weekday(x.date);
        const h = x.topic === 'desayuno' ? breakfastHours(wd) : undefined;
        return { i: items.indexOf(x) + 1, date: fmtShort(x.date), weekday: WD[wd], topic: x.topic === 'otro' ? 'historia' : x.topic, hours: h?.h };
      }));
      setItems((cur) => cur.map((x, j) => {
        const d = r.find((y) => y.i === j + 1);
        if (!d || x.edited) return x;
        const { i: _i, ...design } = d;
        void _i;
        return { ...x, design: finishDesign(design, weekday(x.date), x.topic), src: 'nueva', ok: false };
      }));
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy('');
    }
  };

  /** OK: se guarda como ejemplo (texto + imagen) para que acierte cada vez más. */
  const approve = async (it: Item) => {
    setItems((cur) => cur.map((x) => (x.id === it.id ? { ...x, ok: !x.ok } : x)));
    if (it.ok || !cloudEnabled) return;
    ui('pick');
    try {
      await loadStoryFonts(t);
      const img = await openImage(it.file, 1400);
      const cv = document.createElement('canvas');
      drawStory(cv, img as any, t, it.design, logo, 0.55);
      if ('close' in img) (img as ImageBitmap).close();
      const ref = await uploadMedia(new File([await canvasBlob(cv, 0.86)], 'ok.jpg', { type: 'image/jpeg' }), 1080);
      const ex = saved?.examples ?? kit.examples ?? [];
      const { days: _d, ...design } = it.design;
      void _d;
      const dup = ex.some((e) => designLine(e) === designLine(design));
      setKit({ examples: dup ? ex : [...ex, design].slice(-80), refs: [...(saved?.refs ?? []), ref].slice(-120), fresh: (saved?.fresh ?? 0) + 1 });
    } catch { /* se queda el OK aunque no se guarde el ejemplo */ }
  };

  const other = (it: Item): StoryDesign => {
    const pool = examples.filter((e) => (e.topic ?? 'otro') === it.topic && (!e.days || e.days.includes(weekday(it.date))));
    const e = (pool.length ? pool : examples)[Math.floor(Math.random() * (pool.length || examples.length))] ?? {};
    return finishDesign(e, weekday(it.date), it.topic);
  };

  return (
    <section className="card sb-card">
      <div className="card-h">
        <h2><span className={`dot-sw sw-${client.swatch ?? 'mint'}`} /> {client.name}</h2>
        <span className="sub">{items.length}/{need} · {okN} OK{sentN ? ` · ${sentN} en Metricool` : ''}</span>
      </div>
      {!examples.length && (
        <p className="note warn">Aún no hay ejemplos de {client.name}. Saldrán con un texto genérico: preparadla en <a href={href({ name: 'creador', id: client.id, tool: 'historias' })}>Creador → {client.name} → Estilo y ejemplos</a>.</p>
      )}
      <div className="cr-opts">
        <button className="btn primary" onClick={() => input.current?.click()} disabled={!!busy}><ImagePlus />{files.length ? 'Añadir más fotos' : `Elegir ${need} fotos`}</button>
        <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
        <Field label="Días"><DaysPicker value={days} onChange={setDays} /></Field>
        <Field label={client.metricoolBlogId ? 'Hora' : 'Hora (sin Metricool)'}><input className="input" type="time" value={hour} onChange={(e) => e.target.value && setHour(e.target.value)} style={{ width: 140 }} /></Field>
      </div>
      {items.length > 0 && (
        <>
          <div className="chips-row" style={{ margin: '12px 0' }}>
            <button className="btn sm" disabled={!!busy} onClick={() => { ui('tap'); setSeed((s) => s + 7919); }}><RefreshCw />Otra combinación</button>
            <button className="btn sm" disabled={!!busy || !cloudEnabled} onClick={() => void half()}>{busy === 'texts' ? <Loader2 className="spin" /> : <Sparkles />}Mitad nuevas (Banano)</button>
            {!client.metricoolBlogId && <button className="btn sm" disabled={!!busy} onClick={async () => { setBusy('zip'); try { await handlesZip(); } finally { setBusy(''); } }}>{busy === 'zip' ? <Loader2 className="spin" /> : <Download />}Descargar ZIP</button>}
            <button className="btn sm ghost" disabled={!!busy} onClick={() => { if (confirm(`¿Quitar las fotos de ${client.name}?`)) { setFiles([]); setItems([]); } }}><Trash2 />Quitar</button>
          </div>
          <div className="cr-grid">
            {items.map((it, i) => (
              <div key={it.id} className="cr-item-w">
                <button className="cr-item" onClick={() => { ui('open'); setEdit(it); }}>
                  {it.thumb ? <img src={it.thumb} alt="" /> : <span className="cr-ph"><Loader2 className="spin" /></span>}
                  <small>{it.src === 'nueva' && <em className="cr-new">✦</em>}<b>{i + 1}</b> · {WD[weekday(it.date)].slice(0, 3)} {fmtShort(it.date).replace(/^\S+\s/, '')}{it.topic !== 'otro' && <i className={`cr-dot ${it.topic}`} title={it.topic} />}</small>
                </button>
                <span className="cr-acts">
                  <button className="cr-no" onClick={() => { ui('open'); setFix(it); }} title="Esta no me gusta"><ThumbsDown /></button>
                  <button className={`cr-ok${it.ok ? ' on' : ''}`} onClick={() => void approve(it)} aria-pressed={!!it.ok}>{it.ok ? <Check /> : null}OK</button>
                </span>
                {sent[it.id] && <span className="cr-sent">✓ en Metricool</span>}
              </div>
            ))}
          </div>
        </>
      )}
      {fix && (
        <StoryFix clientId={client.id} file={fix.file} t={t} logo={logo} design={fix.design} lessons={kit.lessons ?? []}
          onClose={() => setFix(null)}
          onApply={(d, tpl, lesson) => {
            setItems((cur) => cur.map((x) => (x.id === fix.id ? { ...x, design: d, edited: true, ok: false } : x)));
            const p: Partial<StoryKit> = {};
            if (tpl) p.template = tpl as StoryTemplate;
            if (lesson) p.lessons = [...(kit.lessons ?? []).filter((l) => l !== lesson), lesson].slice(-30);
            if (Object.keys(p).length) setKit(p);
          }}
          onLike={(d) => { const x = { ...fix, design: d, edited: true, ok: false }; setItems((cur) => cur.map((y) => (y.id === fix.id ? x : y))); setFix(null); void approve(x); }} />
      )}
      {edit && (
        <EditItem it={edit} t={t} logo={logo} meals={meals} other={other} onClose={() => setEdit(null)}
          onSave={(x) => { setItems((cur) => cur.map((y) => (y.id === x.id ? { ...x, edited: true } : y))); setEdit(null); }}
          onDelete={() => { setFiles((cur) => cur.filter((x) => x.id !== edit.id)); setEdit(null); }} />
      )}
    </section>
  );

  async function handlesZip() {
    await loadStoryFonts(t);
    const { zipSync } = await import('fflate');
    const out: Record<string, Uint8Array> = {};
    const cv = document.createElement('canvas');
    for (let i = 0; i < items.length; i++) out[`${String(i + 1).padStart(3, '0')} · ${items[i].date} ${WD[weekday(items[i].date)]}.jpg`] = new Uint8Array(await (await render(items[i], cv)).arrayBuffer());
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([zipSync(out, { level: 0 })], { type: 'application/zip' }));
    a.download = `Historias ${client.name} ${fmtShort(start)}.zip`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 8000);
    ui('pick');
  }
}
