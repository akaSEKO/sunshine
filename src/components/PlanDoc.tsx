// Documento del plan de contenido (páginas 16:9 de 1440×810), con la plantilla de Canva de cada marca.
// Orden: portada · feed de redes · una página por publicación · parrilla · feed de historias · una página por pack · parrilla de historias · rodaje.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Client, ContentPlan } from '../domain/types';
import { itemColor, monthUpper, packColor, packSummary, planImgRefs, planMain, readable } from '../domain/plans';
import type { PlanItem, StoryPack } from '../domain/types';
import { resolveMedia, useMedia } from '../lib/media';

export interface Imgs { logo?: string; parrilla?: string; rodaje1?: string; rodaje2?: string }

const W = 1440;
const H = 810;

/** Título: partes en negrita (b) o normales (r), en orden. */
function Title({ parts, size, color, style }: { parts: [string, 'b' | 'r'][]; size: number; color: string; style?: CSSProperties }) {
  return (
    <div className="pd-title" style={{ fontSize: size, color, ...style }}>
      {parts.map(([t, w], i) => (
        <span key={i} className={w === 'b' ? 'pd-bold' : undefined}>{i ? ' ' : ''}{t}</span>
      ))}
    </div>
  );
}

function Page({ children, bg, k }: { children: ReactNode; bg: string; k?: number }) {
  return (
    <div className="pd-page" style={{ width: W, height: H, background: bg, transform: k && k !== 1 ? `scale(${k})` : undefined }}>
      {children}
    </div>
  );
}

const steps = (how?: string) => (how ?? '').split(/\n+/).map((x) => x.replace(/^\s*(\d+[.)]|[-•])\s*/, '').trim()).filter(Boolean);
const two = (n: number) => String(n).padStart(2, '0');

/** Tamaño de letra que hace caber un texto en una caja (aprox.). */
function fit(text: string, width: number, height: number, max: number, min: number, lh = 1.45): number {
  for (let fs = max; fs > min; fs -= 0.5) {
    const perLine = width / (fs * 0.55);
    const lines = text.split('\n').reduce((s, l) => s + Math.max(1, Math.ceil(l.length / perLine)), 0);
    if (lines * fs * lh <= height) return fs;
  }
  return min;
}

/** Página de una publicación del feed: qué es y cómo lo haremos. */
function PostPage({ it, n, total, color, name, k }: { it: PlanItem; n: number; total: number; color: string; name: string; k?: number }) {
  const st = steps(it.how);
  const txt = readable(color);
  const ideaFs = fit(it.description, 780, 170, 28, 16);
  const stepFs = fit(st.join('\n'), 720, 330, 24, 14, 1.5);
  return (
    <Page bg="#fff" k={k}>
      <div className="pd-side" style={{ background: color }}>
        <div className="pd-side-k">PUBLICACIÓN</div>
        <Title parts={[[two(n), 'b']]} size={250} color="#fff" style={{ position: 'absolute', left: 0, right: 0, top: 150, textAlign: 'center' }} />
        <div className="pd-side-f">{it.format.toUpperCase()}</div>
        {it.pillar && <div className="pd-side-p">{it.pillar}</div>}
      </div>
      <div className="pd-body">
        <div className="pd-kick" style={{ color: txt }}>FEED DE REDES · {n} DE {total} · [{name}]</div>
        <Title parts={[[it.concept.toUpperCase() || 'SIN TÍTULO', 'b']]} size={it.concept.length > 26 ? 64 : 80} color="#111" style={{ position: 'relative', marginTop: 18, maxWidth: 820 }} />
        <div className="pd-h" style={{ color: txt, marginTop: 40 }}>LA IDEA</div>
        <p className="pd-p" style={{ fontSize: ideaFs }}>{it.description}</p>
        {st.length > 0 && (
          <>
            <div className="pd-h" style={{ color: txt, marginTop: 40 }}>CÓMO LO HAREMOS</div>
            <ol className="pd-steps" style={{ fontSize: stepFs, ['--c' as string]: color }}>
              {st.map((x, i) => <li key={i}><span>{i + 1}</span>{x}</li>)}
            </ol>
          </>
        )}
      </div>
    </Page>
  );
}

/** Página de un pack de historias: las historias que lleva y cómo lo haremos. */
function PackPage({ p, n, total, color, name, k }: { p: StoryPack; n: number; total: number; color: string; name: string; k?: number }) {
  const st = steps(p.how);
  const txt = readable(color);
  const pieces = p.pieces.slice(0, 5);
  const cw = pieces.length > 4 ? 148 : pieces.length > 3 ? 178 : 205;
  return (
    <Page bg="#fff" k={k}>
      <div className="pd-side" style={{ background: color }}>
        <div className="pd-side-k">PACK DE HISTORIAS</div>
        <Title parts={[[two(n), 'b']]} size={250} color="#fff" style={{ position: 'absolute', left: 0, right: 0, top: 150, textAlign: 'center' }} />
        <div className="pd-side-f">{(p.day ?? '').toUpperCase()}</div>
        <div className="pd-side-p">{packSummary(p.pieces)}</div>
      </div>
      <div className="pd-body">
        <div className="pd-kick" style={{ color: txt }}>FEED DE HISTORIAS · PACK {n} DE {total} · [{name}]</div>
        <Title parts={[[p.concept.toUpperCase() || 'SIN TÍTULO', 'b']]} size={p.concept.length > 26 ? 60 : 74} color="#111" style={{ position: 'relative', marginTop: 16, maxWidth: 820 }} />
        <p className="pd-p" style={{ fontSize: fit(p.description, 800, 70, 24, 15) }}>{p.description}</p>
        <div className="pd-stories">
          {pieces.map((x, i) => (
            <div key={i} className="pd-story" style={{ width: cw, ['--c' as string]: color }}>
              <b>{i + 1} · {x.kind.toUpperCase()}</b>
              <span style={{ fontSize: fit(x.desc, cw - 30, 190, 20, 12, 1.35) }}>{x.desc}</span>
            </div>
          ))}
        </div>
        {st.length > 0 && (
          <>
            <div className="pd-h" style={{ color: txt, marginTop: 26 }}>CÓMO LO HAREMOS</div>
            <ol className="pd-steps" style={{ fontSize: fit(st.join('\n'), 760, 130, 20, 12, 1.45), ['--c' as string]: color }}>
              {st.map((x, i) => <li key={i}><span>{i + 1}</span>{x}</li>)}
            </ol>
          </>
        )}
      </div>
    </Page>
  );
}

export function PlanPages({ plan, client, imgs, k, only }: { plan: ContentPlan; client: Client; imgs: Imgs; k?: number; only?: number }) {
  const main = planMain(client);
  const n = plan.items.length;
  const rows = Math.ceil(n / 3);
  const cell = Math.min(205, Math.floor((650 - (rows - 1) * 8) / rows));
  const order = Array.from({ length: rows * 3 }, (_, i) => n - i); // arriba a la izquierda el último
  // Tamaño de la lista: el mayor que quepa en el hueco (590×560)
  let listSize = 19;
  for (; listSize > 12; listSize -= 0.5) {
    const perLine = 590 / (listSize * 0.56);
    const lines = plan.items.reduce((s, it) => s + Math.ceil((it.description.length + it.format.length + 4) / perLine), 0);
    if (lines * listSize * 1.42 <= 560) break;
  }
  const rowH = Math.floor(680 / (n + 1));
  const name = client.name.toUpperCase();
  const stories = plan.stories ?? [];
  const sn = stories.length;
  const srows = Math.ceil(sn / 4);
  const scell = Math.min(150, Math.floor((650 - (srows - 1) * 8) / Math.max(1, srows)));
  let sListSize = 18;
  for (; sListSize > 11; sListSize -= 0.5) {
    const perLine = 600 / (sListSize * 0.56);
    const lines = stories.reduce((t, p) => t + Math.ceil(((p.day?.length ?? 0) + p.concept.length + 24) / perLine), 0);
    if (lines * sListSize * 1.42 <= 570) break;
  }

  const pages = [
      /* 1 · Portada */
      <Page bg={main} k={k}>
        {imgs.logo && <img className="pd-logo" src={imgs.logo} alt="" />}
        <Title parts={[["PLAN DE CONTENIDO", "b"], [monthUpper(plan.month), "r"]]} size={86} color="#fff" style={{ position: 'absolute', left: 0, right: 0, top: 330, textAlign: 'center' }} />
        <div className="pd-tag" style={{ top: 612 }}>[{name}]</div>
      </Page>,
      /* 2 · Feed de redes */
      <Page bg="#fff" k={k}>
        <div className="pd-grid" style={{ left: 105, top: (H - (rows * cell + (rows - 1) * 8)) / 2, gridTemplateColumns: `repeat(3, ${cell}px)`, gridAutoRows: `${cell}px` }}>
          {order.map((num, i) =>
            num >= 1 ? (
              <div key={i} className="pd-sq" style={{ background: itemColor(client, plan.items[num - 1], num, n) }}>{num}</div>
            ) : (
              <div key={i} className="pd-sq empty" />
            ),
          )}
        </div>
        <Title parts={[['FEED DE', 'r'], ['REDES', 'b']]} size={92} color="#111" style={{ position: 'absolute', left: 765, top: 70 }} />
        <ol className="pd-list" style={{ left: 768, top: 205, width: 590, fontSize: listSize }}>
          {plan.items.map((it, i) => (
            <li key={i} style={{ color: readable(itemColor(client, it, i + 1, n)) }}>
              {i + 1}.{it.format} {it.description}
            </li>
          ))}
        </ol>
      </Page>,
      /* Una página por publicación */
      ...plan.items.map((it, i) => (
        <PostPage key={`p${i}`} it={it} n={i + 1} total={n} color={itemColor(client, it, i + 1, n)} name={name} k={k} />
      )),
      /* Parrilla de contenido */
      <Page bg="#000" k={k}>
        <div className="pd-half pd-photo" style={{ left: 0, background: imgs.parrilla ? `url(${imgs.parrilla}) center/cover` : main }}>
          <div className="pd-shade" />
          <Title parts={[["PARRILLA DE", "r"]]} size={74} color="#fff" style={{ position: 'absolute', left: 0, right: 0, top: 290, textAlign: 'center' }} />
          <Title parts={[["CONTENIDO", "b"]]} size={150} color="#fff" style={{ position: 'absolute', left: 0, right: 0, top: 360, textAlign: 'center' }} />
          <div className="pd-pill">{n} posts del mes</div>
        </div>
        <div className="pd-table" style={{ left: 775, top: 25, width: 585, height: 760, gridTemplateRows: `${rowH}px repeat(${n}, 1fr)` }}>
          <div className="th">Formato</div><div className="th">Concepto</div><div className="th">Pilar contenido</div>
          {plan.items.map((it, i) => (
            <div className="tr" key={i}>
              <div>{it.format}</div><div>{it.concept}</div><div>{it.pillar}</div>
            </div>
          ))}
        </div>
      </Page>,
      /* Feed de historias, sus packs y su parrilla */
      ...(sn
        ? [
            <Page bg="#fff" k={k}>
              <div className="pd-grid" style={{ left: 80, top: (H - (srows * scell + (srows - 1) * 8)) / 2, gridTemplateColumns: `repeat(4, ${scell}px)`, gridAutoRows: `${scell}px` }}>
                {stories.map((p, i) => (
                  <div key={i} className="pd-sq pd-sq-s" style={{ background: packColor(client, p, i + 1) }}>
                    {i + 1}
                    <small>{p.pieces.length} {p.pieces.length === 1 ? 'historia' : 'historias'}</small>
                  </div>
                ))}
              </div>
              <Title parts={[['FEED DE', 'r'], ['HISTORIAS', 'b']]} size={86} color="#111" style={{ position: 'absolute', left: 770, top: 70 }} />
              <ol className="pd-list" style={{ left: 773, top: 200, width: 600, fontSize: sListSize }}>
                {stories.map((p, i) => (
                  <li key={i} style={{ color: readable(packColor(client, p, i + 1)) }}>
                    {i + 1}.{p.day ? `${p.day} · ` : ''}{p.concept}: {packSummary(p.pieces)}
                  </li>
                ))}
              </ol>
            </Page>,
            ...stories.map((p, i) => <PackPage key={`s${i}`} p={p} n={i + 1} total={sn} color={packColor(client, p, i + 1)} name={name} k={k} />),
            <Page bg="#000" k={k}>
              <div className="pd-half pd-photo" style={{ left: 0, background: imgs.parrilla ? `url(${imgs.parrilla}) center/cover` : main }}>
                <div className="pd-shade" />
                <Title parts={[['PARRILLA DE', 'r']]} size={74} color="#fff" style={{ position: 'absolute', left: 0, right: 0, top: 290, textAlign: 'center' }} />
                <Title parts={[['HISTORIAS', 'b']]} size={150} color="#fff" style={{ position: 'absolute', left: 0, right: 0, top: 360, textAlign: 'center' }} />
                <div className="pd-pill">{sn} packs del mes</div>
              </div>
              <div className="pd-table" style={{ left: 775, top: 25, width: 585, height: 760, gridTemplateRows: `${Math.floor(680 / (sn + 1))}px repeat(${sn}, 1fr)` }}>
                <div className="th">Día</div><div className="th">Pack</div><div className="th">Historias</div>
                {stories.map((p, i) => (
                  <div className="tr" key={i}>
                    <div>{p.day ?? i + 1}</div><div>{p.concept}</div><div>{packSummary(p.pieces)}</div>
                  </div>
                ))}
              </div>
            </Page>,
          ]
        : []),
      /* Necesidades de rodaje */
      <Page bg="#fff" k={k}>
        <Title parts={[["NECESIDADES", "r"]]} size={104} color="#111" style={{ position: 'absolute', left: 82, top: 72 }} />
        <Title parts={[["DE RODAJE", "b"]]} size={104} color="#111" style={{ position: 'absolute', left: 82, top: 180 }} />
        <div className="pd-intro">{(plan.shootingIntro ?? '').split(/\n+/).filter(Boolean).map((p, i) => <p key={i}>{p}</p>)}</div>
        <div className="pd-pics">
          {imgs.rodaje1 && <div style={{ backgroundImage: `url(${imgs.rodaje1})` }} />}
          {imgs.rodaje2 && <div style={{ backgroundImage: `url(${imgs.rodaje2})` }} />}
        </div>
        <div className="pd-half" style={{ left: 756, width: 684, background: main }}>
          <Title parts={[["LISTA:", "r"]]} size={104} color="#fff" style={{ position: 'absolute', left: 92, top: 72 }} />
          <ul className="pd-shoot" style={{ fontSize: Math.max(15, Math.min(20, 22 - (plan.shootingList?.length ?? 0) * 0.4)) }}>
            {(plan.shootingList ?? []).map((x, i) => <li key={i}>-{x}</li>)}
          </ul>
        </div>
      </Page>,
  ];
  if (only !== undefined) return pages[only];
  return <>{pages.map((p, i) => <div key={i} style={{ display: 'contents' }}>{p}</div>)}</>;
}

export const planPageCount = (p: ContentPlan) => 4 + p.items.length + ((p.stories?.length ?? 0) ? (p.stories!.length + 2) : 0);

/** Página del PDF que corresponde a una publicación (o a un pack de historias). */
export const planPageIndex = (p: ContentPlan, idx: number, story?: boolean) => (story ? 4 + p.items.length + idx : 2 + idx);

/** Una sola hoja del plan, a lo ancho disponible (para verla desde la tarea). */
export function PlanSheetPage({ plan, client, page }: { plan: ContentPlan; client: Client; page: number }) {
  const imgs = usePlanImgs(client);
  const ref = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(0.3);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setK(el.clientWidth / W));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="pd-preview" ref={ref}>
      <div className="pd-frame" style={{ height: H * k }}>
        <PlanPages plan={plan} client={client} imgs={imgs} k={k} only={page} />
      </div>
    </div>
  );
}

/** Resuelve las imágenes de la plantilla de la marca (para vista previa). */
export function usePlanImgs(client?: Client): Imgs {
  const r = client ? planImgRefs(client) : {};
  return { logo: useMedia(r.logo), parrilla: useMedia(r.parrilla), rodaje1: useMedia(r.rodaje1), rodaje2: useMedia(r.rodaje2) };
}

/** Vista previa: escala las páginas al ancho disponible. */
export function PlanPreview({ plan, client }: { plan: ContentPlan; client: Client }) {
  const imgs = usePlanImgs(client);
  const ref = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(0.3);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setK(el.clientWidth / W));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const total = planPageCount(plan);
  const [all, setAll] = useState(false);
  const shown = all || total <= 5 ? total : 3;
  return (
    <div className="pd-preview" ref={ref}>
      {Array.from({ length: shown }, (_, i) => i).map((i) => (
        <div key={i} className="pd-frame" style={{ height: H * k }}>
          <PlanPages plan={plan} client={client} imgs={imgs} k={k} only={i} />
        </div>
      ))}
      {total > 5 && (
        <button className="btn sm pd-more" onClick={() => setAll((v) => !v)}>{all ? 'Ver menos' : `Ver las ${total} páginas`}</button>
      )}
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

/** Genera el PDF y lo descarga. */
export async function exportPlanPdf(plan: ContentPlan, client: Client): Promise<void> {
  const [{ toJpeg }, { jsPDF }] = await Promise.all([import('html-to-image'), import('jspdf')]);
  const [logo, parrilla, rodaje1, rodaje2] = await Promise.all(
    (['logo', 'parrilla', 'rodaje1', 'rodaje2'] as const).map(async (k) => toDataUrl(await resolveMedia(planImgRefs(client)[k]))),
  );
  const host = document.createElement('div');
  host.className = 'pd-export';
  document.body.appendChild(host);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(host);
  root.render(<PlanPages plan={plan} client={client} imgs={{ logo, parrilla, rodaje1, rodaje2 }} />);
  await new Promise((r) => setTimeout(r, 300));
  await document.fonts.ready;
  try {
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'px', format: [W, H], hotfixes: ['px_scaling'] });
    const pages = Array.from(host.querySelectorAll<HTMLElement>('.pd-page'));
    for (let i = 0; i < pages.length; i++) {
      const img = await toJpeg(pages[i], { width: W, height: H, pixelRatio: 1.6, quality: 0.92, cacheBust: true });
      if (i) pdf.addPage([W, H], 'landscape');
      pdf.addImage(img, 'JPEG', 0, 0, W, H);
    }
    const file = `PLAN DE CONTENIDO ${client.name.toUpperCase()} ${monthUpper(plan.month)}.pdf`;
    const blob = pdf.output('blob');
    const f = new File([blob], file, { type: 'application/pdf' });
    // En el móvil, compartir (WhatsApp, Archivos…); en el ordenador, descargar
    const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
    let shared = false;
    if (nav.canShare?.({ files: [f] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
      shared = await navigator.share({ files: [f], title: file }).then(
        () => true,
        (e) => (e as Error)?.name === 'AbortError',
      );
    }
    if (!shared) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = file;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }
  } finally {
    root.unmount();
    host.remove();
  }
}
