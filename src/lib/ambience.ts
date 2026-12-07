// Ambientes del modo foco: animación en canvas y sonido generado al momento (sin archivos).
//   poesia        → mar al atardecer + olas
//   noche         → cielo estrellado + noche tranquila (grillos lejanos)
//   concentracion → bosque bajo la lluvia + lluvia suave

export type Theme = 'poesia' | 'noche' | 'concentracion';

export const THEMES: { id: Theme; label: string; sound: string }[] = [
  { id: 'poesia', label: 'Poesía', sound: 'Olas' },
  { id: 'noche', label: 'Noche', sound: 'Noche' },
  { id: 'concentracion', label: 'Concentración', sound: 'Lluvia' },
];

/* ---------------- Animación ---------------- */

interface Star { x: number; y: number; r: number; p: number; s: number }
interface Drop { x: number; y: number; l: number; v: number }

export function startScene(canvas: HTMLCanvasElement, theme: Theme): () => void {
  const ctx = canvas.getContext('2d')!;
  let w = 0;
  let h = 0;
  let dpr = 1;
  let raf = 0;
  let stars: Star[] = [];
  let drops: Drop[] = [];
  let shoot: { x: number; y: number; vx: number; vy: number; life: number } | null = null;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const resize = () => {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round((w * h) / 2600);
    stars = Array.from({ length: n }, () => ({ x: Math.random() * w, y: Math.random() * h * (theme === 'poesia' ? 0.45 : 0.85), r: Math.random() * 1.3 + 0.2, p: Math.random() * Math.PI * 2, s: 0.4 + Math.random() * 1.6 }));
    drops = Array.from({ length: Math.round(w / 6) }, () => ({ x: Math.random() * w, y: Math.random() * h, l: 8 + Math.random() * 16, v: 6 + Math.random() * 7 }));
  };
  resize();
  window.addEventListener('resize', resize);

  const sky = (stops: [number, string][]) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    for (const [o, c] of stops) g.addColorStop(o, c);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  };

  const drawOcean = (t: number) => {
    sky([[0, '#2a2148'], [0.32, '#8a5a8c'], [0.5, '#f2a37b'], [0.56, '#ffd3a1'], [1, '#13213b']]);
    // sol
    const sy = h * 0.5;
    const g = ctx.createRadialGradient(w * 0.5, sy, 0, w * 0.5, sy, h * 0.28);
    g.addColorStop(0, 'rgba(255,236,200,.95)');
    g.addColorStop(0.18, 'rgba(255,210,160,.55)');
    g.addColorStop(1, 'rgba(255,190,150,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (const s of stars) {
      ctx.globalAlpha = 0.25 + 0.35 * Math.sin(t * 0.0008 * s.s + s.p) ** 2;
      ctx.fillStyle = '#fff';
      ctx.fillRect(s.x, s.y * 0.6, s.r, s.r);
    }
    ctx.globalAlpha = 1;
    // capas de olas
    const layers = 7;
    for (let i = 0; i < layers; i++) {
      const k = i / (layers - 1);
      const base = h * (0.54 + k * 0.46);
      const amp = 3 + k * 16;
      const len = 120 + k * 240;
      const spd = 0.0002 + k * 0.00045;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w + 10; x += 8) {
        const y = base + Math.sin(x / len + t * spd + i) * amp + Math.sin(x / (len * 0.43) - t * spd * 1.7 + i * 2) * amp * 0.35;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      const c1 = [34 + k * 10, 48 + k * 18, 92 - k * 30];
      ctx.fillStyle = `rgba(${c1[0]},${c1[1]},${c1[2]},${0.55 + k * 0.4})`;
      ctx.fill();
      // reflejo del sol
      if (i < 3) {
        ctx.fillStyle = `rgba(255,214,170,${0.18 - i * 0.05})`;
        for (let j = 0; j < 6; j++) {
          const rw = (40 + Math.sin(t * 0.001 + j + i) * 18) * (1 - k * 0.4);
          ctx.fillRect(w * 0.5 - rw / 2 + Math.sin(t * 0.0007 + j) * 10, base + j * 6 + 4, rw, 2);
        }
      }
    }
  };

  const drawNight = (t: number) => {
    sky([[0, '#05060f'], [0.6, '#0f1630'], [1, '#1c2547']]);
    for (const s of stars) {
      const a = 0.35 + 0.65 * Math.sin(t * 0.0012 * s.s + s.p) ** 2;
      ctx.globalAlpha = a;
      ctx.fillStyle = s.r > 1.2 ? '#fff6dc' : '#dfe7ff';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // estrella fugaz de vez en cuando
    if (!shoot && Math.random() < 0.0025) shoot = { x: Math.random() * w * 0.8, y: Math.random() * h * 0.3, vx: 7 + Math.random() * 4, vy: 2.5 + Math.random() * 2, life: 1 };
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
      shoot.x += shoot.vx;
      shoot.y += shoot.vy;
      shoot.life -= 0.018;
      if (shoot.life <= 0) shoot = null;
    }
    // colinas
    ctx.fillStyle = '#070912';
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w + 10; x += 10) ctx.lineTo(x, h * 0.86 + Math.sin(x / 210) * 18 + Math.sin(x / 77) * 6);
    ctx.lineTo(w, h);
    ctx.fill();
  };

  const drawRain = (t: number) => {
    sky([[0, '#26372f'], [0.55, '#3f5a4c'], [1, '#1a2620']]);
    // árboles en capas
    for (let layer = 0; layer < 3; layer++) {
      const k = layer / 2;
      ctx.fillStyle = `rgba(${18 + 14 * (1 - k)},${34 + 20 * (1 - k)},${28 + 14 * (1 - k)},${0.5 + k * 0.5})`;
      const base = h * (0.62 + k * 0.2);
      const step = 46 - layer * 8;
      for (let x = -20; x < w + 40; x += step) {
        const th = (60 + ((x * 7919 + layer * 131) % 70)) * (1 + k * 0.6);
        ctx.beginPath();
        ctx.moveTo(x, base);
        ctx.lineTo(x + step * 0.55, base - th);
        ctx.lineTo(x + step * 1.1, base);
        ctx.fill();
      }
      ctx.fillRect(0, base - 1, w, h - base + 1);
    }
    // niebla
    const fog = ctx.createLinearGradient(0, h * 0.4, 0, h);
    fog.addColorStop(0, 'rgba(200,220,210,0)');
    fog.addColorStop(0.6, `rgba(200,220,210,${0.08 + 0.04 * Math.sin(t * 0.0003)})`);
    fog.addColorStop(1, 'rgba(200,220,210,0)');
    ctx.fillStyle = fog;
    ctx.fillRect(0, 0, w, h);
    // lluvia
    ctx.strokeStyle = 'rgba(210,230,225,.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const d of drops) {
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x - d.l * 0.18, d.y + d.l);
      d.y += d.v;
      d.x -= d.v * 0.18;
      if (d.y > h) {
        d.y = -d.l;
        d.x = Math.random() * (w + 60);
      }
    }
    ctx.stroke();
  };

  const draw = theme === 'poesia' ? drawOcean : theme === 'noche' ? drawNight : drawRain;
  const loop = (t: number) => {
    draw(t);
    if (!reduce) raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', resize);
  };
}

/* ---------------- Sonido ---------------- */

let ctxA: AudioContext | null = null;
function audio(): AudioContext {
  // iOS: que suene aunque el interruptor de silencio esté activado
  try {
    (navigator as any).audioSession && ((navigator as any).audioSession.type = 'playback');
  } catch {
    /* */
  }
  if (!ctxA) ctxA = new (window.AudioContext || (window as any).webkitAudioContext)();
  if (ctxA.state === 'suspended') void ctxA.resume();
  return ctxA;
}

function noiseBuffer(ac: AudioContext, kind: 'brown' | 'pink' | 'white', seconds = 4) {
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
  return buf;
}

export interface Ambience { stop: () => void; setVolume: (v: number) => void }

export function startSound(theme: Theme, volume = 0.6): Ambience {
  const ac = audio();
  const master = ac.createGain();
  master.gain.value = 0;
  master.connect(ac.destination);
  master.gain.linearRampToValueAtTime(volume, ac.currentTime + 2);
  const nodes: AudioNode[] = [];
  const timers: ReturnType<typeof setInterval>[] = [];

  const loopNoise = (kind: 'brown' | 'pink' | 'white') => {
    const s = ac.createBufferSource();
    s.buffer = noiseBuffer(ac, kind);
    s.loop = true;
    s.start();
    nodes.push(s);
    return s;
  };

  if (theme === 'poesia') {
    // Olas: ruido marrón con filtro que se abre y cierra lentamente (oleaje) + espuma
    const src = loopNoise('brown');
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 500;
    const g = ac.createGain();
    g.gain.value = 0.3;
    src.connect(lp).connect(g).connect(master);
    const foam = loopNoise('pink');
    const hp = ac.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = 2400;
    hp.Q.value = 0.6;
    const fg = ac.createGain();
    fg.gain.value = 0;
    foam.connect(hp).connect(fg).connect(master);
    const wave = () => {
      const t = ac.currentTime;
      const len = 6 + Math.random() * 4;
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(0.9, t + len * 0.45);
      g.gain.linearRampToValueAtTime(0.25, t + len);
      lp.frequency.cancelScheduledValues(t);
      lp.frequency.setValueAtTime(lp.frequency.value, t);
      lp.frequency.linearRampToValueAtTime(1300, t + len * 0.45);
      lp.frequency.linearRampToValueAtTime(380, t + len);
      fg.gain.cancelScheduledValues(t);
      fg.gain.setValueAtTime(0, t + len * 0.35);
      fg.gain.linearRampToValueAtTime(0.12, t + len * 0.5);
      fg.gain.linearRampToValueAtTime(0, t + len * 0.95);
      timers.push(setTimeout(wave, len * 1000) as unknown as ReturnType<typeof setInterval>);
    };
    wave();
    nodes.push(lp, g, hp, fg, foam);
  } else if (theme === 'noche') {
    // Viento muy suave + grillos lejanos
    const src = loopNoise('brown');
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 300;
    const g = ac.createGain();
    g.gain.value = 0.35;
    src.connect(lp).connect(g).connect(master);
    const lfo = ac.createOscillator();
    lfo.frequency.value = 0.05;
    const lfoG = ac.createGain();
    lfoG.gain.value = 120;
    lfo.connect(lfoG).connect(lp.frequency);
    lfo.start();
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
    timers.push(setInterval(() => Math.random() < 0.55 && cricket(), 900));
    nodes.push(lp, g, lfo, lfoG);
  } else {
    // Lluvia: ruido rosa filtrado + gotas
    const src = loopNoise('pink');
    const bp = ac.createBiquadFilter();
    bp.type = 'highpass';
    bp.frequency.value = 400;
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 6000;
    const g = ac.createGain();
    g.gain.value = 0.55;
    src.connect(bp).connect(lp).connect(g).connect(master);
    const rumble = loopNoise('brown');
    const rl = ac.createBiquadFilter();
    rl.type = 'lowpass';
    rl.frequency.value = 160;
    const rg = ac.createGain();
    rg.gain.value = 0.35;
    rumble.connect(rl).connect(rg).connect(master);
    const drop = () => {
      const t = ac.currentTime + 0.02;
      const o = ac.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(1800 + Math.random() * 2200, t);
      o.frequency.exponentialRampToValueAtTime(500, t + 0.05);
      const e = ac.createGain();
      e.gain.setValueAtTime(0.025, t);
      e.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
      const pan = ac.createStereoPanner();
      pan.pan.value = Math.random() * 2 - 1;
      o.connect(e).connect(pan).connect(master);
      o.start(t);
      o.stop(t + 0.08);
    };
    timers.push(setInterval(() => { for (let i = 0; i < 3; i++) if (Math.random() < 0.5) drop(); }, 140));
    nodes.push(bp, lp, g, rl, rg);
  }

  return {
    setVolume: (v) => master.gain.setTargetAtTime(v, ac.currentTime, 0.2),
    stop: () => {
      timers.forEach((t) => clearInterval(t));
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
