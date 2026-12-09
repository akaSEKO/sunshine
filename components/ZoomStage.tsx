// Escenario con zoom para los editores (documento del plan y guion): pantalla completa en el móvil,
// pellizcar con dos dedos para acercar o alejar (como en Canva) y botones − / + / Ajustar.
// Las páginas se dibujan a la escala `k` que da el escenario; mientras se pellizca solo se estira la imagen
// y al soltar se vuelve a dibujar a esa escala (así la edición no se rompe y se ve nítido).
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Maximize2, Minimize2, Minus, Plus } from 'lucide-react';

const ZMIN = 1;
const ZMAX = 5;
const clamp = (z: number) => Math.min(ZMAX, Math.max(ZMIN, z));

export function ZoomStage({ baseW, maxFit = 1, tools, children }: { baseW: number; maxFit?: number; tools: ReactNode; children: (k: number) => ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [fitK, setFitK] = useState(0.5);
  const [z, setZ] = useState(1);
  const [full, setFull] = useState(false);
  /** Tras cambiar el zoom: dónde dejar el scroll para que el punto pellizcado no se mueva */
  const anchor = useRef<{ x: number; y: number; fx: number; fy: number; r: number } | null>(null);
  const zRef = useRef(z);
  zRef.current = z;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setFitK(Math.min(maxFit, (el.clientWidth - 2) / baseW)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [baseW, maxFit, full]);

  // Pantalla completa: sin la barra de la app debajo y sin que se mueva la página de fondo
  useEffect(() => {
    if (!full) return;
    document.documentElement.classList.add('zs-lock');
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !(document.activeElement as HTMLElement)?.isContentEditable && setFull(false);
    window.addEventListener('keydown', esc);
    return () => {
      document.documentElement.classList.remove('zs-lock');
      window.removeEventListener('keydown', esc);
    };
  }, [full]);

  /** Cambia el zoom manteniendo quieto el punto (fx, fy) de la pantalla. */
  const zoomTo = (next: number, fx?: number, fy?: number) => {
    const el = box.current;
    const nz = clamp(next);
    if (!el || nz === zRef.current) return;
    const cx = fx ?? el.clientWidth / 2;
    const cy = fy ?? el.clientHeight / 2;
    anchor.current = { x: el.scrollLeft + cx, y: el.scrollTop + cy, fx: cx, fy: cy, r: nz / zRef.current };
    setZ(nz);
  };
  useLayoutEffect(() => {
    const el = box.current;
    const a = anchor.current;
    if (!el || !a) return;
    anchor.current = null;
    el.scrollLeft = a.x * a.r - a.fx;
    el.scrollTop = a.y * a.r - a.fy;
  }, [z]);

  // Pellizcar con dos dedos (y el gesto de Safari en el iPhone, para que no haga zoom a toda la app)
  useEffect(() => {
    const el = box.current;
    const pane = inner.current;
    if (!el || !pane) return;
    let start: { d: number; fx: number; fy: number; ox: number; oy: number } | null = null;
    let s = 1;
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const mid = (t: TouchList) => {
      const r = el.getBoundingClientRect();
      return { fx: (t[0].clientX + t[1].clientX) / 2 - r.left, fy: (t[0].clientY + t[1].clientY) / 2 - r.top };
    };
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      e.preventDefault();
      (document.activeElement as HTMLElement)?.blur?.();
      const m = mid(e.touches);
      start = { d: dist(e.touches), ...m, ox: el.scrollLeft + m.fx, oy: el.scrollTop + m.fy };
      s = 1;
      pane.style.transformOrigin = `${start.ox}px ${start.oy}px`;
      pane.style.willChange = 'transform';
    };
    const onMove = (e: TouchEvent) => {
      if (!start || e.touches.length !== 2) return;
      e.preventDefault();
      const z0 = zRef.current;
      s = clamp(z0 * (dist(e.touches) / start.d)) / z0;
      pane.style.transform = `scale(${s})`;
    };
    const onEnd = (e: TouchEvent) => {
      if (!start || e.touches.length >= 2) return;
      const st = start;
      start = null;
      pane.style.transform = '';
      pane.style.willChange = '';
      if (Math.abs(s - 1) > 0.02) zoomTo(zRef.current * s, st.fx, st.fy);
    };
    const stopGesture = (e: Event) => e.preventDefault();
    el.addEventListener('touchstart', onStart, { passive: false });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    el.addEventListener('gesturestart', stopGesture as EventListener);
    el.addEventListener('gesturechange', stopGesture as EventListener);
    // Ordenador: ctrl + rueda (o pellizcar en el trackpad) acerca y aleja
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomTo(zRef.current * Math.exp(-e.deltaY / 200), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
      el.removeEventListener('gesturestart', stopGesture as EventListener);
      el.removeEventListener('gesturechange', stopGesture as EventListener);
      el.removeEventListener('wheel', onWheel);
    };
  }, [full]); // eslint-disable-line react-hooks/exhaustive-deps

  const k = fitK * z;
  return (
    <div className={`zs${full ? ' zs-full' : ''}`}>
      <div className="pd-etools zs-tools">
        {tools}
        <span className="zs-zoom">
          <button type="button" className="icon-btn ghost sm" aria-label="Alejar" disabled={z <= ZMIN} onClick={() => zoomTo(z / 1.25)}><Minus /></button>
          <button type="button" className="zs-pct" onClick={() => zoomTo(1)} title="Ajustar al ancho">{z === 1 ? 'Ajustar' : `${Math.round(z * 100)}%`}</button>
          <button type="button" className="icon-btn ghost sm" aria-label="Acercar" disabled={z >= ZMAX} onClick={() => zoomTo(z * 1.25)}><Plus /></button>
        </span>
        <button type="button" className={`btn sm${full ? ' primary' : ''}`} onClick={() => setFull((v) => !v)}>
          {full ? <Minimize2 /> : <Maximize2 />}{full ? 'Salir' : 'Pantalla completa'}
        </button>
      </div>
      <div className="zs-box" ref={box}>
        <div className="zs-inner" ref={inner} style={{ width: z > 1 ? 'max-content' : undefined }}>
          {children(k)}
        </div>
      </div>
    </div>
  );
}
