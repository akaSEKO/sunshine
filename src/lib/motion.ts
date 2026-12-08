// Animaciones con física de muelle (rebote) para toda la app.

const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const HAS_LINEAR = typeof CSS !== 'undefined' && CSS.supports?.('animation-timing-function', 'linear(0, 1)');

export interface Spring { easing: string; duration: number }

/** Curva de muelle amortiguado como easing CSS `linear()`. */
export function spring(stiff = 260, damp = 18, mass = 1): Spring {
  const w0 = Math.sqrt(stiff / mass);
  const z = damp / (2 * Math.sqrt(stiff * mass));
  const wd = w0 * Math.sqrt(Math.max(1e-6, 1 - z * z));
  const f = (t: number) => 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + ((z * w0) / wd) * Math.sin(wd * t));
  let dur = 0;
  for (let t = 0; t < 4; t += 0.005) if (Math.abs(f(t) - 1) > 0.003) dur = t;
  dur += 0.02;
  const pts = Array.from({ length: 61 }, (_, i) => +f((dur * i) / 60).toFixed(4));
  pts[60] = 1;
  return { easing: HAS_LINEAR ? `linear(${pts.join(',')})` : 'cubic-bezier(.34,1.56,.64,1)', duration: Math.round(dur * 1000) };
}

export const BOUNCY = spring(300, 15); // pestañas: rebota y se engancha
export const POP = spring(380, 20); // botones que aparecen
export const SOFT = spring(200, 22); // páginas

/** element.animate que respeta «reducir movimiento». */
export function anim(el: Element | null | undefined, frames: Keyframe[], opts: KeyframeAnimationOptions | Spring | number): Animation | null {
  if (!el || !(el as HTMLElement).animate) return null;
  const o: KeyframeAnimationOptions = typeof opts === 'number' ? { duration: opts } : { ...opts };
  if (reduced()) o.duration = Math.min(Number(o.duration) || 0, 120);
  return (el as HTMLElement).animate(frames, o);
}

export const buzz = (ms: number | number[] = 8) => {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* */
  }
};

/** Chispitas de color que salen de un elemento. */
export function sparks(el: Element | null, color: string, n = 12) {
  if (!el || reduced()) return;
  const r = el.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  for (let k = 0; k < n; k++) {
    const s = document.createElement('i');
    s.className = 'spark';
    s.style.background = k % 3 ? color : '#fff';
    s.style.left = `${cx - 3.5}px`;
    s.style.top = `${cy - 3.5}px`;
    document.body.append(s);
    const a = (k / n) * Math.PI * 2 + Math.random() * 0.4;
    const d = 24 + Math.random() * 22;
    s.animate(
      [{ translate: '0 0', scale: 1, opacity: 1 }, { translate: `${Math.cos(a) * d}px ${Math.sin(a) * d}px`, scale: 0.2, opacity: 0 }],
      { duration: 520 + Math.random() * 200, easing: 'cubic-bezier(.1,.7,.3,1)' },
    ).finished.then(() => s.remove(), () => s.remove());
  }
}
