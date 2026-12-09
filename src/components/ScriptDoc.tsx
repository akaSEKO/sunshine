// Guion de rodaje: documento vertical (para leer en el móvil el día de grabación), con el estilo del plan de la marca.
// Las piezas se reparten en páginas de 390×844 sin partir ningún bloque.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronLeft, ChevronRight, Download, LayoutList, PenLine, Undo2, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { ZoomStage } from './ZoomStage';
import type { Client, ContentPlan, PieceRef, ShootBlock, ShootScript, ShootShot } from '../domain/types';
import { itemColor, monthUpper, packColor, planMain } from '../domain/plans';
import { resolveMedia } from '../lib/media';
import { Add, EdCtx, T, usePlanImgs, saveOrShare } from './PlanDoc';
import { planImgRefs } from '../domain/plans';
import { allPieces, shotOf, whereIs } from '../domain/script';

export const SW = 390;
export const SH = 844;
const PAD_T = 34;
const PAD_B = 30;

/** Huella del plan: si cambia, el guion se ha quedado viejo. */
export const planSig = (p: ContentPlan) =>
  JSON.stringify([p.items.map((i) => [i.format, i.concept, i.description, i.how]), (p.stories ?? []).map((s) => [s.concept, s.pieces.map((x) => x.desc)]), p.shootingIntro]);

function Tag({ r, plan, client, small }: { r: PieceRef; plan: ContentPlan; client: Client; small?: boolean }) {
  const [a, b] = r.slice(1).split('.');
  const n = Number(a);
  if (r[0] === 'H') {
    const p = plan.stories?.[n - 1];
    if (!p) return null;
    const j = b ? Number(b) : 0;
    const piece = j ? p.pieces[j - 1] : undefined;
    if (j && !piece) return null;
    return (
      <span className={`sd-tag${small ? ' sm' : ''}`} style={{ ['--c' as string]: packColor(client, p, n) }}>
        <b>{j ? `Pack ${n} · ${j}` : `Pack ${n}`}</b>{piece ? piece.kind : 'Historias'}
      </span>
    );
  }
  const it = plan.items[n - 1];
  if (!it) return null;
  return <span className={`sd-tag${small ? ' sm' : ''}`} style={{ ['--c' as string]: itemColor(client, it, n, plan.items.length) }}><b>Post {n}</b>{it.format}</span>;
}

/** Resumen del bloque: publicaciones y packs (sin repetir). */
const blockRefs = (refs: PieceRef[], shots: ShootShot[]) => {
  const all = [...refs, ...shots.flatMap((x) => x.refs ?? [])].map((r) => r.split('.')[0]);
  return [...new Set(all)].sort((a, b) => (a[0] === b[0] ? Number(a.slice(1)) - Number(b.slice(1)) : a[0] === 'P' ? -1 : 1));
};

interface Unit { node: ReactNode; newPage?: boolean; full?: boolean; keep?: boolean; bleed?: boolean; cls?: string }

type SU = (fn: (s: ShootScript) => ShootScript) => void;
const setAt = <X,>(arr: X[], i: number, v: X) => arr.map((x, k) => (k === i ? v : x));
const swap = <X,>(arr: X[], i: number, d: -1 | 1) => {
  const j = i + d;
  if (j < 0 || j >= arr.length) return arr;
  const out = [...arr];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
};

/** Nombre de una pieza para elegirla en una lista. */
function pieceLabel(r: PieceRef, plan: ContentPlan) {
  const [a, b] = r.slice(1).split('.').map(Number);
  if (r[0] === 'P') {
    const it = plan.items[a - 1];
    return it ? `Post ${a} · ${it.format} · ${it.concept}` : r;
  }
  const p = plan.stories?.[a - 1];
  if (!p) return r;
  if (!b) return `Pack ${a} entero · ${p.concept}`;
  const x = p.pieces[b - 1];
  return x ? `Pack ${a} · ${b} · ${x.kind} · ${x.desc}` : r;
}

/** «+ pieza»: desplegable con todas las piezas del plan (solo al editar). */
function AddRef({ plan, onPick, packs }: { plan: ContentPlan; onPick: (r: PieceRef) => void; packs?: boolean }) {
  const all = allPieces(plan);
  const opts = packs ? [...all, ...(plan.stories ?? []).map((_, i) => `H${i + 1}`)] : all;
  return (
    <span className="sd-addref">
      + pieza
      <select value="" onChange={(e) => e.target.value && onPick(e.target.value)} aria-label="Añadir pieza">
        <option value="">Elegir pieza…</option>
        {opts.map((r) => <option key={r} value={r}>{pieceLabel(r, plan)}</option>)}
      </select>
    </span>
  );
}

function units(script: ShootScript, plan: ContentPlan, client: Client, logo: string | undefined, su?: SU): Unit[] {
  const main = plan.look?.main ?? planMain(client);
  const name = client.name.toUpperCase();
  const tag = (r: PieceRef) => <Tag key={r} r={r} plan={plan} client={client} />;
  const stag = (r: PieceRef) => <Tag key={r} r={r} plan={plan} client={client} small />;
  /** Etiqueta con × para quitarla (al editar). */
  const xtag = (r: PieceRef, onX: () => void) => (
    <span key={r} className="sd-xtag"><Tag r={r} plan={plan} client={client} small />{su && <button type="button" className="sd-x" aria-label="Quitar pieza" onClick={onX}>×</button>}</span>
  );
  const tx = (k: string, d: string) => script.texts?.[k] ?? d;
  const stx = (k: string) => (su ? (v: string) => su((x) => ({ ...x, texts: { ...x.texts, [k]: v } })) : undefined);
  const blocks = script.days.reduce((s, d) => s + d.blocks.length, 0);
  // Cada sección por separado: luego se juntan en el orden elegido (y sin las quitadas)
  const sec: Record<string, Unit[]> = {};
  let out: Unit[] = (sec.portada = []);
  const hide = (key: string) => su?.((x) => ({ ...x, layout: { ...x.layout, hidden: [...new Set([...(x.layout?.hidden ?? []), key])] } }));
  /** Título grande de una sección: editable y con «Quitar sección» al editar. */
  const secH = (key: string, a: string, b: string, small?: boolean) => (
    <div className="sd-sec">
      <h2 className={`sd-h2${small ? ' small' : ''}`} style={{ ['--m' as string]: main }}>
        <T v={tx(`h.${key}.a`, a)} save={stx(`h.${key}.a`)} /> <b><T v={tx(`h.${key}.b`, b)} save={stx(`h.${key}.b`)} /></b>
      </h2>
      {su && <button type="button" className="sd-secx" onClick={() => hide(key)}>Quitar sección</button>}
    </div>
  );
  out.push({
    full: true,
    node: (
      <div className="sd-cover" style={{ background: main }}>
        {logo && <img className="sd-logo" src={logo} alt="" />}
        <div className="sd-ct"><T v={tx('cover.t1', 'GUION DE')} save={stx('cover.t1')} /><br /><T v={tx('cover.t2', 'RODAJE')} save={stx('cover.t2')} /></div>
        <div className="sd-cm"><T v={tx('cover.m', `${monthUpper(plan.month)} ${plan.month.slice(0, 4)} · [${name}]`)} save={stx('cover.m')} /></div>
        <div className="sd-stats">
          <div><b>{script.days.length}</b>{script.days.length === 1 ? 'jornada' : 'jornadas'}</div>
          <div><b>{plan.items.length}</b>posts</div>
          {plan.stories?.length ? <div><b>{plan.stories.length}</b>packs</div> : <div><b>{blocks}</b>bloques</div>}
        </div>
        <p className="sd-cnote"><T v={tx('cover.note', 'Ordenado para grabar lo más seguido posible. Las ideas de planos son orientativas: lo vais adaptando sobre la marcha.')} save={stx('cover.note')} multi /></p>
      </div>
    ),
  });
  out = sec.vistazo = [];
  out.push({ newPage: true, keep: true, cls: 'h2u', node: secH('vistazo', 'EL RODAJE DE', 'UN VISTAZO') });
  script.days.forEach((d, i) =>
    out.push({
      node: (
        <div className="sd-tl" style={{ ['--m' as string]: main }}>
          <div className="sd-tlh"><b>{script.days.length > 1 ? `Día ${i + 1}` : d.title}</b>{script.days.length > 1 ? ` · ${d.when}` : d.when ? ` · ${d.when}` : ''}<small>{d.time}</small></div>
          <ol>{d.blocks.map((b, k) => <li key={k}><span>{b.time ?? ''}</span><em>{script.days.slice(0, i).reduce((t, x) => t + x.blocks.length, 0) + k + 1}</em>{b.title}</li>)}</ol>
        </div>
      ),
    }),
  );
  /* Qué tener listo */
  out = sec.listo = [];
  const setReady = (fn: (r: ShootScript['ready']) => ShootScript['ready']) => su?.((x) => ({ ...x, ready: fn(x.ready) }));
  if (script.ready.length || su) {
    out.push({ keep: true, cls: 'h2s', node: secH('listo', 'QUÉ TENER', 'LISTO', true) });
    script.ready.forEach((g, i) =>
      out.push({
        node: (
          <div key={i} className="sd-rd" style={{ ['--m' as string]: main }}>
            <b><T v={g.group} save={su ? (v) => setReady((r) => (v ? setAt(r, i, { ...g, group: v }) : r.filter((_, q) => q !== i))) : undefined} ph="Grupo (vacío lo quita)" /></b>
            <ul>
              {g.items.map((x, k) => (
                <li key={k}><i /><T v={x} save={su ? (v) => setReady((r) => setAt(r, i, { ...g, items: v ? setAt(g.items, k, v) : g.items.filter((_, q) => q !== k) })) : undefined} ph="Vacío se quita" /></li>
              ))}
            </ul>
            <Add className="sd-add" onClick={() => setReady((r) => setAt(r, i, { ...g, items: [...g.items, 'Nueva cosa'] }))}>+ Añadir</Add>
          </div>
        ),
      }),
    );
    if (su) out.push({ node: <Add className="sd-add wide" onClick={() => setReady((r) => [...r, { group: 'Nuevo grupo', items: ['Nueva cosa'] }])}>+ Añadir grupo</Add> });
  }
  /* Esto no se graba */
  out = sec.nograba = [];
  const setNo = (fn: (r: ShootScript['noFilm']) => ShootScript['noFilm']) => su?.((x) => ({ ...x, noFilm: fn(x.noFilm) }));
  if (script.noFilm.length || su) {
    out.push({ keep: true, cls: 'h2s', node: secH('nograba', 'ESTO NO SE', 'GRABA', true) });
    script.noFilm.forEach((x, i) =>
      out.push({
        node: (
          <div key={i} className="sd-nofilm">
            {su ? (
              <span className="sd-xtag">
                <Tag r={x.ref} plan={plan} client={client} />
                <span className="sd-addref swap">cambiar<select value={x.ref} onChange={(e) => setNo((r) => setAt(r, i, { ...x, ref: e.target.value }))}>{[...allPieces(plan), ...(plan.stories ?? []).map((_, q) => `H${q + 1}`)].map((r) => <option key={r} value={r}>{pieceLabel(r, plan)}</option>)}</select></span>
              </span>
            ) : tag(x.ref)}
            <span><T v={x.why} save={su ? (v) => setNo((r) => (v ? setAt(r, i, { ...x, why: v }) : r.filter((_, q) => q !== i))) : undefined} ph="Vacío se quita" /></span>
          </div>
        ),
      }),
    );
    if (su) out.push({ node: <span className="sd-addrow"><AddRef plan={plan} packs onPick={(r) => setNo((n) => [...n, { ref: r, why: 'Cómo se hace sin grabar' }])} /></span> });
  }
  /* Las jornadas y sus bloques */
  out = sec.dias = [];
  const setDay = (di: number, fn: (d: ShootScript['days'][number]) => ShootScript['days'][number]) => su?.((x) => ({ ...x, days: x.days.map((d, q) => (q === di ? fn(d) : d)) }));
  const setBlock = (di: number, bi: number, fn: (b: ShootBlock) => ShootBlock) => setDay(di, (d) => ({ ...d, blocks: d.blocks.map((b, q) => (q === bi ? fn(b) : b)) }));
  const newBlock = (): ShootBlock => ({ title: 'Nuevo bloque', why: '', refs: [], shots: [{ text: 'Nuevo plano', refs: [] }] });
  /** Pasa un bloque al día anterior (al final) o al siguiente (al principio). */
  const moveDay = (di: number, bi: number, dir: -1 | 1) =>
    su?.((x) => {
      const b = x.days[di].blocks[bi];
      return {
        ...x,
        days: x.days.map((d, q) =>
          q === di ? { ...d, blocks: d.blocks.filter((_, z) => z !== bi) } : q === di + dir ? { ...d, blocks: dir < 0 ? [...d.blocks, b] : [b, ...d.blocks] } : d,
        ),
      };
    });
  let bn = 0;
  script.days.forEach((d, i) => {
    out.push({
      newPage: true,
      bleed: true,
      node: (
        <div className="sd-dayh" style={{ background: main }}>
          {su && (
            <div className="sd-bctl light">
              <button type="button" aria-label="Día antes" disabled={!i} onClick={() => su((x) => ({ ...x, days: swap(x.days, i, -1) }))}>↑</button>
              <button type="button" aria-label="Día después" disabled={i >= script.days.length - 1} onClick={() => su((x) => ({ ...x, days: swap(x.days, i, 1) }))}>↓</button>
              <button type="button" aria-label="Borrar el día" className="danger" disabled={script.days.length < 2} onClick={() => { if (confirm(`¿Borrar el día «${d.title}» con sus ${d.blocks.length} bloques?`)) su((x) => ({ ...x, days: x.days.filter((_, q) => q !== i) })); }}>🗑</button>
            </div>
          )}
          <span className="sd-dn">{script.days.length > 1 ? `DÍA ${i + 1}` : 'EL DÍA DE GRABACIÓN'}</span>
          <h2 className="sd-h2"><T v={d.title} save={su ? (v) => setDay(i, (x) => ({ ...x, title: v })) : undefined} className="pd-up" ph="TÍTULO DEL DÍA" /></h2>
          <small><T v={d.when} save={su ? (v) => setDay(i, (x) => ({ ...x, when: v })) : undefined} ph="Cuándo" />{(d.time || su) && ' · '}<T v={d.time ?? ''} save={su ? (v) => setDay(i, (x) => ({ ...x, time: v || undefined })) : undefined} ph="Horario" /></small>
          {(d.intro || su) && <p><T v={d.intro} save={su ? (v) => setDay(i, (x) => ({ ...x, intro: v })) : undefined} multi ph="Resumen del día" /></p>}
        </div>
      ),
    });
    if (su) out.push({ node: <Add className="sd-add wide" onClick={() => setDay(i, (x) => ({ ...x, blocks: [newBlock(), ...x.blocks] }))}>+ Añadir bloque al principio</Add> });
    d.blocks.forEach((b, bi) => {
      const k = bn++;
      const shots = b.shots.map(shotOf);
      const sum = blockRefs(b.refs, shots);
      const up = (fn: (b: ShootBlock) => ShootBlock) => setBlock(i, bi, fn);
      const setShots = (arr: ShootShot[]) => up((x) => ({ ...x, shots: arr }));
      out.push({
        node: (
          <section className={`sd-block${su ? ' editing' : ''}`} style={{ ['--m' as string]: main }}>
            {su && (
              <div className="sd-bctl">
                <button type="button" aria-label="Subir" disabled={!bi && !i} onClick={() => (bi ? setDay(i, (x) => ({ ...x, blocks: swap(x.blocks, bi, -1) })) : moveDay(i, bi, -1))}>↑</button>
                <button type="button" aria-label="Bajar" disabled={bi >= d.blocks.length - 1 && i >= script.days.length - 1} onClick={() => (bi < d.blocks.length - 1 ? setDay(i, (x) => ({ ...x, blocks: swap(x.blocks, bi, 1) })) : moveDay(i, bi, 1))}>↓</button>
                <button type="button" aria-label="Borrar el bloque" className="danger" onClick={() => { if (confirm(`¿Borrar el bloque «${b.title}»?`)) setDay(i, (x) => ({ ...x, blocks: x.blocks.filter((_, q) => q !== bi) })); }}>🗑</button>
              </div>
            )}
            <div className="sd-bh">
              <span className="sd-bn">{k + 1}</span>
              <div>
                <h3><T v={b.title} save={su ? (v) => up((x) => ({ ...x, title: v })) : undefined} ph="Qué se hace" /></h3>
                <small><T v={b.time ?? ''} save={su ? (v) => up((x) => ({ ...x, time: v || undefined })) : undefined} ph="Hora" />{(b.dur || su) && ' · '}<T v={b.dur ?? ''} save={su ? (v) => up((x) => ({ ...x, dur: v || undefined })) : undefined} ph="Duración" /></small>
              </div>
            </div>
            {(b.why || su) && <p className="sd-why"><T v={b.why} save={su ? (v) => up((x) => ({ ...x, why: v })) : undefined} ph="Por qué va aquí" /></p>}
            {sum.length > 0 && <div className="sd-tags">{sum.map(tag)}</div>}
            <ul className="sd-shots">
              {shots.map((x, q) => (
                <li key={q}><i /><span>
                  <T v={x.text} save={su ? (v) => setShots(v ? setAt(shots, q, { ...x, text: v }) : shots.filter((_, z) => z !== q)) : undefined} ph="Plano (vacío se quita)" />
                  {(x.refs?.length || su) ? (
                    <span className="sd-stags">
                      {su ? (x.refs ?? []).map((r) => xtag(r, () => setShots(setAt(shots, q, { ...x, refs: (x.refs ?? []).filter((y) => y !== r) })))) : (x.refs ?? []).map(stag)}
                      {su && <AddRef plan={plan} onPick={(r) => setShots(setAt(shots, q, { ...x, refs: [...new Set([...(x.refs ?? []), r])] }))} />}
                    </span>
                  ) : null}
                </span></li>
              ))}
            </ul>
            <Add className="sd-add" onClick={() => setShots([...shots, { text: 'Nuevo plano', refs: [] }])}>+ Añadir plano</Add>
            {(b.need || su) && <p className="sd-need"><b>Hace falta:</b> <T v={b.need ?? ''} save={su ? (v) => up((x) => ({ ...x, need: v || undefined })) : undefined} ph="(nada; vacío no sale)" /></p>}
            {(b.tip || su) && <p className="sd-tip">★ <T v={b.tip ?? ''} save={su ? (v) => up((x) => ({ ...x, tip: v || undefined })) : undefined} ph="Truco (vacío no sale)" /></p>}
          </section>
        ),
      });
      if (su) out.push({ node: <Add className="sd-add wide" onClick={() => setDay(i, (x) => ({ ...x, blocks: [...x.blocks.slice(0, bi + 1), newBlock(), ...x.blocks.slice(bi + 1)] }))}>+ Añadir bloque aquí</Add> });
    });
  });
  if (su) out.push({ node: <Add className="sd-add wide day" onClick={() => su((x) => ({ ...x, days: [...x.days, { title: 'Otro día', when: '', intro: '', blocks: [newBlock()] }] }))}>+ Añadir otro día de rodaje</Add> });
  // Pieza a pieza: cada publicación y cada historia, con dónde se graba (o por qué no)
  const w = whereIs(script);
  const where = (r: PieceRef) => {
    const bl = w.of(r);
    if (bl.length) return <span className="sd-where">{bl.length === 1 ? 'Bloque' : 'Bloques'} {bl.join(', ')}</span>;
    const y = w.why(r);
    return y ? <span className="sd-where no">No se graba · {y}</span> : <span className="sd-where miss">Sin colocar: añadidla a un plano o a «Esto no se graba»</span>;
  };
  const pieces = allPieces(plan);
  out = sec.pieza = [];
  out.push({ newPage: true, keep: true, cls: 'h2u', node: secH('pieza', 'PIEZA A', 'PIEZA') });
  out.push({ keep: true, node: <p className="sd-lead"><T v={tx('pieza.lead', 'Antes de irnos, marcad cada pieza. Al lado, en qué bloque se graba.')} save={stx('pieza.lead')} /></p> });
  const posts = pieces.filter((r) => r[0] === 'P');
  if (posts.length) out.push({ keep: true, cls: 'ixh', node: <div className="sd-ixh">Publicaciones</div> });
  posts.forEach((r) => {
    const it = plan.items[Number(r.slice(1)) - 1];
    out.push({ cls: 'ix', node: <div className="sd-ix"><i />{tag(r)}<div><b>{it.concept}</b>{where(r)}</div></div> });
  });
  (plan.stories ?? []).forEach((p, k) => {
    out.push({ keep: true, cls: 'ixh', node: <div className="sd-ixh">Pack {k + 1} · {p.concept}</div> });
    p.pieces.forEach((x, j) => {
      const r = `H${k + 1}.${j + 1}`;
      out.push({ cls: 'ix', node: <div className="sd-ix"><i />{stag(r)}<div><b>{x.desc}</b>{where(r)}</div></div> });
    });
  });
  const hidden = new Set(script.layout?.hidden ?? []);
  return sectionOrder(script).filter((k) => !hidden.has(k)).flatMap((k) => sec[k] ?? []);
}

/** Secciones del guion, en el orden de serie. */
export const SCRIPT_SECTIONS: [string, string][] = [
  ['portada', 'Portada'], ['vistazo', 'El rodaje de un vistazo'], ['listo', 'Qué tener listo'], ['nograba', 'Esto no se graba'], ['dias', 'Días y bloques del rodaje'], ['pieza', 'Pieza a pieza'],
];
export function sectionOrder(s: ShootScript): string[] {
  const all = SCRIPT_SECTIONS.map(([k]) => k);
  const o = (s.layout?.order ?? []).filter((k) => all.includes(k));
  return [...o, ...all.filter((k) => !o.includes(k))];
}

/** Panel para quitar, volver a poner y reordenar las secciones del guion. */
function Sections({ script, su }: { script: ShootScript; su: SU }) {
  const order = sectionOrder(script);
  const hidden = new Set(script.layout?.hidden ?? []);
  const name = Object.fromEntries(SCRIPT_SECTIONS);
  const set = (o: string[], h: Set<string>) => su((x) => ({ ...x, layout: { order: o, hidden: [...h] } }));
  return (
    <div className="sd-secs">
      {order.map((k, i) => (
        <div key={k} className={`sd-secrow${hidden.has(k) ? ' off' : ''}`}>
          <label><input type="checkbox" checked={!hidden.has(k)} onChange={(e) => { const h = new Set(hidden); if (e.target.checked) h.delete(k); else h.add(k); set(order, h); }} />{name[k]}</label>
          <button type="button" className="icon-btn ghost sm" aria-label="Antes" disabled={!i} onClick={() => set(swap(order, i, -1), hidden)}>↑</button>
          <button type="button" className="icon-btn ghost sm" aria-label="Después" disabled={i >= order.length - 1} onClick={() => set(swap(order, i, 1), hidden)}>↓</button>
        </div>
      ))}
    </div>
  );
}

/** Reparte las piezas en páginas (midiendo cada una) y las dibuja. `onReady` avisa cuando están listas. */
export function ScriptPages({ script, plan, client, logo, k = 1, only, onReady, su, framed }: { script: ShootScript; plan: ContentPlan; client: Client; logo?: string; k?: number; only?: number; onReady?: (pages: number) => void; su?: SU; framed?: boolean }) {
  const us = units(script, plan, client, logo, su);
  const measure = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<number[][] | null>(null);
  const key = JSON.stringify(script) + planSig(plan) + (logo ? 'L' : '') + (su ? 'E' : '');
  useLayoutEffect(() => {
    let alive = true;
    void document.fonts.ready.then(() => {
      if (!alive || !measure.current) return;
      const hs = [...measure.current.children].map((el) => (el as HTMLElement).offsetHeight);
      const avail = SH - PAD_T - PAD_B;
      const out: number[][] = [];
      let cur: number[] = [];
      let h = 0;
      const flush = () => { if (cur.length) out.push(cur); cur = []; h = 0; };
      us.forEach((u, i) => {
        if (u.full) { flush(); out.push([i]); return; }
        if (u.newPage) flush();
        // Un título va con lo que le sigue: si no cabe junto, a la página siguiente
        const need = u.keep && i + 1 < us.length ? hs[i] + hs[i + 1] : hs[i];
        const room = avail + (cur.length === 0 && u.bleed ? PAD_T : 0);
        if (cur.length && h + need > room) flush();
        cur.push(i);
        h += hs[i];
      });
      flush();
      setPages(out);
      onReady?.(out.length);
    });
    return () => { alive = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const page = (idx: number[], n: number) => {
    const full = us[idx[0]]?.full;
    const bleed = us[idx[0]]?.bleed;
    const pg = (
      <div key={n} className={`sd-page${full ? ' full' : ''}${bleed ? ' bleed' : ''}`} style={{ width: SW, height: SH, transform: k !== 1 ? `scale(${k})` : undefined }}>
        {idx.filter((i) => us[i]).map((i) => <div key={i} className={`sd-u${us[i].cls ? ` ${us[i].cls}` : ''}`}>{us[i].node}</div>)}
      </div>
    );
    // Con escala, cada página va en su marco (si no, se montan unas sobre otras)
    return framed ? <div key={n} className="sd-frame" style={{ width: SW * k, height: SH * k }}>{pg}</div> : pg;
  };
  const body = (
    <>
      <div ref={measure} className="sd-measure" aria-hidden>
        {us.map((u, i) => <div key={i} className={`sd-u${u.full ? ' full' : ''}${u.cls ? ` ${u.cls}` : ''}`}>{u.node}</div>)}
      </div>
      {pages && (only !== undefined ? pages[only] && page(pages[only], only) : pages.map((p, n) => page(p, n)))}
    </>
  );
  return su ? <EdCtx.Provider value={EDITING}>{body}</EdCtx.Provider> : body;
}
/** Para los textos editables del guion (los cambios van por `su`, no por el plan). */
const EDITING = { up: () => undefined };

/** El guion en modo edición: páginas a lo ancho, se toca cualquier texto para cambiarlo. */
export function ScriptEditor({ script, plan, client, su, onUndo, canUndo, onDone }: { script: ShootScript; plan: ContentPlan; client: Client; su: SU; onUndo?: () => void; canUndo?: boolean; onDone?: () => void }) {
  const imgs = usePlanImgs(client);
  const [secs, setSecs] = useState(false);
  return (
    <div className="pd-editor">
      <ZoomStage
        baseW={SW}
        maxFit={1.3}
        tools={
          <>
            <PenLine />
            <span className="grow">Toca cualquier texto para cambiarlo; un plano o una línea vacíos se quitan. Con «+ pieza» dices para qué es cada plano.</span>
            <button type="button" className={`btn sm${secs ? ' primary' : ''}`} onClick={() => setSecs((v) => !v)}><LayoutList />Secciones</button>
            {onUndo && <button type="button" className="btn sm" disabled={!canUndo} onClick={onUndo}><Undo2 />Deshacer</button>}
            {onDone && <button type="button" className="btn sm primary" onClick={onDone}><Check />Listo</button>}
            {secs && <div className="zs-under"><Sections script={script} su={su} /></div>}
          </>
        }
      >
        {(k) => (
          <div className="sd-edit">
            <ScriptPages script={script} plan={plan} client={client} logo={imgs.logo} k={k} su={su} framed />
          </div>
        )}
      </ZoomStage>
    </div>
  );
}

/** Vista previa en la app: las páginas a lo ancho disponible. */
export function ScriptPreview({ script, plan, client }: { script: ShootScript; plan: ContentPlan; client: Client }) {
  const imgs = usePlanImgs(client);
  const ref = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(0.6);
  const [n, setN] = useState(0);
  const [all, setAll] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setK(Math.min(1, (el.clientWidth - 12) / 2 / SW)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const shown = all ? n : Math.min(n, 4);
  return (
    <div className="sd-preview" ref={ref}>
      <div className="sd-hidden"><ScriptPages script={script} plan={plan} client={client} logo={imgs.logo} onReady={setN} /></div>
      <div className="sd-grid">
        {Array.from({ length: shown }, (_, i) => (
          <div key={i} className="sd-frame" style={{ width: SW * k, height: SH * k }}>
            <ScriptPages script={script} plan={plan} client={client} logo={imgs.logo} k={k} only={i} />
          </div>
        ))}
      </div>
      {n > 4 && <button className="btn sm pd-more" onClick={() => setAll((v) => !v)}>{all ? 'Ver menos' : `Ver las ${n} páginas`}</button>}
    </div>
  );
}

/** El guion a pantalla completa (móvil y ordenador): una página cada vez, se pasa deslizando o con las flechas. */
export function ScriptViewer({ script, plan, client, onClose, onDownload }: { script: ShootScript; plan: ContentPlan; client: Client; onClose: () => void; onDownload?: () => void }) {
  const imgs = usePlanImgs(client);
  const [n, setN] = useState(0);
  const [cur, setCur] = useState(0);
  const [vp, setVp] = useState({ w: window.innerWidth, h: window.innerHeight });
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const r = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', r);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('resize', r);
      document.body.style.overflow = prev;
    };
  }, []);
  const k = Math.min((vp.w - 24) / SW, (vp.h - 86) / SH);
  const to = (i: number) => {
    const el = strip.current;
    if (!el) return;
    const j = Math.max(0, Math.min(n - 1, i));
    el.scrollTo({ left: j * el.clientWidth, behavior: 'smooth' });
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' || e.key === 'PageDown') to(cur + 1);
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') to(cur - 1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  return createPortal(
    <div className="sv" role="dialog" aria-modal="true" aria-label="Guion de rodaje">
      <div className="sd-hidden"><ScriptPages script={script} plan={plan} client={client} logo={imgs.logo} onReady={setN} /></div>
      <div className="sv-bar">
        <button className="icon-btn" onClick={onClose} aria-label="Cerrar"><X /></button>
        <b>{n ? `${cur + 1} / ${n}` : '…'}</b>
        {onDownload ? <button className="icon-btn" onClick={onDownload} aria-label="Descargar el PDF"><Download /></button> : <span />}
      </div>
      <div className="sv-strip" ref={strip} onScroll={(e) => { const el = e.currentTarget; setCur(Math.round(el.scrollLeft / Math.max(1, el.clientWidth))); }}>
        {Array.from({ length: n }, (_, i) => (
          <div className="sv-slide" key={i}>
            <div className="sd-frame" style={{ width: SW * k, height: SH * k }}>
              {Math.abs(i - cur) <= 2 && <ScriptPages script={script} plan={plan} client={client} logo={imgs.logo} k={k} only={i} />}
            </div>
          </div>
        ))}
      </div>
      {n > 1 && (
        <>
          <button className="sv-arrow l" disabled={cur === 0} onClick={() => to(cur - 1)} aria-label="Página anterior"><ChevronLeft /></button>
          <button className="sv-arrow r" disabled={cur >= n - 1} onClick={() => to(cur + 1)} aria-label="Página siguiente"><ChevronRight /></button>
        </>
      )}
    </div>,
    document.body,
  );
}

async function toDataUrl(url?: string): Promise<string | undefined> {
  if (!url) return undefined;
  try {
    const blob = await (await fetch(url)).blob();
    return await new Promise((res) => {
      const r = new FileReader();
      r.onload = () => res(r.result as string);
      r.onerror = () => res(undefined);
      r.readAsDataURL(blob);
    });
  } catch {
    return undefined;
  }
}

/** Genera el PDF vertical del guion y lo descarga (o lo comparte en el móvil). */
export async function exportScriptPdf(script: ShootScript, plan: ContentPlan, client: Client): Promise<void> {
  const [{ toJpeg }, { jsPDF }] = await Promise.all([import('html-to-image'), import('jspdf')]);
  const logo = await toDataUrl(await resolveMedia(planImgRefs(client).logo));
  const host = document.createElement('div');
  host.className = 'pd-export';
  document.body.appendChild(host);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(host);
  const ready = new Promise<void>((res) => root.render(<ScriptPages script={script} plan={plan} client={client} logo={logo} onReady={() => setTimeout(res, 250)} />));
  await ready;
  try {
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'px', format: [SW, SH], hotfixes: ['px_scaling'] });
    const pages = Array.from(host.querySelectorAll<HTMLElement>('.sd-page'));
    for (let i = 0; i < pages.length; i++) {
      const img = await toJpeg(pages[i], { width: SW, height: SH, pixelRatio: 3, quality: 0.9, cacheBust: true });
      if (i) pdf.addPage([SW, SH], 'portrait');
      pdf.addImage(img, 'JPEG', 0, 0, SW, SH);
    }
    await saveOrShare(pdf.output('blob'), `GUION DE RODAJE ${client.name.toUpperCase()} ${monthUpper(plan.month)}.pdf`);
  } finally {
    root.unmount();
    host.remove();
  }
}
