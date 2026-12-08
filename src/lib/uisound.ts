// Sonidos suaves de interfaz (cambio de pestaña, abrir menús, elegir). Se pueden apagar en Ajustes → Apariencia.

const KEY = 'sunshine.uisound';
export const uiSoundOn = () => localStorage.getItem(KEY) !== 'off';
export const setUiSound = (on: boolean) => localStorage.setItem(KEY, on ? 'on' : 'off');

let ac: AudioContext | null = null;
function ctx(): AudioContext | null {
  try {
    const nav = navigator as any;
    if (nav.audioSession) nav.audioSession.type = 'ambient';
    if (!ac) ac = new (window.AudioContext || (window as any).webkitAudioContext)();
    if (ac.state === 'suspended') void ac.resume();
    return ac;
  } catch {
    return null;
  }
}

function blip(c: AudioContext, f0: number, f1: number, dur: number, vol: number, type: OscillatorType = 'sine', at = 0) {
  const t = c.currentTime + at;
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.03);
}

function air(c: AudioContext, dur: number, vol: number, from: number, to: number) {
  const t = c.currentTime;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 1.2;
  bp.frequency.setValueAtTime(from, t);
  bp.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + dur * 0.3);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(bp).connect(g).connect(c.destination);
  src.start(t);
}

export type UiSound = 'tab' | 'open' | 'close' | 'pick' | 'tap' | 'enter';

export function ui(s: UiSound) {
  if (!uiSoundOn()) return;
  const c = ctx();
  if (!c) return;
  try {
    if (s === 'tab') blip(c, 520, 780, 0.09, 0.05);
    else if (s === 'tap') blip(c, 900, 700, 0.04, 0.035, 'triangle');
    else if (s === 'open') { air(c, 0.18, 0.05, 600, 2400); blip(c, 440, 660, 0.12, 0.03, 'sine', 0.03); }
    else if (s === 'close') air(c, 0.14, 0.035, 2000, 500);
    else if (s === 'pick') { blip(c, 660, 990, 0.08, 0.05); blip(c, 990, 1320, 0.1, 0.035, 'sine', 0.05); }
    else if (s === 'enter') { air(c, 0.35, 0.045, 300, 3000); blip(c, 392, 784, 0.3, 0.03, 'sine', 0.05); }
  } catch {
    /* sin sonido */
  }
}
