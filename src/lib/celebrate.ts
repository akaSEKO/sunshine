// Pequeñas celebraciones al completar algo: sonido satisfactorio, confeti y aviso de felicidades.
// Preferencias por dispositivo (Ajustes → Notificaciones).

import { toast } from '../components/ui';

export type Kind = 'terminado' | 'programado' | 'subido' | 'hecha';
const KEY = 'sunshine.celebra';

export interface CelebrateCfg { sound: boolean; notify: boolean; confetti: boolean }
export function loadCelebrate(): CelebrateCfg {
  try {
    return { sound: true, notify: true, confetti: true, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return { sound: true, notify: true, confetti: true };
  }
}
export function saveCelebrate(c: CelebrateCfg) {
  localStorage.setItem(KEY, JSON.stringify(c));
}

let ac: AudioContext | null = null;
function audio() {
  try {
    const nav = navigator as any;
    if (nav.audioSession) nav.audioSession.type = 'ambient';
  } catch {
    /* */
  }
  if (!ac) ac = new (window.AudioContext || (window as any).webkitAudioContext)();
  if (ac.state === 'suspended') void ac.resume();
  return ac;
}

function note(ctx: AudioContext, f: number, at: number, dur: number, vol: number, type: OscillatorType = 'sine') {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, at);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(vol, at + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(ctx.destination);
  o.start(at);
  o.stop(at + dur + 0.05);
  // brillo: un armónico suave
  const o2 = ctx.createOscillator();
  o2.frequency.setValueAtTime(f * 2, at);
  const g2 = ctx.createGain();
  g2.gain.setValueAtTime(0, at);
  g2.gain.linearRampToValueAtTime(vol * 0.25, at + 0.006);
  g2.gain.exponentialRampToValueAtTime(0.0001, at + dur * 0.6);
  o2.connect(g2).connect(ctx.destination);
  o2.start(at);
  o2.stop(at + dur);
}

/** Sonidos: Terminado = «pop» suave · Programado = doble campanita · Subido = arpegio brillante. */
export function playSfx(kind: Kind) {
  try {
    const ctx = audio();
    const t = ctx.currentTime + 0.01;
    if (kind === 'terminado' || kind === 'hecha') {
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(420, t);
      o.frequency.exponentialRampToValueAtTime(880, t + 0.07);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.22, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.2);
      note(ctx, 1046.5, t + 0.07, 0.35, 0.1);
    } else if (kind === 'programado') {
      note(ctx, 783.99, t, 0.5, 0.14);
      note(ctx, 1174.66, t + 0.11, 0.7, 0.13);
    } else {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => note(ctx, f, t + i * 0.065, 0.55 + i * 0.08, 0.12, i === 4 ? 'triangle' : 'sine'));
    }
    navigator.vibrate?.(kind === 'subido' ? [12, 40, 18] : 10);
  } catch {
    /* sin audio */
  }
}

const COLORS = ['#f7a46b', '#ffd27a', '#9fd8c4', '#c9b8ef', '#f4b6c9', '#9ccbf2'];
function confetti(x: number, y: number, n = 18) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const layer = document.createElement('div');
  layer.className = 'confetti';
  for (let i = 0; i < n; i++) {
    const s = document.createElement('i');
    const a = Math.random() * Math.PI * 2;
    const d = 40 + Math.random() * 70;
    s.style.left = `${x}px`;
    s.style.top = `${y}px`;
    s.style.background = COLORS[i % COLORS.length];
    s.style.setProperty('--dx', `${Math.cos(a) * d}px`);
    s.style.setProperty('--dy', `${Math.sin(a) * d - 30}px`);
    s.style.setProperty('--r', `${Math.random() * 540 - 270}deg`);
    layer.appendChild(s);
  }
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 1100);
}

const VERB: Record<Kind, string> = { terminado: 'Has terminado', programado: 'Has programado', subido: 'Has subido', hecha: 'Has completado' };
const EMOJI: Record<Kind, string> = { terminado: '✅', programado: '🗓️', subido: '🚀', hecha: '✨' };


/** Llamar cuando algo se completa. `label` = lo que se ha completado («Story · BIG»). */
export function celebrate(kind: Kind, label: string) {
  const cfg = loadCelebrate();
  if (cfg.sound) playSfx(kind);
  if (cfg.confetti) {
    const el = document.activeElement as HTMLElement | null;
    const r = el && el !== document.body ? el.getBoundingClientRect() : null;
    confetti(r ? r.left + r.width / 2 : window.innerWidth / 2, r ? r.top + r.height / 2 : window.innerHeight * 0.7, kind === 'subido' ? 26 : 16);
  }
  const msg = `${EMOJI[kind]} ¡Felicidades! ${VERB[kind]} ${label}`;
  toast(msg);
  if (cfg.notify && 'Notification' in window && Notification.permission === 'granted' && 'serviceWorker' in navigator) {
    navigator.serviceWorker.ready
      .then((reg) => reg.showNotification('¡Felicidades! ☀️', { body: `${VERB[kind]} ${label}`, tag: 'sunshine-felicidades', icon: '/icon-192.png', silent: true } as NotificationOptions))
      .catch(() => undefined);
  }
}
