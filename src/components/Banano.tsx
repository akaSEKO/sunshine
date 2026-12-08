import { useEffect, useRef, useState } from 'react';

/** Banano peque: la mascota del ayudante. */
export function BananoSvg({ blink = false, size = 56 }: { blink?: boolean; size?: number }) {
  return (
    <svg className="banano-svg" width={size} height={size} viewBox="-30 -84 96 174" aria-hidden="true">
      <g stroke="#3a2a12" strokeWidth="3.4" strokeLinejoin="round" strokeLinecap="round">
        <path d="M -4 30 L -20 22" fill="none" />
        <circle cx="-22" cy="21" r="6" fill="#FFE27A" />
        <path className="banano-wave" d="M 42 28 L 56 20" fill="none" />
        <circle className="banano-wave" cx="58" cy="19" r="6" fill="#FFE27A" />
        <path d="M -8 -52 C 32 -46 56 -8 50 32 C 44 68 14 86 -16 86 C -2 64 2 38 0 12 C -2 -16 -18 -38 -8 -52 Z" fill="#FFE27A" />
        <path d="M 30 -26 C 42 -4 44 22 38 44" fill="none" stroke="#F2C23A" strokeWidth="6" />
        <path d="M -10 -52 L -8 -64 L 0 -62 L -2 -50" fill="#7a5a2a" />
        <path d="M -4 -62 C 6 -80 26 -80 30 -72 C 20 -64 6 -62 -4 -62 Z" fill="#8fcf7a" />
        <path d="M -16 86 L -20 80 C -16 78 -12 80 -10 84 Z" fill="#6b4a1e" />
        <g className="banano-eyes" style={{ transform: blink ? 'scaleY(0.08)' : undefined }}>
          <circle cx="13" cy="6" r="10" fill="#fff" />
          <circle cx="35" cy="4" r="10" fill="#fff" />
          <circle cx="14" cy="8" r="6" fill="#3a2a12" stroke="none" />
          <circle cx="36" cy="6" r="6" fill="#3a2a12" stroke="none" />
          <circle cx="16.5" cy="5" r="2.2" fill="#fff" stroke="none" />
          <circle cx="38.5" cy="3" r="2.2" fill="#fff" stroke="none" />
          <circle cx="12" cy="11" r="1" fill="#fff" stroke="none" />
          <circle cx="34" cy="9" r="1" fill="#fff" stroke="none" />
        </g>
        <ellipse cx="5" cy="22" rx="5" ry="3" fill="#F59AA0" stroke="none" />
        <ellipse cx="44" cy="20" rx="5" ry="3" fill="#F59AA0" stroke="none" />
        <path d="M 20 22 Q 24 27 28 22" fill="none" />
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
    const onHello = (e: Event) => {
      clearTimeout(first);
      first = setTimeout(() => show(greeting(undefined, (e as CustomEvent).detail?.avoid)), 650);
    };
    const onSay = (e: Event) => show(String((e as CustomEvent).detail));
    window.addEventListener('sunshine:hello', onHello);
    window.addEventListener('sunshine:say', onSay);
    let next: ReturnType<typeof setTimeout>;
    const schedule = () => {
      next = setTimeout(() => {
        if (document.visibilityState === 'visible') show(cheer(pendingRef.current));
        schedule();
      }, (25 + Math.random() * 10) * 60000);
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
