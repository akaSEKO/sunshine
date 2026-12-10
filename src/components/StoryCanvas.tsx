// Historia en directo: se ve siempre, se toca un texto para cambiarlo y se arrastra arriba o abajo.
// En modo plantilla, además, se arrastran las líneas de arriba y de abajo (el hueco del perfil y de la respuesta).
import { useEffect, useRef, useState, type PointerEvent as RPE } from 'react';
import type { StoryDesign, StoryTemplate } from '../domain/types';
import { drawStory, loadStoryFonts, STORY_H, STORY_W, type Drawable, type StoryLayout } from '../lib/storyRender';

export type Side = 'top' | 'bottom';
export type Role = 'intro' | 'title' | 'info';
type Img = CanvasImageSource & Drawable;

export function StoryCanvas({
  img, t, design, logo, sel, onSelect, onMove, onGuide, className,
}: {
  img?: Img | null;
  t: StoryTemplate;
  design: StoryDesign;
  logo?: Img | null;
  sel?: { side: Side; role: Role } | null;
  onSelect?: (side: Side, role: Role) => void;
  onMove?: (side: Side, dy: number) => void;
  onGuide?: (which: Side, y: number) => void;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const [w, setW] = useState(300);
  const [lay, setLay] = useState<StoryLayout | null>(null);
  const [fonts, setFonts] = useState('');
  const fkey = JSON.stringify([t.intro, t.title, t.info]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(120, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    let alive = true;
    loadStoryFonts(t).then(() => alive && setFonts(fkey));
    return () => { alive = false; };
  }, [fkey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Dibujo en el siguiente fotograma (si se arrastra rápido, solo el último)
  useEffect(() => {
    if (!img || !cv.current) return;
    const id = requestAnimationFrame(() => {
      if (!cv.current) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      setLay(drawStory(cv.current, img, t, design, logo, Math.min(1, (w * dpr) / STORY_W)));
    });
    return () => cancelAnimationFrame(id);
  }, [img, t, design, logo, w, fonts]);

  const k = w / STORY_W;
  const drag = useRef<{ side: Side; y: number; dy0: number; moved: boolean; role?: Role } | null>(null);
  const down = (side: Side) => (e: RPE<HTMLDivElement>) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const role = (e.target as HTMLElement).dataset.role as Role | undefined;
    drag.current = { side, y: e.clientY, dy0: design[side]?.dy ?? 0, moved: false, role };
  };
  const move = (e: RPE<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.abs(dy) < 6) return;
    d.moved = true;
    onMove?.(d.side, Math.round(d.dy0 + dy / k));
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (d && !d.moved) onSelect?.(d.side, d.role ?? 'title');
  };

  const g = useRef<{ which: Side; y: number; v0: number } | null>(null);
  const gDown = (which: Side) => (e: RPE<HTMLDivElement>) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    g.current = { which, y: e.clientY, v0: which === 'top' ? t.top : t.bottom };
  };
  const gMove = (e: RPE<HTMLDivElement>) => {
    const d = g.current;
    if (!d) return;
    onGuide?.(d.which, Math.round(d.v0 + (e.clientY - d.y) / k));
  };

  const blocks = (['top', 'bottom'] as const).map((side) => {
    const b = lay?.[side];
    if (!b) {
      if (!onSelect) return null;
      // Sin texto en ese lado: un hueco para añadirlo
      const lg = lay?.logo;
      const y = side === 'top' ? (lg && lg.y1 < STORY_H / 2 ? lg.y1 + 30 : t.top + 40) : (lg && lg.y0 > STORY_H / 2 ? lg.y0 - 150 : t.bottom - 160);
      return (
        <button key={side} type="button" className="sc-add" style={{ top: y * k, height: 120 * k }} onClick={() => onSelect(side, 'title')}>
          + Texto {side === 'top' ? 'arriba' : 'abajo'}
        </button>
      );
    }
    const on = sel?.side === side;
    return (
      <div
        key={side}
        className={`sc-block${on ? ' on' : ''}${onMove ? ' movable' : ''}`}
        style={{ top: b.y0 * k - 6, height: (b.y1 - b.y0) * k + 12 }}
        onPointerDown={onSelect || onMove ? down(side) : undefined}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => { drag.current = null; }}
      >
        {b.lines.map((l, i) => (
          <span
            key={i}
            data-role={l.role}
            className={`sc-line${on && sel?.role === l.role ? ' on' : ''}`}
            style={{ top: (l.y0 - b.y0) * k + 6, height: (l.y1 - l.y0) * k, left: Math.max(0, l.x0 * k - 8), width: (l.x1 - l.x0) * k + 16 }}
          />
        ))}
      </div>
    );
  });

  return (
    <div ref={box} className={`sc${className ? ` ${className}` : ''}`} style={{ height: (w * STORY_H) / STORY_W }}>
      <canvas ref={cv} className="sc-cv" />
      {!img && <span className="sc-wait" />}
      {lay && blocks}
      {onGuide && (['top', 'bottom'] as const).map((which) => (
        <div key={which} className="sc-guide" style={{ top: (which === 'top' ? t.top : t.bottom) * k - 14 }} onPointerDown={gDown(which)} onPointerMove={gMove} onPointerUp={() => { g.current = null; }}>
          <i />
          <small className={which}>{which === 'top' ? '↑ hueco del perfil' : '↓ hueco de «Enviar mensaje»'}</small>
        </div>
      ))}
    </div>
  );
}

/** Abre una foto (archivo o enlace) una vez, a buen tamaño para el editor. */
export function useStoryImage(src?: File | Blob | string, maxSide = 1400): Img | null {
  const [img, setImg] = useState<Img | null>(null);
  useEffect(() => {
    let alive = true;
    let cur: Img | null = null;
    setImg(null);
    if (!src) return;
    import('../lib/storyRender').then(({ openImage }) => openImage(src, maxSide)).then((x) => {
      cur = x as Img;
      if (alive) setImg(cur);
    }).catch(() => undefined);
    return () => {
      alive = false;
      if (cur && 'close' in cur) (cur as ImageBitmap).close();
    };
  }, [src, maxSide]);
  return img;
}
