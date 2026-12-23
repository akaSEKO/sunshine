import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarCheck, Check, ChevronDown, ChevronLeft, ChevronRight, ExternalLink, Palette, Pause, Play, Plus, RotateCcw, Send, Settings2, SkipForward, Trash2, Upload, Volume2, VolumeX, X,
} from 'lucide-react';
import { DayBox } from '../components/CardRow';
import { useStore } from '../store/store';
import type { Task } from '../domain/types';
import { byKind, customTitle, forUser, isBatch, isDone, isPiece, itemsOf, kindLabel, overdue, pieceType, publishDate } from '../domain/selectors';
import { fmtRelative } from '../domain/dates';
import { chime, startScene, startSound, THEMES, type Ambience, type Theme, type Variant } from '../lib/ambience';
import { marksOf, notifyDone, toggleMark, type Mark } from '../lib/marks';
import { celebrate } from '../lib/celebrate';
import { pieceTitle } from '../domain/plans';
import { ActTag, openTask } from '../components/tasks';
import { openPublisher } from '../components/Publisher';
import { anim, buzz, POP, sparks } from '../lib/motion';
import { ui } from '../lib/uisound';
import { toast } from '../components/ui';
import { Field, Modal, Seg } from '../components/ui';
import { go } from '../router';
import { phrasesOf } from '../domain/poems';
import { PIZARNIK } from '../components/PoetryLibrary';

interface Pomo { work: number; short: number; long: number; rounds: number }
/** «Oscuro»: el fondo negro con brillo morado, sin paisaje. */
type FTheme = Theme | 'oscuro';
type SoundPick = 'auto' | Theme;
interface Cfg {
  theme: FTheme;
  soundTheme: SoundPick;
  variants: Record<Theme, Variant>;
  volume: number;
  sound: boolean;
  pomo: Pomo;
  autoNext: boolean; // empezar solo la siguiente fase
  bell: boolean;
  advance: boolean; // pasar a la siguiente tarea al marcar
  overdue: boolean; // incluir atrasadas
  onlyPieces: boolean; // solo stories y posts
  phrasesOn: boolean;
  phraseMin: number;
  phrases: string[];
  /** De dónde salen las frases: la poesía de Alejandra Pizarnik (si se ha subido el PDF) o las vuestras */
  phraseSource: 'pizarnik' | 'mias';
}
const PKEY = 'sunshine.foco';
const SKEY = 'sunshine.foco.sesion';

// Frases originales, luminosas. Se pueden cambiar en los ajustes del modo foco.
export const DEFAULT_PHRASES = [
  'Hoy la luz se queda un rato más en las palabras.',
  'Abro la ventana y entra un jardín entero.',
  'Escribo despacio, como quien enciende pequeñas lámparas.',
  'La alegría también sabe hablar en voz baja.',
  'Cada cosa terminada es una flor que se abre.',
  'Todo lo que nombras con cariño empieza a brillar.',
  'Respira: el silencio también es un poema.',
  'Hay un sol pequeño esperando en la siguiente tarea.',
];

const DEFAULTS: Cfg = {
  theme: 'poesia', soundTheme: 'auto', variants: { poesia: 0, noche: 0, tormenta: 0 }, volume: 0.6, sound: true,
  pomo: { work: 25, short: 5, long: 15, rounds: 4 }, autoNext: false, bell: true, advance: true, overdue: true, onlyPieces: false,
  phrasesOn: true, phraseMin: 2, phrases: DEFAULT_PHRASES, phraseSource: 'pizarnik',
};

function loadCfg(): Cfg {
  try {
    const j = JSON.parse(localStorage.getItem(PKEY) ?? '');
    if (j?.pomo) {
      const theme = j.theme === 'concentracion' ? 'tormenta' : j.theme;
      return { ...DEFAULTS, ...j, theme: theme === 'oscuro' || THEMES.some((t) => t.id === theme) ? theme : 'poesia', variants: { ...DEFAULTS.variants, ...(j.variants ?? {}) } };
    }
  } catch {
    /* */
  }
  return DEFAULTS;
}

/** Cola de trabajo: lo mío de hoy (y lo atrasado), con los lotes abiertos pieza a pieza. */
function buildQueue(state: ReturnType<typeof useStore>['state'], today: string, cfg: Pick<Cfg, 'overdue' | 'onlyPieces'>): string[] {
  const me = state.currentUser;
  const base = [...(cfg.overdue ? overdue(state, today) : []), ...Object.values(state.tasks).filter((t) => t.date === today && forUser(t, me) && !t.block)];
  const seen = new Set<string>();
  const out: Task[] = [];
  for (const t of base.sort(byKind)) {
    if (!forUser(t, me) || seen.has(t.id)) continue;
    seen.add(t.id);
    if (isBatch(t)) {
      for (const it of itemsOf(state, t)) if (it.status === 'pendiente' && it.prep !== 'programada' && !seen.has(it.id)) { seen.add(it.id); out.push(it); }
    } else if (!isPiece(t) && !isDone(state, t)) out.push(t); // las de «subir» no: se programan al crearlas
  }
  return out.filter((t) => !cfg.onlyPieces || isPiece(t)).map((t) => t.id);
}

export default function Focus() {
  const { state, api, today } = useStore();
  const [cfg, setCfg] = useState(loadCfg);
  const [afterOpen, setAfterOpen] = useState(false);
  const [showCfg, setShowCfg] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const amb = useRef<Ambience | null>(null);
  const [playing, setPlaying] = useState(false);
  const dark = cfg.theme === 'oscuro';
  const variant: Variant = dark ? 0 : cfg.variants[cfg.theme as Theme] ?? 0;
  // Sonido: el del fondo, o el elegido (en «Oscuro», el mar por defecto)
  const sTheme: Theme = cfg.soundTheme !== 'auto' ? cfg.soundTheme : dark ? 'poesia' : (cfg.theme as Theme);
  const sVariant: Variant = cfg.variants[sTheme] ?? 0;

  // Sesión: cola fija para que no se reordene al marcar
  const [session, setSession] = useState<{ ids: string[]; i: number; date: string }>(() => {
    try {
      const s = JSON.parse(sessionStorage.getItem(SKEY) ?? '');
      if (s?.date === today && Array.isArray(s.ids)) return s;
    } catch {
      /* */
    }
    return { ids: buildQueue(state, today, cfg), i: 0, date: today };
  });
  useEffect(() => {
    sessionStorage.setItem(SKEY, JSON.stringify(session));
  }, [session]);
  useEffect(() => {
    localStorage.setItem(PKEY, JSON.stringify(cfg));
  }, [cfg]);

  const ids = session.ids.filter((id) => state.tasks[id]);
  const idx = Math.min(session.i, Math.max(0, ids.length - 1));
  const t = ids.length && session.i < ids.length ? state.tasks[ids[idx]] : undefined;
  const doneCount = ids.filter((id) => {
    const x = state.tasks[id];
    return x && (isPiece(x) ? marksOf(x).programado || marksOf(x).subido || x.status === 'omitida' : isDone(state, x));
  }).length;

  // Pomodoro
  const [phase, setPhase] = useState<'work' | 'short' | 'long'>('work');
  const [round, setRound] = useState(1);
  const [left, setLeft] = useState(cfg.pomo.work * 60);
  const [running, setRunning] = useState(false);
  const endAt = useRef(0);
  useEffect(() => {
    if (!running) return;
    endAt.current = Date.now() + left * 1000;
    const tick = setInterval(() => {
      const s = Math.max(0, Math.round((endAt.current - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) {
        if (cfg.bell) chime();
        if (!cfg.autoNext) setRunning(false);
        if (phase === 'work') {
          const long = round % cfg.pomo.rounds === 0;
          setPhase(long ? 'long' : 'short');
          setLeft((long ? cfg.pomo.long : cfg.pomo.short) * 60);
        } else {
          setPhase('work');
          setRound((r) => r + 1);
          setLeft(cfg.pomo.work * 60);
        }
      }
    }, 500);
    return () => clearInterval(tick);
  }, [running, phase]); // eslint-disable-line react-hooks/exhaustive-deps
  const resetPomo = (p = cfg.pomo) => {
    setRunning(false);
    setPhase('work');
    setRound(1);
    setLeft(p.work * 60);
  };
  const total = Math.max(1, (phase === 'work' ? cfg.pomo.work : phase === 'short' ? cfg.pomo.short : cfg.pomo.long) * 60);

  // Escena
  useEffect(() => {
    if (!canvas.current || dark) return;
    return startScene(canvas.current, cfg.theme as Theme, variant);
  }, [cfg.theme, variant, dark]);
  // Sonido
  useEffect(() => {
    if (!playing || !cfg.sound) return;
    const a = startSound(sTheme, sVariant, cfg.volume);
    amb.current = a;
    return () => {
      a.stop();
      amb.current = null;
    };
  }, [playing, cfg.sound, sTheme, sVariant]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    amb.current?.setVolume(cfg.volume);
  }, [cfg.volume]);

  // Frases
  const [verse, setVerse] = useState(() => Math.floor(Math.random() * 100));
  useEffect(() => {
    const v = setInterval(() => setVerse((x) => x + 1), Math.max(1, cfg.phraseMin) * 60000);
    return () => clearInterval(v);
  }, [cfg.phraseMin]);
  // Frases de Alejandra Pizarnik (leídas de vuestro PDF), en un orden mezclado fijo
  const poet = useMemo(() => {
    const list = phrasesOf(state.library.filter((p) => p.author === PIZARNIK));
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }, [state.library]);
  const usePoet = cfg.phraseSource !== 'mias' && poet.length > 0;
  const phrases = usePoet ? poet.map((p) => p.text) : cfg.phrases.filter((p) => p.trim());

  const cardRef = useRef<HTMLDivElement>(null);
  const goto = (i: number) => {
    const dir = i > session.i ? 1 : -1;
    setSession((s) => ({ ...s, i: Math.max(0, Math.min(i, s.ids.length)) }));
    requestAnimationFrame(() => anim(cardRef.current, [{ opacity: 0, translate: `${dir * 40}px 0`, scale: 0.97 }, { opacity: 1, translate: '0 0', scale: 1 }], POP));
  };
  const next = () => goto(idx + 1);
  const act = (mark: Mark, el?: HTMLElement) => {
    if (!t) return;
    const on = toggleMark(api, state, t, mark);
    buzz(on ? [10, 40, 14] : 8);
    ui(on ? 'pick' : 'tap');
    if (on && el) sparks(el, mark === 'terminado' ? '#2fbf8a' : mark === 'programado' ? '#ff9f43' : '#3ea6ff');
    if (on && cfg.advance) setTimeout(next, 550);
  };
  const simpleDone = () => {
    if (!t) return;
    api.setStatus(t.id, t.status === 'hecha' ? 'pendiente' : 'hecha');
    if (t.status !== 'hecha') {
      celebrate('hecha', `«${t.title}»`);
      notifyDone(state, t);
      if (cfg.advance) setTimeout(next, 450);
    }
  };
  const refresh = (c = cfg) => setSession({ ids: buildQueue(state, today, c), i: 0, date: today });

  const client = t ? state.clients.find((c) => c.id === t.clientId) : undefined;
  const m = t ? marksOf(t) : undefined;
  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(left % 60).padStart(2, '0');
  const pct = 1 - left / total;

  const start = () => {
    setPlaying(true);
    setRunning(true);
  };
  const soundOn = playing && cfg.sound;

  const workRef = useRef<HTMLElement>(null);
  const themeName = dark ? 'Oscuro' : `${THEMES.find((x) => x.id === cfg.theme)?.variants[variant]}`;
  const pending = Math.max(0, ids.length - doneCount);
  const upcoming = ids.slice(idx + 1, idx + 4).map((id) => state.tasks[id]).filter(Boolean) as Task[];
  const canvaUrl = t && client ? (t.kind === 'story' ? client.canvaStories : client.canvaFeed) : undefined;
  const setTheme = (th: FTheme) => {
    ui('tab');
    buzz(6);
    setCfg({ ...cfg, theme: th });
  };
  const R = 47;
  const C = 2 * Math.PI * R;

  return (
    <div className={`focus fx th-${cfg.theme} v-${variant}`}>
      {!dark && <canvas ref={canvas} className="focus-bg" aria-hidden="true" />}
      <div className="fx-shade" aria-hidden="true" />

      <section className="fx-hero">
        <header className="fx-head">
          <div>
            <h1>Modo foco</h1>
            <p>{themeName} · {pending ? `${pending} en la cola` : 'todo listo'}</p>
          </div>
          <div className="fx-tools">
            <button className="fx-ib" onClick={() => { ui('open'); setShowCfg(true); }} aria-label="Ajustes del modo foco"><Settings2 /></button>
          </div>
        </header>

        <div className="fx-themes" role="group" aria-label="Fondo">
          {THEMES.map((x) => (
            <button key={x.id} aria-pressed={cfg.theme === x.id} onClick={() => setTheme(x.id)}>{x.label}</button>
          ))}
          <button aria-pressed={dark} onClick={() => setTheme('oscuro')}>Oscuro</button>
        </div>
        {!dark && (
          <div className="fx-variants" role="group" aria-label="Variante">
            {THEMES.find((x) => x.id === cfg.theme)!.variants.map((l, k) => (
              <button key={l} aria-pressed={variant === k} onClick={() => { ui('tap'); setCfg({ ...cfg, variants: { ...cfg.variants, [cfg.theme]: k as Variant } }); }}>{l}</button>
            ))}
          </div>
        )}

        <div className={`fx-timer${running ? ' run' : ''}`}>
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r={R} className="trk" />
            <circle cx="50" cy="50" r={R} className="bar" strokeDasharray={`${C * pct} ${C}`} transform="rotate(-90 50 50)" />
          </svg>
          <div className="fx-tt">
            <small>{phase === 'work' ? `Pomodoro ${((round - 1) % cfg.pomo.rounds) + 1} de ${cfg.pomo.rounds}` : phase === 'short' ? 'Descanso' : 'Descanso largo'}</small>
            <b>{mm}:{ss}</b>
            {t && <em>{state.posts[t.id]?.title || customTitle(t) ? pieceTitle(state, t) : isPiece(t) ? `${t.title} · ${client?.name ?? ''}` : t.title}</em>}
          </div>
        </div>

        <div className="fx-ctl">
          <button className="fx-ib" aria-label="Reiniciar" onClick={() => { ui('tap'); resetPomo(); }}><RotateCcw /></button>
          {running ? (
            <button className="fx-play" aria-label="Pausar" onClick={() => { ui('tap'); setRunning(false); }}><Pause /></button>
          ) : (
            <button className="fx-play" aria-label="Empezar" onClick={() => { ui('enter'); buzz(10); start(); }}><Play /></button>
          )}
          <button className={`fx-ib${soundOn ? ' on' : ''}`} aria-label={soundOn ? 'Silenciar' : 'Activar sonido'} onClick={() => { ui('tap'); if (soundOn) setCfg({ ...cfg, sound: false }); else { setPlaying(true); setCfg({ ...cfg, sound: true }); } }}>
            {soundOn ? <Volume2 /> : <VolumeX />}
          </button>
        </div>
        {soundOn && (
          <label className="fx-vol">
            <Volume2 />
            <input type="range" min={0} max={1} step={0.05} value={cfg.volume} onChange={(e) => setCfg((c) => ({ ...c, volume: Number(e.target.value) }))} aria-label="Volumen" />
          </label>
        )}

        {cfg.phrasesOn && phrases.length > 0 && (
          <p className="fx-verse" key={verse}>
            {phrases[verse % phrases.length].split('\n').map((l, i) => <span key={i} style={{ display: 'block' }}>{l}</span>)}
            {usePoet && <em className="fx-by">Alejandra Pizarnik</em>}
          </p>
        )}

        <button className="fx-down" onClick={() => workRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
          Lo que toca hoy
          <ChevronDown />
        </button>
      </section>

      <section className="fx-work" ref={workRef}>
        <div className={`fx-card${client ? ` has-sw sw-${client.swatch}` : ''}`} ref={cardRef}>
          {t ? (
            <>
              <div className="fx-top">
                <span>{idx + 1} de {ids.length}</span>
                <span>{doneCount} listas</span>
              </div>
              <div className="fx-tk">
                <DayBox d={publishDate(state, t)} today={today} />
                <div>
                  <b>{client?.name ?? kindLabel(t)}</b>
                  <span>{pieceType(state, t) ?? kindLabel(t)}{t.time ? ` · ${t.time}` : ''}</span>
                </div>
                <ActTag t={t} />
              </div>
              <h2 onClick={() => openTask(t.id)}>{state.posts[t.id]?.title || customTitle(t) ? pieceTitle(state, t) : isPiece(t) ? `${t.title} · ${client?.name ?? ''}` : t.title}</h2>
              {t.note && <p className="fx-note">{t.note}</p>}
              {isPiece(t) && m ? (
                <div className="fx-acts">
                  <button className="st ok" aria-pressed={m.terminado} onClick={(e) => act('terminado', e.currentTarget)}><span><Check /></span>Terminado</button>
                  <button className="st pr" aria-pressed={m.programado} onClick={(e) => act('programado', e.currentTarget)}><span><CalendarCheck /></span>Programado</button>
                  <button className="st up" aria-pressed={m.subido} onClick={(e) => act('subido', e.currentTarget)}><span><Upload /></span>Subido</button>
                </div>
              ) : (
                <div className="fx-acts one">
                  <button className="st ok" aria-pressed={t.status === 'hecha'} onClick={(e) => { if (t.status !== 'hecha') sparks(e.currentTarget, '#2fbf8a'); ui('pick'); simpleDone(); }}><span><Check /></span>{t.status === 'hecha' ? 'Hecha' : 'Hecho'}</button>
                </div>
              )}
              <div className="fx-links">
                {isPiece(t) && (
                  <button className="fx-mc" onClick={() => { ui('open'); openPublisher({ taskId: t.id, onDone: (ok) => ok && cfg.advance && setTimeout(next, 300) }); }}><Send />Programar</button>
                )}
                {isPiece(t) && (
                  canvaUrl ? (
                    <a className="fx-cv" href={canvaUrl} target="_blank" rel="noopener noreferrer"><Palette />Canva</a>
                  ) : (
                    <button className="fx-cv off" onClick={() => toast('Falta el enlace de Canva de esta marca. Pégalo en Ajustes → Clientes: plantillas y enlaces.')}><Palette />Canva</button>
                  )
                )}
                {t.kind === 'planificar' && <button className="fx-gl" onClick={() => go({ name: 'planes' })}><ExternalLink />Ir a planificar</button>}
                <button className="fx-gl" onClick={() => openTask(t.id)}>Abrir</button>
              </div>
              <div className="fx-nav">
                <button className="fx-ib" aria-label="Anterior" disabled={idx === 0} onClick={() => { ui('tap'); goto(idx - 1); }}><ChevronLeft /></button>
                {t.kind === 'story' && t.status !== 'omitida' && (
                  <button className="fx-gl" onClick={() => { api.setStatus(t.id, 'omitida'); ui('tap'); next(); }}><X />No se sube</button>
                )}
                <button className="fx-next" onClick={() => { ui('tab'); next(); }}>Siguiente<SkipForward /></button>
              </div>
            </>
          ) : (
            <div className="fx-empty">
              <h2>{ids.length ? '¡Todo hecho por ahora! ☀️' : 'No tienes nada pendiente hoy.'}</h2>
              <p>{ids.length ? `${doneCount} de ${ids.length} listas.` : 'Disfruta del ambiente o mira el calendario.'}</p>
              <div className="fx-nav center">
                {ids.length > 0 && <button className="fx-gl" onClick={() => goto(0)}><ChevronRight />Repasar desde el principio</button>}
                <button className="fx-gl" onClick={() => refresh()}><RotateCcw />Actualizar lista</button>
              </div>
            </div>
          )}
        </div>
        {upcoming.length > 0 && (
          <div className="fx-after">
            <button type="button" className="fx-after-t" aria-expanded={afterOpen} onClick={() => { ui('tap'); setAfterOpen((o) => !o); }}>
              Después: {ids.length - idx - 1} más <ChevronDown style={{ transform: afterOpen ? 'rotate(180deg)' : undefined }} />
            </button>
            {afterOpen && upcoming.map((u, k) => {
              const uc = state.clients.find((c) => c.id === u.clientId);
              return (
                <button key={u.id} onClick={() => { ui('tap'); goto(idx + 1 + k); }}>
                  <i style={{ background: uc ? `var(--dot-${uc.swatch})` : 'rgba(255,255,255,.4)' }} />
                  <span>{state.posts[u.id]?.title || customTitle(u) ? pieceTitle(state, u) : isPiece(u) ? `${u.title} · ${uc?.name ?? ''}` : u.title}</span>
                  <small>{fmtRelative(u.date, today)}</small>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {showCfg && (
        <FocusSettings
          cfg={cfg}
          onClose={(c) => {
            const queueChanged = c.overdue !== cfg.overdue || c.onlyPieces !== cfg.onlyPieces;
            const pomoChanged = JSON.stringify(c.pomo) !== JSON.stringify(cfg.pomo);
            setCfg(c);
            setShowCfg(false);
            if (pomoChanged) resetPomo(c.pomo);
            if (queueChanged) refresh(c);
          }}
        />
      )}
    </div>
  );
}

function FocusSettings({ cfg, onClose }: { cfg: Cfg; onClose: (c: Cfg) => void }) {
  const [c, setC] = useState(cfg);
  const { state } = useStore();
  const hasPoet = state.library.some((p) => p.author === PIZARNIK);
  const [phrase, setPhrase] = useState('');
  const num = (v: string, d: number, max: number) => Math.max(1, Math.min(max, Number(v) || d));
  const Toggle = ({ k, label }: { k: 'autoNext' | 'bell' | 'advance' | 'overdue' | 'onlyPieces' | 'phrasesOn'; label: string }) => (
    <label className="check-line"><input type="checkbox" checked={c[k]} onChange={(e) => setC({ ...c, [k]: e.target.checked })} /> {label}</label>
  );
  return (
    <Modal title="Ajustes del modo foco" onClose={() => onClose(c)} footer={<button className="btn primary" onClick={() => onClose(c)}>Listo</button>}>
      <div className="form">
        <div className="label">Fondo</div>
        <Seg value={c.theme} onChange={(v) => setC({ ...c, theme: v as FTheme })} options={[...THEMES.map((th) => ({ v: th.id, l: th.label })), { v: 'oscuro', l: 'Oscuro' }]} />
        <div className="label">Sonido</div>
        <Seg value={c.soundTheme} onChange={(v) => setC({ ...c, soundTheme: v as SoundPick })} options={[{ v: 'auto', l: 'Según el fondo' }, { v: 'poesia', l: 'Mar' }, { v: 'noche', l: 'Noche' }, { v: 'tormenta', l: 'Tormenta' }]} />
        <p className="muted" style={{ fontSize: 12.5, margin: 0 }}>Con el fondo «Oscuro», «Según el fondo» suena el mar.</p>
        <div className="label">Variantes</div>
        {THEMES.map((th) => (
          <Field key={th.id} label={th.label}>
            <Seg
              value={String(c.variants[th.id])}
              onChange={(v) => setC({ ...c, variants: { ...c.variants, [th.id]: Number(v) as Variant } })}
              options={th.variants.map((l, i) => ({ v: String(i), l }))}
            />
          </Field>
        ))}

        <div className="label">Pomodoro</div>
        <div className="row2">
          <Field label="Foco (min)"><input className="input" type="number" min={1} max={180} value={c.pomo.work} onChange={(e) => setC({ ...c, pomo: { ...c.pomo, work: num(e.target.value, 25, 180) } })} /></Field>
          <Field label="Descanso (min)"><input className="input" type="number" min={1} max={60} value={c.pomo.short} onChange={(e) => setC({ ...c, pomo: { ...c.pomo, short: num(e.target.value, 5, 60) } })} /></Field>
        </div>
        <div className="row2">
          <Field label="Descanso largo (min)"><input className="input" type="number" min={1} max={90} value={c.pomo.long} onChange={(e) => setC({ ...c, pomo: { ...c.pomo, long: num(e.target.value, 15, 90) } })} /></Field>
          <Field label="Rondas hasta el largo"><input className="input" type="number" min={1} max={12} value={c.pomo.rounds} onChange={(e) => setC({ ...c, pomo: { ...c.pomo, rounds: num(e.target.value, 4, 12) } })} /></Field>
        </div>
        <Toggle k="autoNext" label="Empezar solo el descanso y el siguiente foco" />
        <Toggle k="bell" label="Campana al terminar cada fase" />

        <div className="label">Tareas</div>
        <Toggle k="advance" label="Pasar a la siguiente al marcar una" />
        <Toggle k="overdue" label="Incluir las atrasadas" />
        <Toggle k="onlyPieces" label="Solo stories y posts" />

        <div className="label">Frases</div>
        <Toggle k="phrasesOn" label="Mostrar frases" />
        {c.phrasesOn && (
          <>
            <Field label="Frases de">
              <Seg value={c.phraseSource ?? 'pizarnik'} onChange={(v) => setC({ ...c, phraseSource: v })} options={[{ v: 'pizarnik', l: 'Alejandra Pizarnik' }, { v: 'mias', l: 'Las nuestras' }]} />
            </Field>
            {(c.phraseSource ?? 'pizarnik') === 'pizarnik' && (
              <p className="muted" style={{ fontSize: 12.5, margin: 0 }}>
                {hasPoet ? 'Frases completas sacadas de sus poemas.' : 'Primero subid el PDF de su poesía en Ajustes → Poesía. Mientras tanto salen las vuestras.'}
              </p>
            )}
            <Field label="Cambiar de frase cada (min)"><input className="input" type="number" min={1} max={60} value={c.phraseMin} onChange={(e) => setC({ ...c, phraseMin: num(e.target.value, 2, 60) })} /></Field>
            <div className="list">
              {c.phrases.map((p, i) => (
                <div className="trow" key={i}>
                  <div className="body" style={{ cursor: 'default' }}><div className="title" style={{ fontWeight: 500, fontStyle: 'italic' }}>{p}</div></div>
                  <button className="icon-btn ghost" aria-label="Quitar frase" onClick={() => setC({ ...c, phrases: c.phrases.filter((_, k) => k !== i) })}><Trash2 /></button>
                </div>
              ))}
            </div>
            <form style={{ display: 'flex', gap: 8 }} onSubmit={(e) => { e.preventDefault(); if (phrase.trim()) { setC({ ...c, phrases: [...c.phrases, phrase.trim()] }); setPhrase(''); } }}>
              <textarea className="textarea" style={{ minHeight: 56 }} value={phrase} onChange={(e) => setPhrase(e.target.value)} placeholder="Añade vuestras frases favoritas" />
              <button className="btn" disabled={!phrase.trim()} aria-label="Añadir frase"><Plus /></button>
            </form>
            <button className="btn sm ghost" onClick={() => setC({ ...c, phrases: DEFAULT_PHRASES })}>Volver a las frases de Sunshine</button>
          </>
        )}
        <p className="muted" style={{ fontSize: 12.5, margin: 0 }}>Se guarda en este dispositivo. En el iPhone, deja la app abierta durante el pomodoro para oír la campana.</p>
      </div>
    </Modal>
  );
}

export function useFocusCount() {
  const { state, today } = useStore();
  return useMemo(() => buildQueue(state, today, DEFAULTS).length, [state, today]);
}
