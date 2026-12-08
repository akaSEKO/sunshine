// Guion de rodaje: documento vertical (para leer en el móvil el día de grabación), con el estilo del plan de la marca.
// Las piezas se reparten en páginas de 390×844 sin partir ningún bloque.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Client, ContentPlan, PieceRef, ShootScript, ShootShot } from '../domain/types';
import { itemColor, monthUpper, packColor, planMain } from '../domain/plans';
import { resolveMedia } from '../lib/media';
import { usePlanImgs, saveOrShare } from './PlanDoc';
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

function units(script: ShootScript, plan: ContentPlan, client: Client, logo: string | undefined): Unit[] {
  const main = plan.look?.main ?? planMain(client);
  const name = client.name.toUpperCase();
  const tag = (r: PieceRef) => <Tag key={r} r={r} plan={plan} client={client} />;
  const stag = (r: PieceRef) => <Tag key={r} r={r} plan={plan} client={client} small />;
  const blocks = script.days.reduce((s, d) => s + d.blocks.length, 0);
  const out: Unit[] = [];
  out.push({
    full: true,
    node: (
      <div className="sd-cover" style={{ background: main }}>
        {logo && <img className="sd-logo" src={logo} alt="" />}
        <div className="sd-ct">GUION DE<br />RODAJE</div>
        <div className="sd-cm">{monthUpper(plan.month)} {plan.month.slice(0, 4)} · [{name}]</div>
        <div className="sd-stats">
          <div><b>{script.days.length}</b>{script.days.length === 1 ? 'jornada' : 'jornadas'}</div>
          <div><b>{plan.items.length}</b>posts</div>
          {plan.stories?.length ? <div><b>{plan.stories.length}</b>packs</div> : <div><b>{blocks}</b>bloques</div>}
        </div>
        <p className="sd-cnote">Ordenado para grabar lo más seguido posible. Las ideas de planos son orientativas: lo vais adaptando sobre la marcha.</p>
      </div>
    ),
  });
  out.push({ newPage: true, keep: true, cls: 'h2u', node: <h2 className="sd-h2" style={{ ['--m' as string]: main }}>EL RODAJE DE <b>UN VISTAZO</b></h2> });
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
  if (script.ready.length) {
    out.push({ keep: true, cls: 'h2s', node: <h2 className="sd-h2 small" style={{ ['--m' as string]: main }}>QUÉ TENER <b>LISTO</b></h2> });
    script.ready.forEach((g, i) =>
      out.push({ node: <div key={i} className="sd-rd" style={{ ['--m' as string]: main }}><b>{g.group}</b><ul>{g.items.map((x, k) => <li key={k}><i />{x}</li>)}</ul></div> }),
    );
  }
  if (script.noFilm.length) {
    out.push({ keep: true, cls: 'h2s', node: <h2 className="sd-h2 small" style={{ ['--m' as string]: main }}>ESTO NO SE <b>GRABA</b></h2> });
    script.noFilm.forEach((x, i) => out.push({ node: <div key={i} className="sd-nofilm">{tag(x.ref)}<span>{x.why}</span></div> }));
  }
  let bn = 0;
  script.days.forEach((d, i) => {
    out.push({
      newPage: true,
      bleed: true,
      node: (
        <div className="sd-dayh" style={{ background: main }}>
          <span className="sd-dn">{script.days.length > 1 ? `DÍA ${i + 1}` : 'EL DÍA DE GRABACIÓN'}</span>
          <h2 className="sd-h2">{d.title.toUpperCase()}</h2>
          <small>{[d.when, d.time].filter(Boolean).join(' · ')}</small>
          {d.intro && <p>{d.intro}</p>}
        </div>
      ),
    });
    d.blocks.forEach((b) => {
      const k = bn++;
      const shots = b.shots.map(shotOf);
      const sum = blockRefs(b.refs, shots);
      out.push({
        node: (
          <section className="sd-block" style={{ ['--m' as string]: main }}>
            <div className="sd-bh"><span className="sd-bn">{k + 1}</span><div><h3>{b.title}</h3><small>{[b.time, b.dur].filter(Boolean).join(' · ')}</small></div></div>
            {b.why && <p className="sd-why">{b.why}</p>}
            {sum.length > 0 && <div className="sd-tags">{sum.map(tag)}</div>}
            <ul className="sd-shots">
              {shots.map((x, q) => (
                <li key={q}><i /><span>{x.text}{x.refs?.length ? <span className="sd-stags">{x.refs.map(stag)}</span> : null}</span></li>
              ))}
            </ul>
            {b.need && <p className="sd-need"><b>Hace falta:</b> {b.need}</p>}
            {b.tip && <p className="sd-tip">★ {b.tip}</p>}
          </section>
        ),
      });
    });
  });
  // Pieza a pieza: cada publicación y cada historia, con dónde se graba (o por qué no)
  const w = whereIs(script);
  const where = (r: PieceRef) => {
    const bl = w.of(r);
    if (bl.length) return <span className="sd-where">{bl.length === 1 ? 'Bloque' : 'Bloques'} {bl.join(', ')}</span>;
    const y = w.why(r);
    return y ? <span className="sd-where no">No se graba · {y}</span> : <span className="sd-where miss">Sin colocar</span>;
  };
  const pieces = allPieces(plan);
  out.push({ newPage: true, keep: true, cls: 'h2u', node: <h2 className="sd-h2" style={{ ['--m' as string]: main }}>PIEZA A <b>PIEZA</b></h2> });
  out.push({ keep: true, node: <p className="sd-lead">Antes de irnos, marcad cada pieza. Al lado, en qué bloque se graba.</p> });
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
  return out;
}

/** Reparte las piezas en páginas (midiendo cada una) y las dibuja. `onReady` avisa cuando están listas. */
export function ScriptPages({ script, plan, client, logo, k = 1, only, onReady }: { script: ShootScript; plan: ContentPlan; client: Client; logo?: string; k?: number; only?: number; onReady?: (pages: number) => void }) {
  const us = units(script, plan, client, logo);
  const measure = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<number[][] | null>(null);
  const key = JSON.stringify(script) + planSig(plan) + (logo ? 'L' : '');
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
    return (
      <div key={n} className={`sd-page${full ? ' full' : ''}${bleed ? ' bleed' : ''}`} style={{ width: SW, height: SH, transform: k !== 1 ? `scale(${k})` : undefined }}>
        {idx.map((i) => <div key={i} className={`sd-u${us[i].cls ? ` ${us[i].cls}` : ''}`}>{us[i].node}</div>)}
      </div>
    );
  };
  return (
    <>
      <div ref={measure} className="sd-measure" aria-hidden>
        {us.map((u, i) => <div key={i} className={`sd-u${u.full ? ' full' : ''}${u.cls ? ` ${u.cls}` : ''}`}>{u.node}</div>)}
      </div>
      {pages && (only !== undefined ? pages[only] && page(pages[only], only) : pages.map((p, n) => page(p, n)))}
    </>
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
