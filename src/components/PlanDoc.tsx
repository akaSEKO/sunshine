// Documento del plan de contenido (4 páginas 16:9 de 1440×810), igual que la plantilla de Canva.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Client, ContentPlan } from '../domain/types';
import { itemColor, monthUpper, planImgRefs, planMain, readable } from '../domain/plans';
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
      /* 3 · Parrilla de contenido */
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
      /* 4 · Necesidades de rodaje */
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
  return (
    <div className="pd-preview" ref={ref}>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="pd-frame" style={{ height: H * k }}>
          <PlanPages plan={plan} client={client} imgs={imgs} k={k} only={i} />
        </div>
      ))}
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

/** Genera el PDF (4 páginas) y lo descarga. */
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
