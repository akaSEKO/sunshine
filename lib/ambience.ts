// Ambientes del modo foco: animación en canvas y sonido generado al momento (sin archivos).
// Cada ambiente tiene dos variantes:
//   poesia   → 0 Mar cristalino · 1 Bajo el mar
//   noche    → 0 Estrellas       · 1 Aurora
//   tormenta → 0 Tormenta        · 1 Tormenta en el mar

export type Theme = 'poesia' | 'noche' | 'tormenta';
export type Variant = 0 | 1;

export const THEMES: { id: Theme; label: string; variants: [string, string] }[] = [
  { id: 'poesia', label: 'Poesía', variants: ['Mar cristalino', 'Bajo el mar'] },
  { id: 'noche', label: 'Noche', variants: ['Estrellas', 'Aurora'] },
  { id: 'tormenta', label: 'Tormenta', variants: ['Tormenta', 'Tormenta en el mar'] },
];

/** Aviso de rayo (la animación lo lanza y el sonido responde con un trueno). */
const RAYO = 'sunshine-rayo';

/* ---------------- Animación ---------------- */

interface Star { x: number; y: number; r: number; p: number; s: number }
interface Drop { x: number; y: number; l: number; v: number }
interface Mote { x: number; y: number; r: number; v: number; p: number }

export function startScene(canvas: HTMLCanvasElement, theme: Theme, variant: Variant = 0): () => void {
  const ctx = canvas.getContext('2d')!;
  let w = 0;
  let h = 0;
  let raf = 0;
  let stars: Star[] = [];
  let drops: Drop[] = [];
  let motes: Mote[] = [];
  let shoot: { x: number; y: number; vx: number; vy: number; life: number } | null = null;
  let flash = 0;
  let bolt: { pts: [number, number][]; life: number } | null = null;
  let nextBolt = performance.now() + 3000 + Math.random() * 5000;
  // Factor de tiempo: el movimiento va igual a 60 Hz que a 120 Hz (iPhone con ProMotion)
  let k = 1;
  let last = 0;

  const resize = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    stars = Array.from({ length: Math.round((w * h) / 2600) }, () => ({ x: Math.random() * w, y: Math.random() * h * 0.85, r: Math.random() * 1.3 + 0.2, p: Math.random() * Math.PI * 2, s: 0.4 + Math.random() * 1.6 }));
    drops = Array.from({ length: Math.round(w / (theme === 'tormenta' ? 3 : 6)) }, () => ({ x: Math.random() * w, y: Math.random() * h, l: 10 + Math.random() * 20, v: 10 + Math.random() * 9 }));
    motes = Array.from({ length: 60 }, () => ({ x: Math.random() * w, y: Math.random() * h, r: 0.6 + Math.random() * 2.2, v: 0.15 + Math.random() * 0.5, p: Math.random() * 6.28 }));
  };
  resize();
  window.addEventListener('resize', resize);
  // Si el lienzo cambia de tamaño (al entrar en la página, girar el móvil…), se vuelve a dibujar a su medida
  let lastW = w, lastH = h;
  const ro = typeof ResizeObserver !== 'undefined'
    ? new ResizeObserver(() => {
        if (canvas.clientWidth !== lastW || canvas.clientHeight !== lastH) {
          resize();
          lastW = w;
          lastH = h;
        }
      })
    : null;
  ro?.observe(canvas);

  const fill = (stops: [number, string][], y0 = 0, y1 = h) => {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    for (const [o, c] of stops) g.addColorStop(o, c);
    ctx.fillStyle = g;
    ctx.fillRect(0, y0, w, y1 - y0);
  };
  const waves = (t: number, top: number, colors: (k: number) => string, ampK = 1) => {
    const layers = 7;
    for (let i = 0; i < layers; i++) {
      const k = i / (layers - 1);
      const base = h * (top + k * (1 - top));
      const amp = (3 + k * 16) * ampK;
      const len = 120 + k * 240;
      const spd = 0.0002 + k * 0.00045;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w + 10; x += 8) {
        ctx.lineTo(x, base + Math.sin(x / len + t * spd + i) * amp + Math.sin(x / (len * 0.43) - t * spd * 1.7 + i * 2) * amp * 0.35);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = colors(k);
      ctx.fill();
    }
  };

  // Mar cristalino: agua turquesa transparente, destellos de sol y reflejos del fondo
  const drawCrystal = (t: number) => {
    fill([[0, '#cfeff4'], [0.3, '#a6e3ec'], [0.42, '#eafcff']]);
    const sun = ctx.createRadialGradient(w * 0.72, h * 0.12, 0, w * 0.72, h * 0.12, h * 0.35);
    sun.addColorStop(0, 'rgba(255,255,240,.95)');
    sun.addColorStop(0.2, 'rgba(255,255,230,.4)');
    sun.addColorStop(1, 'rgba(255,255,230,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);
    fill([[0, '#7ee0e0'], [0.35, '#35c3cf'], [0.75, '#119bb5'], [1, '#08708f']], h * 0.42, h);
    // reflejos del fondo (cáusticas)
    ctx.strokeStyle = 'rgba(255,255,255,.16)';
    ctx.lineWidth = 1.4;
    for (let j = 0; j < 14; j++) {
      ctx.beginPath();
      const y0 = h * (0.5 + j * 0.036);
      for (let x = 0; x <= w; x += 12) ctx.lineTo(x, y0 + Math.sin(x / 38 + t * 0.0011 + j * 1.7) * 6 + Math.sin(x / 17 - t * 0.0016 + j) * 3);
      ctx.stroke();
    }
    waves(t, 0.42, (k) => `rgba(${120 - k * 100},${225 - k * 60},${230 - k * 40},${0.25 + k * 0.25})`, 0.8);
    // destellos
    for (const s of stars) {
      if (s.y < h * 0.4) continue;
      const a = Math.max(0, Math.sin(t * 0.003 * s.s + s.p)) ** 8;
      if (a < 0.05) continue;
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      ctx.fillRect(s.x, s.y, 2.2, 1.2);
    }
  };

  // Bajo el mar: rayos de luz desde la superficie, partículas y burbujas
  const drawUnder = (t: number) => {
    fill([[0, '#2bb3c4'], [0.35, '#0f7f9c'], [0.75, '#0a4f73'], [1, '#062f4c']]);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 7; i++) {
      const x = w * (0.1 + i * 0.14) + Math.sin(t * 0.0003 + i) * 30;
      const g = ctx.createLinearGradient(x, 0, x + 80, h * 0.9);
      g.addColorStop(0, `rgba(190,255,255,${0.13 + 0.06 * Math.sin(t * 0.0009 + i * 2)})`);
      g.addColorStop(1, 'rgba(190,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x - 18, 0);
      ctx.lineTo(x + 26, 0);
      ctx.lineTo(x + 150, h);
      ctx.lineTo(x + 40, h);
      ctx.fill();
    }
    ctx.restore();
    for (const m of motes) {
      m.y -= m.v * k;
      m.x += Math.sin(t * 0.001 + m.p) * 0.3 * k;
      if (m.y < -5) { m.y = h + 5; m.x = Math.random() * w; }
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.strokeStyle = m.r > 2 ? 'rgba(220,255,255,.45)' : 'rgba(220,255,255,0)';
      ctx.fillStyle = m.r > 2 ? 'rgba(220,255,255,.08)' : 'rgba(220,255,255,.35)';
      ctx.fill();
      if (m.r > 2) ctx.stroke();
    }
    // arena
    ctx.fillStyle = '#0a3550';
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w + 10; x += 10) ctx.lineTo(x, h * 0.93 + Math.sin(x / 160) * 10);
    ctx.lineTo(w, h);
    ctx.fill();
  };

  const starField = (t: number) => {
    for (const s of stars) {
      ctx.globalAlpha = 0.35 + 0.65 * Math.sin(t * 0.0012 * s.s + s.p) ** 2;
      ctx.fillStyle = s.r > 1.2 ? '#fff6dc' : '#dfe7ff';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };
  const hills = (color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w + 10; x += 10) ctx.lineTo(x, h * 0.86 + Math.sin(x / 210) * 18 + Math.sin(x / 77) * 6);
    ctx.lineTo(w, h);
    ctx.fill();
  };

  const drawNight = (t: number) => {
    fill([[0, '#05060f'], [0.6, '#0f1630'], [1, '#1c2547']]);
    starField(t);
    if (!shoot && Math.random() < 0.0025 * k) shoot = { x: Math.random() * w * 0.8, y: Math.random() * h * 0.3, vx: 7 + Math.random() * 4, vy: 2.5 + Math.random() * 2, life: 1 };
    if (shoot) {
      const g = ctx.createLinearGradient(shoot.x, shoot.y, shoot.x - shoot.vx * 14, shoot.y - shoot.vy * 14);
      g.addColorStop(0, `rgba(255,255,255,${shoot.life})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(shoot.x, shoot.y);
      ctx.lineTo(shoot.x - shoot.vx * 14, shoot.y - shoot.vy * 14);
      ctx.stroke();
      shoot.x += shoot.vx * k;
      shoot.y += shoot.vy * k;
      shoot.life -= 0.018 * k;
      if (shoot.life <= 0) shoot = null;
    }
    hills('#070912');
  };

  const drawAurora = (t: number) => {
    fill([[0, '#030a12'], [0.55, '#06202a'], [1, '#0b2d33']]);
    starField(t);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const bands = [['80,255,180', 0.22], ['120,200,255', 0.3], ['190,120,255', 0.38]] as const;
    bands.forEach(([rgb, yk], i) => {
      for (let x = 0; x <= w; x += 4) {
        const y = h * yk + Math.sin(x / 140 + t * 0.0004 + i) * 40 + Math.sin(x / 61 - t * 0.0007 + i * 3) * 14;
        const len = 140 + 80 * Math.sin(x / 90 + t * 0.0006 + i * 2);
        const a = 0.09 + 0.07 * Math.sin(x / 50 + t * 0.001 + i);
        const g = ctx.createLinearGradient(0, y - len, 0, y);
        g.addColorStop(0, `rgba(${rgb},0)`);
        g.addColorStop(1, `rgba(${rgb},${a})`);
        ctx.fillStyle = g;
        ctx.fillRect(x, y - len, 5, len);
      }
    });
    ctx.restore();
    hills('#020608');
  };

  const lightning = (t: number, horizon: number) => {
    if (t > nextBolt) {
      nextBolt = t + 4000 + Math.random() * 9000;
      flash = 1;
      const pts: [number, number][] = [];
      let x = w * (0.15 + Math.random() * 0.7);
      for (let y = 0; y < h * horizon; y += 14 + Math.random() * 18) {
        x += (Math.random() - 0.5) * 34;
        pts.push([x, y]);
      }
      bolt = { pts, life: 1 };
      window.dispatchEvent(new CustomEvent(RAYO, { detail: { power: 0.6 + Math.random() * 0.4 } }));
    }
    if (flash > 0) {
      ctx.fillStyle = `rgba(220,230,255,${flash * 0.35})`;
      ctx.fillRect(0, 0, w, h);
      flash *= Math.pow(0.9, k);
      if (flash < 0.02) flash = 0;
    }
    if (bolt) {
      ctx.strokeStyle = `rgba(240,245,255,${bolt.life})`;
      ctx.lineWidth = 2.2;
      ctx.shadowColor = 'rgba(180,200,255,.9)';
      ctx.shadowBlur = 16;
      ctx.beginPath();
      bolt.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
      ctx.shadowBlur = 0;
      bolt.life -= 0.07 * k;
      if (bolt.life <= 0) bolt = null;
    }
  };
  const clouds = (t: number, base: number) => {
    for (let i = 0; i < 9; i++) {
      const cx = ((i * 197 + t * 0.006 * (1 + (i % 3))) % (w + 400)) - 200;
      const cy = h * base + (i % 4) * 24;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, 220);
      g.addColorStop(0, 'rgba(40,46,58,.55)');
      g.addColorStop(1, 'rgba(40,46,58,0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - 220, cy - 220, 440, 440);
    }
  };
  const rain = (alpha: number) => {
    ctx.strokeStyle = `rgba(200,215,230,${alpha})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const d of drops) {
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x - d.l * 0.22, d.y + d.l);
      d.y += d.v * k;
      d.x -= d.v * 0.22 * k;
      if (d.y > h) {
        d.y = -d.l;
        d.x = Math.random() * (w + 80);
      }
    }
    ctx.stroke();
  };

  const drawStorm = (t: number) => {
    fill([[0, '#151a22'], [0.5, '#262d38'], [1, '#12161c']]);
    clouds(t, 0.12);
    lightning(t, 0.8);
    // ciudad / colinas oscuras
    ctx.fillStyle = '#0c0f14';
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w + 10; x += 10) ctx.lineTo(x, h * 0.84 + Math.sin(x / 180) * 20 + Math.sin(x / 63) * 7);
    ctx.lineTo(w, h);
    ctx.fill();
    rain(0.32);
  };
  const drawStormSea = (t: number) => {
    fill([[0, '#10161f'], [0.5, '#2a3442'], [0.55, '#1b2836'], [1, '#0a1119']]);
    clouds(t, 0.1);
    lightning(t, 0.52);
    waves(t, 0.55, (k) => `rgba(${22 + k * 6},${38 + k * 10},${52 + k * 6},${0.6 + k * 0.4})`, 1.6);
    rain(0.3);
  };

  const draw = theme === 'poesia' ? (variant ? drawUnder : drawCrystal) : theme === 'noche' ? (variant ? drawAurora : drawNight) : variant ? drawStormSea : drawStorm;
  const loop = (t: number) => {
    k = last ? Math.min(3, (t - last) / (1000 / 60)) : 1;
    last = t;
    draw(t);
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', resize);
    ro?.disconnect();
  };
}

/* ---------------- Sonido ---------------- */

let ctxA: AudioContext | null = null;
function audio(): AudioContext {
  // iOS: que suene aunque el interruptor de silencio esté activado
  try {
    const nav = navigator as any;
    if (nav.audioSession) nav.audioSession.type = 'playback';
  } catch {
    /* */
  }
  if (!ctxA) ctxA = new (window.AudioContext || (window as any).webkitAudioContext)();
  if (ctxA.state === 'suspended') void ctxA.resume();
  return ctxA;
}

const buffers = new Map<string, AudioBuffer>();
function noiseBuffer(ac: AudioContext, kind: 'brown' | 'pink' | 'white', seconds = 4) {
  const hit = buffers.get(kind);
  if (hit) return hit;
  const len = ac.sampleRate * seconds;
  const buf = ac.createBuffer(2, len, ac.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let last = 0;
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const wn = Math.random() * 2 - 1;
      if (kind === 'brown') {
        last = (last + 0.02 * wn) / 1.02;
        d[i] = last * 3.5;
      } else if (kind === 'pink') {
        b0 = 0.99765 * b0 + wn * 0.099046;
        b1 = 0.963 * b1 + wn * 0.2965164;
        b2 = 0.57 * b2 + wn * 1.0526913;
        d[i] = (b0 + b1 + b2 + wn * 0.1848) * 0.11;
      } else d[i] = wn * 0.5;
    }
  }
  buffers.set(kind, buf);
  return buf;
}

export interface Ambience { stop: () => void; setVolume: (v: number) => void }

export function startSound(theme: Theme, variant: Variant = 0, volume = 0.6): Ambience {
  const ac = audio();
  const master = ac.createGain();
  master.gain.value = 0;
  master.connect(ac.destination);
  master.gain.linearRampToValueAtTime(volume, ac.currentTime + 2);
  const nodes: AudioNode[] = [];
  const timers: ReturnType<typeof setTimeout>[] = [];
  const intervals: ReturnType<typeof setInterval>[] = [];
  const cleanups: (() => void)[] = [];
  let alive = true;

  const loopNoise = (kind: 'brown' | 'pink' | 'white') => {
    const s = ac.createBufferSource();
    s.buffer = noiseBuffer(ac, kind);
    s.loop = true;
    s.start();
    nodes.push(s);
    return s;
  };
  const chain = (...n: AudioNode[]) => {
    for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]);
    nodes.push(...n.slice(1));
    return n[n.length - 1];
  };
  const filter = (type: BiquadFilterType, f: number, q = 0.7) => {
    const b = ac.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    return b;
  };
  const gain = (v: number) => {
    const g = ac.createGain();
    g.gain.value = v;
    return g;
  };

  const oceanWaves = (level = 1) => {
    const lp = filter('lowpass', 500);
    const g = gain(0.3 * level);
    chain(loopNoise('brown'), lp, g, master);
    const hp = filter('bandpass', 2400, 0.6);
    const fg = gain(0);
    chain(loopNoise('pink'), hp, fg, master);
    const wave = () => {
      if (!alive) return;
      const t = ac.currentTime;
      const len = 6 + Math.random() * 4;
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(0.9 * level, t + len * 0.45);
      g.gain.linearRampToValueAtTime(0.25 * level, t + len);
      lp.frequency.cancelScheduledValues(t);
      lp.frequency.setValueAtTime(lp.frequency.value, t);
      lp.frequency.linearRampToValueAtTime(1300, t + len * 0.45);
      lp.frequency.linearRampToValueAtTime(380, t + len);
      fg.gain.cancelScheduledValues(t);
      fg.gain.setValueAtTime(0, t + len * 0.35);
      fg.gain.linearRampToValueAtTime(0.12 * level, t + len * 0.5);
      fg.gain.linearRampToValueAtTime(0, t + len * 0.95);
      timers.push(setTimeout(wave, len * 1000));
    };
    wave();
  };
  const rainSound = (level: number) => {
    chain(loopNoise('pink'), filter('highpass', 400), filter('lowpass', 7000), gain(0.6 * level), master);
    chain(loopNoise('brown'), filter('lowpass', 160), gain(0.35 * level), master);
    const drop = () => {
      const t = ac.currentTime + 0.02;
      const o = ac.createOscillator();
      o.frequency.setValueAtTime(1800 + Math.random() * 2200, t);
      o.frequency.exponentialRampToValueAtTime(500, t + 0.05);
      const e = ac.createGain();
      e.gain.setValueAtTime(0.02 * level, t);
      e.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
      const pan = ac.createStereoPanner();
      pan.pan.value = Math.random() * 2 - 1;
      o.connect(e).connect(pan).connect(master);
      o.start(t);
      o.stop(t + 0.08);
    };
    intervals.push(setInterval(() => { for (let i = 0; i < 3; i++) if (Math.random() < 0.5) drop(); }, 140));
  };
  const thunder = (power: number) => {
    const t = ac.currentTime + 0.2 + Math.random() * 1.2;
    // chasquido
    const crack = ac.createBufferSource();
    crack.buffer = noiseBuffer(ac, 'white');
    const cf = filter('highpass', 1200);
    const cg = gain(0);
    crack.connect(cf).connect(cg).connect(master);
    cg.gain.setValueAtTime(0, t);
    cg.gain.linearRampToValueAtTime(0.25 * power, t + 0.01);
    cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    crack.start(t, Math.random() * 3);
    crack.stop(t + 0.4);
    // retumbo
    const rum = ac.createBufferSource();
    rum.buffer = noiseBuffer(ac, 'brown');
    const rf = filter('lowpass', 220);
    const rg = gain(0);
    rum.connect(rf).connect(rg).connect(master);
    const len = 3 + Math.random() * 4;
    rg.gain.setValueAtTime(0, t);
    rg.gain.linearRampToValueAtTime(1.4 * power, t + 0.15);
    for (let k = 1; k < 5; k++) rg.gain.linearRampToValueAtTime((0.5 + Math.random() * 0.9) * power, t + 0.15 + (len * k) / 6);
    rg.gain.linearRampToValueAtTime(0, t + len);
    rf.frequency.setValueAtTime(400, t);
    rf.frequency.exponentialRampToValueAtTime(90, t + len);
    rum.start(t, Math.random() * 2);
    rum.stop(t + len + 0.1);
  };

  if (theme === 'poesia' && variant === 0) oceanWaves();
  else if (theme === 'poesia') {
    // Bajo el mar: rumor grave y burbujas que suben
    const lp = filter('lowpass', 260);
    chain(loopNoise('brown'), lp, gain(0.55), master);
    const lfo = ac.createOscillator();
    lfo.frequency.value = 0.08;
    const lg = gain(80);
    lfo.connect(lg).connect(lp.frequency);
    lfo.start();
    nodes.push(lfo, lg);
    const bubble = () => {
      const t = ac.currentTime + 0.02;
      const o = ac.createOscillator();
      const f = 300 + Math.random() * 500;
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * 2.4, t + 0.09);
      const e = ac.createGain();
      e.gain.setValueAtTime(0, t);
      e.gain.linearRampToValueAtTime(0.05, t + 0.01);
      e.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      o.connect(e).connect(master);
      o.start(t);
      o.stop(t + 0.14);
    };
    intervals.push(setInterval(() => Math.random() < 0.45 && bubble(), 380));
  } else if (theme === 'noche' && variant === 0) {
    const lp = filter('lowpass', 300);
    chain(loopNoise('brown'), lp, gain(0.35), master);
    const lfo = ac.createOscillator();
    lfo.frequency.value = 0.05;
    const lg = gain(120);
    lfo.connect(lg).connect(lp.frequency);
    lfo.start();
    nodes.push(lfo, lg);
    const cricket = () => {
      const t = ac.currentTime + 0.05;
      const pan = ac.createStereoPanner();
      pan.pan.value = Math.random() * 1.6 - 0.8;
      pan.connect(master);
      const f = 4200 + Math.random() * 600;
      for (let k = 0; k < 3; k++) {
        const o = ac.createOscillator();
        o.frequency.value = f;
        const e = ac.createGain();
        e.gain.value = 0;
        o.connect(e).connect(pan);
        const t0 = t + k * 0.07;
        e.gain.setValueAtTime(0, t0);
        e.gain.linearRampToValueAtTime(0.018, t0 + 0.012);
        e.gain.linearRampToValueAtTime(0, t0 + 0.045);
        o.start(t0);
        o.stop(t0 + 0.06);
      }
    };
    intervals.push(setInterval(() => Math.random() < 0.55 && cricket(), 900));
  } else if (theme === 'noche') {
    // Aurora: acorde suave que respira + viento muy leve
    chain(loopNoise('pink'), filter('bandpass', 700, 0.4), gain(0.05), master);
    const pad = gain(0.0);
    const lp = filter('lowpass', 900);
    pad.connect(lp).connect(master);
    nodes.push(pad, lp);
    [196, 246.94, 293.66, 392].forEach((f, i) => {
      const o = ac.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      o.detune.value = (i - 1.5) * 4;
      const og = gain(0.05);
      o.connect(og).connect(pad);
      o.start();
      nodes.push(o, og);
    });
    const breathe = () => {
      if (!alive) return;
      const t = ac.currentTime;
      pad.gain.cancelScheduledValues(t);
      pad.gain.setValueAtTime(pad.gain.value, t);
      pad.gain.linearRampToValueAtTime(0.5, t + 5);
      pad.gain.linearRampToValueAtTime(0.15, t + 10);
      timers.push(setTimeout(breathe, 10000));
    };
    breathe();
  } else {
    rainSound(variant ? 0.8 : 1.1);
    if (variant) oceanWaves(0.7);
    const onRayo = (e: Event) => thunder((e as CustomEvent).detail?.power ?? 0.8);
    window.addEventListener(RAYO, onRayo);
    cleanups.push(() => window.removeEventListener(RAYO, onRayo));
  }

  return {
    setVolume: (v) => {
      try {
        master.gain.setTargetAtTime(v, ac.currentTime, 0.2);
      } catch {
        /* */
      }
    },
    stop: () => {
      alive = false;
      timers.forEach((t) => clearTimeout(t));
      intervals.forEach((t) => clearInterval(t));
      cleanups.forEach((f) => f());
      const t = ac.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setValueAtTime(master.gain.value, t);
      master.gain.linearRampToValueAtTime(0, t + 0.8);
      setTimeout(() => {
        nodes.forEach((n) => {
          try {
            (n as AudioScheduledSourceNode).stop?.();
          } catch {
            /* */
          }
          n.disconnect();
        });
        master.disconnect();
      }, 900);
    },
  };
}

/** Campanita al terminar un pomodoro. */
export function chime() {
  const ac = audio();
  const t = ac.currentTime + 0.02;
  [660, 880, 1320].forEach((f, i) => {
    const o = ac.createOscillator();
    o.type = 'sine';
    o.frequency.value = f;
    const g = ac.createGain();
    g.gain.setValueAtTime(0, t + i * 0.12);
    g.gain.linearRampToValueAtTime(0.18, t + i * 0.12 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.12 + 1.6);
    o.connect(g).connect(ac.destination);
    o.start(t + i * 0.12);
    o.stop(t + i * 0.12 + 1.7);
  });
  navigator.vibrate?.([120, 80, 120]);
}
