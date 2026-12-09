// Sorpresa de cumpleaños: la primera vez que se abre la app ese día sale una tarta.
import { useMemo, useState } from 'react';
import { useStore } from '../store/store';
import { birthdayOn } from '../domain/birthdays';
import { phrasesOf } from '../domain/poems';
import { PIZARNIK } from './PoetryLibrary';
import { BananoSvg } from './Banano';
import { ui } from '../lib/uisound';

const seenKey = (date: string) => `sunshine.cumple.${date}`;

function Cake({ out }: { out: boolean }) {
  const candles = [-36, -12, 12, 36];
  return (
    <svg className="bd-cake" viewBox="-110 -120 220 200" aria-hidden="true">
      <ellipse cx="0" cy="66" rx="100" ry="12" fill="rgba(0,0,0,.12)" />
      <ellipse cx="0" cy="58" rx="92" ry="14" fill="#f3e7d3" />
      {/* piso de abajo */}
      <path d="M -78 8 L -78 54 Q 0 72 78 54 L 78 8 Z" fill="#f6b7c8" />
      <ellipse cx="0" cy="8" rx="78" ry="16" fill="#fbd3de" />
      <path d="M -78 14 Q -66 30 -54 16 Q -42 32 -30 17 Q -18 33 -6 18 Q 6 33 18 17 Q 30 32 42 16 Q 54 30 66 15 Q 72 22 78 14" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
      {/* piso de arriba */}
      <path d="M -54 -34 L -54 6 Q 0 20 54 6 L 54 -34 Z" fill="#ffe08a" />
      <ellipse cx="0" cy="-34" rx="54" ry="12" fill="#fff0b8" />
      <path d="M -54 -29 Q -44 -16 -34 -28 Q -24 -15 -14 -27 Q -4 -14 6 -27 Q 16 -14 26 -28 Q 36 -16 46 -29 Q 50 -24 54 -29" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
      {[-60, -30, 0, 30, 60].map((x, i) => <circle key={i} cx={x} cy={38 + (i % 2) * 4} r="4" fill={['#e0478a', '#2f86e6', '#2fbf8a', '#ff9f43', '#7b5cf0'][i]} />)}
      {candles.map((x, i) => (
        <g key={x}>
          <rect x={x - 4} y="-70" width="8" height="34" rx="3" fill={['#8cc8ff', '#ff9cc6', '#8fe3bd', '#b9a3ff'][i]} />
          <path d={`M ${x - 4} -62 l 8 -6 M ${x - 4} -52 l 8 -6 M ${x - 4} -42 l 8 -6`} stroke="#fff" strokeWidth="2" opacity=".7" />
          <path d={`M ${x} -70 l 0 -6`} stroke="#5a4332" strokeWidth="2" />
          {out ? (
            <path className="bd-smoke" d={`M ${x} -78 q -6 -8 0 -16 q 6 -8 0 -16`} fill="none" stroke="#bbb" strokeWidth="2" strokeLinecap="round" />
          ) : (
            <g className="bd-flame" style={{ animationDelay: `${i * 0.13}s`, transformOrigin: `${x}px -78px` }}>
              <path d={`M ${x} -96 C ${x + 7} -86 ${x + 6} -78 ${x} -76 C ${x - 6} -78 ${x - 7} -86 ${x} -96 Z`} fill="#ffb23e" />
              <path d={`M ${x} -88 C ${x + 3} -83 ${x + 3} -79 ${x} -78 C ${x - 3} -79 ${x - 3} -83 ${x} -88 Z`} fill="#fff3b0" />
            </g>
          )}
        </g>
      ))}
    </svg>
  );
}

function Confetti() {
  const bits = useMemo(
    () => Array.from({ length: 70 }, (_, i) => ({
      left: Math.random() * 100,
      delay: Math.random() * 0.6,
      dur: 2.2 + Math.random() * 1.6,
      color: ['#ffd84d', '#ff8fc0', '#7cc0ff', '#5fe0a8', '#b49cff', '#ffa47a'][i % 6],
      rot: Math.random() * 360,
    })),
    [],
  );
  return (
    <div className="bd-confetti" aria-hidden="true">
      {bits.map((b, i) => (
        <i key={i} style={{ left: `${b.left}%`, background: b.color, animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s`, transform: `rotate(${b.rot}deg)` }} />
      ))}
    </div>
  );
}

export function BirthdaySurprise({ ready }: { ready: boolean }) {
  const { state, today } = useStore();
  const b = birthdayOn(today);
  const [open, setOpen] = useState(() => {
    try {
      return !!b && !localStorage.getItem(seenKey(today));
    } catch {
      return !!b;
    }
  });
  const [out, setOut] = useState(false);
  const phrase = useMemo(() => {
    if (b?.key !== 'alejandra') return null;
    const list = phrasesOf(state.library.filter((p) => p.author === PIZARNIK));
    return list.length ? list[Math.floor(Math.random() * list.length)] : null;
  }, [b?.key, state.library]);
  if (!b || !open || !ready) return null;
  const me = state.currentUser;
  const mine = b.who === me;
  const title = b.who && !mine ? `Hoy es el cumple de ${b.name}` : `¡Feliz cumpleaños, ${b.name}!`;
  const sub =
    b.key === 'alejandra'
      ? 'Alejandra Pizarnik · Avellaneda, 29 de abril de 1936'
      : mine
        ? 'Hoy el sol sale solo para ti. Que todo te salga bonito ☀️'
        : `No te olvides de felicitar a ${b.name} 💛`;
  const close = () => {
    try {
      localStorage.setItem(seenKey(today), '1');
    } catch {
      /* nada */
    }
    setOpen(false);
  };
  const blow = () => {
    ui('pick');
    setOut(true);
    setTimeout(close, 2600);
  };
  return (
    <div className={`bd${b.key === 'alejandra' ? ' poet' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
      {out && <Confetti />}
      <div className="bd-card">
        <Cake out={out} />
        <h2>{title}</h2>
        <p className="bd-sub">{sub}</p>
        {phrase && (
          <blockquote className="bd-quote">
            {phrase.text.split('\n').map((l, i) => <span key={i}>{l}</span>)}
            <cite>{phrase.poem.charAt(0) + phrase.poem.slice(1).toLowerCase()}</cite>
          </blockquote>
        )}
        <div className="bd-banano"><BananoSvg size={64} /></div>
        <div className="bd-actions">
          {!out ? <button className="btn primary" onClick={blow}>Soplar las velas 🎂</button> : <span className="bd-yay">¡Que se cumpla! ✨</span>}
          {!out && <button className="btn ghost" onClick={close}>Luego</button>}
        </div>
      </div>
    </div>
  );
}
