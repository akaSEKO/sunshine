import { useEffect, useId, useRef, useState } from 'react';

/** Tema especial activo (bordado, poeta…): Banano se viste a juego. Fuera de Foco. */
export function useSkin(): string | undefined {
  const [skin, setSkin] = useState(() => document.documentElement.dataset.skin);
  useEffect(() => {
    const o = new MutationObserver(() => setSkin(document.documentElement.dataset.skin));
    o.observe(document.documentElement, { attributes: true, attributeFilter: ['data-skin'] });
    return () => o.disconnect();
  }, []);
  return skin;
}

interface Look {
  body: string; arm: string; stripe: string; line: string; dash?: string; w: number; eye: string; pupil: string; cheek: string;
}
const LOOKS: Record<string, Look> = {
  base: { body: '#FFE27A', arm: '#FFE27A', stripe: '#F2C23A', line: '#3a2a12', w: 3.4, eye: '#fff', pupil: '#3a2a12', cheek: '#F59AA0' },
  cozy: { body: 'url(#BID-st)', arm: 'url(#BID-st)', stripe: '#d99a1e', line: '#5a3a1a', dash: '4.5 2.4', w: 3, eye: 'url(#BID-wst)', pupil: '#2b2320', cheek: '#e58a7a' },
  'poet-brown': { body: 'url(#BID-ht)', arm: 'url(#BID-ht)', stripe: '#c9a052', line: '#3b2418', w: 2.6, eye: '#f6eedc', pupil: '#3b2418', cheek: '#c98a86' },
  'siete-nodos': { body: 'url(#BID-oil)', arm: 'url(#BID-oil)', stripe: '#e0b453', line: '#1c2f5c', w: 3, eye: '#fbf6e6', pupil: '#1c2f5c', cheek: '#e99a9a' },
  'poet-blue': { body: 'url(#BID-ht)', arm: 'url(#BID-ht)', stripe: '#7f9fcf', line: '#1f3a66', w: 2.6, eye: '#f7f5ee', pupil: '#1f3a66', cheek: '#b9a3c9' },
};

/** Banano peque: la mascota del ayudante. */
export function BananoSvg({ blink = false, size = 56 }: { blink?: boolean; size?: number }) {
  const skin = useSkin();
  const uidRaw = useId().replace(/[^a-zA-Z0-9]/g, '');
  const kind = skin?.startsWith('cozy') ? 'cozy' : skin === 'poet-brown' || skin === 'poet-blue' || skin === 'siete-nodos' ? skin : 'base';
  const L = LOOKS[kind];
  const id = (x: string) => x.replace('BID', uidRaw);
  const ink = kind === 'poet-blue' ? '#1f3a66' : '#3b2418';
  return (
    <svg className="banano-svg" width={size} height={size} viewBox="-30 -84 96 174" aria-hidden="true">
      {kind === 'cozy' && (
        <defs>
          {/* Punto de cruz: cada cuadradito con su «x» */}
          <pattern id={`${uidRaw}-st`} width="4.2" height="4.2" patternUnits="userSpaceOnUse">
            <rect width="4.2" height="4.2" fill="#f7d466" />
            <path d="M0.6 0.6 L3.6 3.6" stroke="#d9a42a" strokeWidth="1.1" />
            <path d="M3.6 0.6 L0.6 3.6" stroke="#f0bf3c" strokeWidth="1.1" />
          </pattern>
          <pattern id={`${uidRaw}-wst`} width="4.2" height="4.2" patternUnits="userSpaceOnUse">
            <rect width="4.2" height="4.2" fill="#fdf8ee" />
            <path d="M0.6 0.6 L3.6 3.6 M3.6 0.6 L0.6 3.6" stroke="#e8decb" strokeWidth="1" />
          </pattern>
          <pattern id={`${uidRaw}-hat`} width="4.2" height="4.2" patternUnits="userSpaceOnUse">
            <rect width="4.2" height="4.2" fill={skin === 'cozy-brown' ? '#e2762c' : '#a58fd0'} />
            <path d="M0.6 0.6 L3.6 3.6 M3.6 0.6 L0.6 3.6" stroke={skin === 'cozy-brown' ? '#c45f1d' : '#8770b6'} strokeWidth="1.1" />
          </pattern>
        </defs>
      )}
      {kind === 'siete-nodos' && (
        <defs>
          {/* Óleo: amarillo con luz dorada y sombra azul */}
          <radialGradient id={`${uidRaw}-oil`} cx="30%" cy="25%" r="85%">
            <stop offset="0" stopColor="#fff3b8" />
            <stop offset=".45" stopColor="#f6d36a" />
            <stop offset=".8" stopColor="#d9a43a" />
            <stop offset="1" stopColor="#6f8fd6" />
          </radialGradient>
        </defs>
      )}
      {(kind === 'poet-brown' || kind === 'poet-blue') && (
        <defs>
          {/* Grabado: rayado a plumilla sobre papel */}
          <pattern id={`${uidRaw}-ht`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
            <rect width="5" height="5" fill={kind === 'poet-blue' ? '#eef2f8' : '#f3e2a6'} />
            <path d="M0 1 H5" stroke={ink} strokeOpacity={kind === 'poet-blue' ? 0.38 : 0.3} strokeWidth="0.9" />
          </pattern>
        </defs>
      )}
      {kind === 'siete-nodos' && (
        <path
          d={Array.from({ length: 14 }, (_, i) => {
            const a = (i * Math.PI) / 7 - Math.PI / 2;
            const r = i % 2 ? 7 : 17;
            return `${i ? 'L' : 'M'} ${(48 + r * Math.cos(a)).toFixed(1)} ${(-46 + r * Math.sin(a)).toFixed(1)}`;
          }).join(' ') + ' Z'}
          fill="#a9bde6" opacity=".9"
        />
      )}
      <g stroke={L.line} strokeWidth={L.w} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={L.dash}>
        <path d="M -4 30 L -20 22" fill="none" />
        <circle cx="-22" cy="21" r="6" fill={id(L.arm)} />
        <path className="banano-wave" d="M 42 28 L 56 20" fill="none" />
        <circle className="banano-wave" cx="58" cy="19" r="6" fill={id(L.arm)} />
        <path d="M -8 -52 C 32 -46 56 -8 50 32 C 44 68 14 86 -16 86 C -2 64 2 38 0 12 C -2 -16 -18 -38 -8 -52 Z" fill={id(L.body)} />
        <path d="M 30 -26 C 42 -4 44 22 38 44" fill="none" stroke={L.stripe} strokeWidth="6" strokeDasharray={kind === 'cozy' ? '5 3' : undefined} />
        {(kind === 'base' || kind === 'siete-nodos') && (
          <>
            <path d="M -10 -52 L -8 -64 L 0 -62 L -2 -50" fill="#7a5a2a" />
            <path d="M -4 -62 C 6 -80 26 -80 30 -72 C 20 -64 6 -62 -4 -62 Z" fill="#8fcf7a" />
          </>
        )}
        {kind === 'cozy' && (
          // Sombrero de bruja bordado
          <g transform="rotate(-12 0 -56)" strokeDasharray="4 2.2">
            <path d="M -26 -52 C -10 -46 14 -46 30 -54 C 18 -60 -14 -60 -26 -52 Z" fill={`url(#${uidRaw}-hat)`} />
            <path d="M -14 -56 C -10 -66 -4 -74 6 -82 C 8 -76 14 -70 22 -68 C 16 -66 18 -60 18 -56 C 6 -59 -4 -59 -14 -56 Z" fill={`url(#${uidRaw}-hat)`} />
            <path d="M -13 -57 C -2 -60 8 -60 18 -57" fill="none" stroke="#e0a93a" strokeWidth="4" strokeDasharray="3 2" />
            <circle cx="22" cy="-68" r="2.6" fill="#f2c96a" strokeDasharray="none" />
          </g>
        )}
        {(kind === 'poet-brown' || kind === 'poet-blue') && (
          <>
            <path d="M -10 -52 L -8 -64 L 0 -62 L -2 -50" fill={kind === 'poet-blue' ? '#c9d6ea' : '#8a6a3a'} />
            {/* Lazo de terciopelo */}
            <g strokeWidth="1.8">
              <path d="M -4 -58 C -18 -70 -28 -62 -22 -52 C -16 -46 -8 -52 -4 -58 Z" fill={kind === 'poet-blue' ? '#7f9fcf' : '#6b1f2e'} />
              <path d="M -4 -58 C 8 -72 20 -66 16 -56 C 12 -48 2 -52 -4 -58 Z" fill={kind === 'poet-blue' ? '#7f9fcf' : '#6b1f2e'} />
              <path d="M -6 -57 C -12 -48 -14 -40 -12 -34 M -2 -57 C 2 -48 6 -42 10 -38" fill="none" />
              <circle cx="-4" cy="-58" r="3.4" fill={kind === 'poet-blue' ? '#5f7fb3' : '#4d1420'} />
            </g>
          </>
        )}
        <path d="M -16 86 L -20 80 C -16 78 -12 80 -10 84 Z" fill={kind === 'base' ? '#6b4a1e' : L.line} />
        <g className="banano-eyes" style={{ transform: blink ? 'scaleY(0.08)' : undefined }}>
          <circle cx="13" cy="6" r="10" fill={id(L.eye)} />
          <circle cx="35" cy="4" r="10" fill={id(L.eye)} />
          <circle cx="14" cy="8" r="6" fill={L.pupil} stroke="none" />
          <circle cx="36" cy="6" r="6" fill={L.pupil} stroke="none" />
          <circle cx="16.5" cy="5" r="2.2" fill="#fff" stroke="none" />
          <circle cx="38.5" cy="3" r="2.2" fill="#fff" stroke="none" />
          <circle cx="12" cy="11" r="1" fill="#fff" stroke="none" />
          <circle cx="34" cy="9" r="1" fill="#fff" stroke="none" />
        </g>
        <ellipse cx="5" cy="22" rx="5" ry="3" fill={L.cheek} stroke="none" />
        <ellipse cx="44" cy="20" rx="5" ry="3" fill={L.cheek} stroke="none" />
        <path d="M 20 22 Q 24 27 28 22" fill="none" strokeDasharray="none" />
      </g>
    </svg>
  );
}

/** Parpadeo aleatorio cada 1,5–3 s. */
export function useBlink() {
  const [blink, setBlink] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const loop = () => {
      t = setTimeout(() => {
        setBlink(true);
        setTimeout(() => setBlink(false), 130);
        // a veces un doble parpadeo
        if (Math.random() < 0.18) setTimeout(() => { setBlink(true); setTimeout(() => setBlink(false), 110); }, 260);
        loop();
      }, 1500 + Math.random() * 1500);
    };
    loop();
    return () => clearTimeout(t);
  }, []);
  return blink;
}

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
export const SALUDOS = ['buenos días', 'buenas', 'hola', 'ey', 'qué pasó', 'hellooo', 'bonjour'];
export const APODOS = ['shanshan', 'shandy', 'banana', 'banano', 'babanero', 'osito', 'polola', 'shashandyy', 'sansaiiiiin'];
const PREGUNTAS = ['¿Qué tal?', '¿Cómo estás?', '¿Qué tal va el día?', '¿Cómo va todo?', '¿Cómo vamos?'];

export function greeting(hour = new Date().getHours(), avoid?: string): string {
  const opts = SALUDOS.filter((s) => !(s === 'buenos días' && hour >= 14));
  let s = pick(opts);
  let a = pick(APODOS);
  for (let i = 0; i < 8 && avoid && (avoid.startsWith(`${s}|`) || avoid.endsWith(`|${a}`)); i++) {
    s = pick(opts);
    a = pick(APODOS);
  }
  const head = s === 'qué pasó' ? `¿Qué pasó, ${a}?` : `¡${s[0].toUpperCase()}${s.slice(1)}, ${a}!`;
  return `${head} ${pick(PREGUNTAS)}`;
}

const ANIMOS = [
  '¿Cómo lo llevas?',
  '¡Ya queda menos!',
  '¡Vas genial!',
  '¿Un vasito de agua? 💧',
  'Respira, que lo estás bordando.',
  '¡Ánimo, que tú puedes!',
  '¿Pausa de cinco minutos?',
  'Me encanta cómo va quedando todo.',
  'Paso a paso, como los plátanos al madurar.',
  '¡Qué bien trabajas, eh!',
];

export function cheer(pending?: number): string {
  if (pending && pending > 0 && Math.random() < 0.35) return pending === 1 ? '¡Solo te queda una cosa hoy!' : `Te quedan ${pending} cosas hoy, ¡vamos!`;
  return pick(ANIMOS);
}

const POS_KEY = 'sunshine.banano.pos';

/** Banano flotante: se puede arrastrar; al tocarlo abre el ayudante. */
export function BananoFab({ onOpen, pending }: { onOpen: () => void; pending: number }) {
  const blink = useBlink();
  const ref = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(() => {
    try {
      return JSON.parse(localStorage.getItem(POS_KEY) ?? 'null');
    } catch {
      return null;
    }
  });
  const drag = useRef<{ sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null);
  const [say, setSay] = useState<string | null>(null);
  const pendingRef = useRef(pending);
  pendingRef.current = pending;

  // Saludo al entrar y frases cada ~30 min
  useEffect(() => {
    const show = (text: string) => {
      setSay(text);
      setTimeout(() => setSay((cur) => (cur === text ? null : cur)), 7000);
    };
    // El saludo llega al entrar desde los botones de acceso (evento «sunshine:hello»)
    let first: ReturnType<typeof setTimeout> | undefined;
    // Solo una vez al día (tapaba botones en el móvil)
    const onHello = (e: Event) => {
      const day = new Date().toISOString().slice(0, 10);
      try { if (localStorage.getItem('sunshine.hola') === day) return; localStorage.setItem('sunshine.hola', day); } catch { /* */ }
      clearTimeout(first);
      first = setTimeout(() => show(greeting(undefined, (e as CustomEvent).detail?.avoid)), 650);
    };
    const onSay = (e: Event) => show(String((e as CustomEvent).detail));
    window.addEventListener('sunshine:hello', onHello);
    window.addEventListener('sunshine:say', onSay);
    let next: ReturnType<typeof setTimeout>;
    const schedule = () => {
      // Frases de ánimo: como mucho cada ~2 horas
      next = setTimeout(() => {
        if (document.visibilityState === 'visible') show(cheer(pendingRef.current));
        schedule();
      }, (110 + Math.random() * 20) * 60000);
    };
    schedule();
    return () => {
      clearTimeout(first);
      clearTimeout(next);
      window.removeEventListener('sunshine:hello', onHello);
      window.removeEventListener('sunshine:say', onSay);
    };
  }, []);

  const clamp = (x: number, y: number) => {
    const s = ref.current?.offsetWidth ?? 60;
    return { x: Math.max(6, Math.min(window.innerWidth - s - 6, x)), y: Math.max(6, Math.min(window.innerHeight - s - 6, y)) };
  };
  useEffect(() => {
    const onResize = () => setPos((p) => (p ? clamp(p.x, p.y) : p));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const down = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    drag.current = { sx: e.clientX, sy: e.clientY, ox: r.left, oy: r.top, moved: false };
    ref.current!.setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    if (!d.moved && Math.hypot(dx, dy) < 7) return;
    d.moved = true;
    setPos(clamp(d.ox + dx, d.oy + dy));
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.moved) {
      setPos((p) => {
        if (p) localStorage.setItem(POS_KEY, JSON.stringify(p));
        return p;
      });
    } else {
      setSay(null);
      onOpen();
    }
  };

  const left = pos ? pos.x < window.innerWidth / 2 : false;
  const top = pos ? pos.y < 140 : false;
  return (
    <>
      <button
        ref={ref}
        className={`banano-fab${drag.current?.moved ? ' dragging' : ''}`}
        style={pos ? { left: pos.x, top: pos.y, right: 'auto', bottom: 'auto' } : undefined}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        aria-label="Abrir a Banano, el ayudante"
      >
        <span className="banano-bob"><BananoSvg blink={blink} size={64} /></span>
        {say && (
          <span className={`banano-say${left ? ' l' : ''}${top ? ' b' : ''}`} role="status">
            {say}
          </span>
        )}
      </button>
    </>
  );
}
