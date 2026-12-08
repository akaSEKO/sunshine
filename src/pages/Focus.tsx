import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarCheck, Check, ChevronLeft, ChevronRight, ExternalLink, Pause, Play, Plus, RotateCcw, Send, Settings2, SkipForward, Trash2, Upload, Volume2, VolumeX, X,
} from 'lucide-react';
import { useStore } from '../store/store';
import type { Task } from '../domain/types';
import { byKind, forUser, isBatch, isDone, isPiece, itemsOf, kindLabel, overdue } from '../domain/selectors';
import { fmtRelative } from '../domain/dates';
import { chime, startScene, startSound, THEMES, type Ambience, type Theme, type Variant } from '../lib/ambience';
import { marksOf, toggleMark, type Mark } from '../lib/marks';
import { celebrate } from '../lib/celebrate';
import { pieceTitle } from '../domain/plans';
import { openTask } from '../components/tasks';
import { CanvaButtons, openPublisher } from '../components/Publisher';
import { Field, Modal, Seg } from '../components/ui';
import { go } from '../router';

interface Pomo { work: number; short: number; long: number; rounds: number }
interface Cfg {
  theme: Theme;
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
  theme: 'poesia', variants: { poesia: 0, noche: 0, tormenta: 0 }, volume: 0.6, sound: true,
  pomo: { work: 25, short: 5, long: 15, rounds: 4 }, autoNext: false, bell: true, advance: true, overdue: true, onlyPieces: false,
  phrasesOn: true, phraseMin: 2, phrases: DEFAULT_PHRASES,
};

function loadCfg(): Cfg {
  try {
    const j = JSON.parse(localStorage.getItem(PKEY) ?? '');
    if (j?.pomo) {
      const theme = j.theme === 'concentracion' ? 'tormenta' : j.theme;
      return { ...DEFAULTS, ...j, theme: THEMES.some((t) => t.id === theme) ? theme : 'poesia', variants: { ...DEFAULTS.variants, ...(j.variants ?? {}) } };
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
    } else if (!isDone(state, t)) out.push(t);
  }
  return out.filter((t) => !cfg.onlyPieces || isPiece(t)).map((t) => t.id);
}

export default function Focus() {
  const { state, api, today } = useStore();
  const [cfg, setCfg] = useState(loadCfg);
  const [showCfg, setShowCfg] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const amb = useRef<Ambience | null>(null);
  const [playing, setPlaying] = useState(false);
  const variant = cfg.variants[cfg.theme] ?? 0;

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
    if (!canvas.current) return;
    return startScene(canvas.current, cfg.theme, variant);
  }, [cfg.theme, variant]);
  // Sonido
  useEffect(() => {
    if (!playing || !cfg.sound) return;
    const a = startSound(cfg.theme, variant, cfg.volume);
    amb.current = a;
    return () => {
      a.stop();
      amb.current = null;
    };
  }, [playing, cfg.sound, cfg.theme, variant]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    amb.current?.setVolume(cfg.volume);
  }, [cfg.volume]);

  // Frases
  const [verse, setVerse] = useState(() => Math.floor(Math.random() * 100));
  useEffect(() => {
    const v = setInterval(() => setVerse((x) => x + 1), Math.max(1, cfg.phraseMin) * 60000);
    return () => clearInterval(v);
  }, [cfg.phraseMin]);
  const phrases = cfg.phrases.filter((p) => p.trim());

  const goto = (i: number) => setSession((s) => ({ ...s, i: Math.max(0, Math.min(i, s.ids.length)) }));
  const next = () => goto(idx + 1);
  const act = (mark: Mark) => {
    if (!t) return;
    const on = toggleMark(api, state, t, mark);
    if (on && cfg.advance) setTimeout(next, 450);
  };
  const simpleDone = () => {
    if (!t) return;
    api.setStatus(t.id, t.status === 'hecha' ? 'pendiente' : 'hecha');
    if (t.status !== 'hecha') {
      celebrate('hecha', `«${t.title}»`);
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

  return (
    <div className={`focus th-${cfg.theme} v-${variant}`}>
      <canvas ref={canvas} className="focus-bg" aria-hidden="true" />
      <div className="focus-top">
        <button className="fbtn" onClick={() => go({ name: 'tareas', user: state.currentUser })} aria-label="Salir del modo foco"><ChevronLeft />Salir</button>
        <div className="focus-themes" role="group" aria-label="Ambiente">
          {THEMES.map((x) => (
            <button key={x.id} aria-pressed={cfg.theme === x.id} onClick={() => setCfg({ ...cfg, theme: x.id })}>{x.label}</button>
          ))}
        </div>
        <button className="fbtn icon" onClick={() => setShowCfg(true)} aria-label="Ajustes del modo foco"><Settings2 /></button>
      </div>

      <div className="focus-center">
        <div className="pomo">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="54" className="trk" />
            <circle cx="60" cy="60" r="54" className="bar" strokeDasharray={`${2 * Math.PI * 54 * pct} ${2 * Math.PI * 54}`} transform="rotate(-90 60 60)" />
          </svg>
          <div className="pomo-t">
            <b>{mm}:{ss}</b>
            <small>{phase === 'work' ? `Foco · ${((round - 1) % cfg.pomo.rounds) + 1}/${cfg.pomo.rounds}` : phase === 'short' ? 'Descanso' : 'Descanso largo'}</small>
          </div>
        </div>
        <div className="pomo-ctl">
          {running ? (
            <button className="fbtn icon" aria-label="Pausar" onClick={() => setRunning(false)}><Pause /></button>
          ) : (
            <button className="fbtn icon primary" aria-label="Empezar" onClick={start}><Play /></button>
          )}
          <button className="fbtn icon" aria-label="Reiniciar" onClick={() => resetPomo()}><RotateCcw /></button>
          <button className="fbtn icon" aria-label={soundOn ? 'Silenciar' : 'Activar sonido'} onClick={() => (soundOn ? setCfg({ ...cfg, sound: false }) : (setPlaying(true), setCfg({ ...cfg, sound: true })))}>
            {soundOn ? <Volume2 /> : <VolumeX />}
          </button>
          {soundOn && (
            <input className="vol" type="range" min={0} max={1} step={0.05} value={cfg.volume} onChange={(e) => setCfg((c) => ({ ...c, volume: Number(e.target.value) }))} aria-label="Volumen" />
          )}
        </div>

        <div className="focus-card">
          {t ? (
            <>
              <div className="fc-top">
                <span>{idx + 1} de {ids.length}</span>
                <span>{doneCount} listas</span>
              </div>
              <div className="fc-meta">
                {client && <span className={`chip sw-${client.swatch}`}>{client.name}</span>}
                <span className="tag">{kindLabel(t)}</span>
                <span className="tag">{fmtRelative(t.date, today)}{t.time ? ` · ${t.time}` : ''}</span>
              </div>
              <h2 onClick={() => openTask(t.id)}>{state.posts[t.id]?.title ? pieceTitle(state, t) : isPiece(t) ? `${t.title} · ${client?.name ?? ''}` : t.title}</h2>
              {t.note && <p className="fc-note">{t.note}</p>}
              {isPiece(t) && m ? (
                <div className="fc-actions">
                  <button aria-pressed={m.terminado} onClick={() => act('terminado')}><Check />Terminado</button>
                  <button aria-pressed={m.programado} onClick={() => act('programado')}><CalendarCheck />Programado</button>
                  <button aria-pressed={m.subido} onClick={() => act('subido')}><Upload />Subido</button>
                  <button className="mc" onClick={() => openPublisher({ taskId: t.id, onDone: (ok) => ok && cfg.advance && setTimeout(next, 300) })}><Send />Programar</button>
                </div>
              ) : (
                <div className="fc-actions">
                  <button aria-pressed={t.status === 'hecha'} onClick={simpleDone}><Check />Hecha</button>
                </div>
              )}
              <div className="fc-links">
                {t.kind === 'planificar' && <button className="fbtn" onClick={() => go({ name: 'clientes' })}><ExternalLink />Ir a planificar</button>}
                {isPiece(t) && <CanvaButtons client={client} only={t.kind === 'story' ? 'stories' : 'feed'} />}
                <button className="fbtn" onClick={() => openTask(t.id)}>Abrir</button>
              </div>
              <div className="fc-nav">
                <button className="fbtn icon" aria-label="Anterior" disabled={idx === 0} onClick={() => goto(idx - 1)}><ChevronLeft /></button>
                {t.kind === 'story' && t.status !== 'omitida' && (
                  <button className="fbtn" onClick={() => { api.setStatus(t.id, 'omitida'); next(); }}><X />No se sube</button>
                )}
                <button className="fbtn" onClick={next}><SkipForward />Siguiente</button>
              </div>
            </>
          ) : (
            <div className="fc-empty">
              <h2>{ids.length ? '¡Todo hecho por ahora! ☀️' : 'No tienes nada pendiente hoy.'}</h2>
              <p>{ids.length ? `${doneCount} de ${ids.length} listas.` : 'Disfruta del ambiente o mira el calendario.'}</p>
              <div className="fc-nav">
                {ids.length > 0 && <button className="fbtn" onClick={() => goto(0)}><ChevronRight />Repasar desde el principio</button>}
                <button className="fbtn" onClick={() => refresh()}><RotateCcw />Actualizar lista</button>
              </div>
            </div>
          )}
        </div>
        {cfg.phrasesOn && phrases.length > 0 && <p className="verse">{phrases[verse % phrases.length]}</p>}
      </div>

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
  const [phrase, setPhrase] = useState('');
  const num = (v: string, d: number, max: number) => Math.max(1, Math.min(max, Number(v) || d));
  const Toggle = ({ k, label }: { k: 'autoNext' | 'bell' | 'advance' | 'overdue' | 'onlyPieces' | 'phrasesOn'; label: string }) => (
    <label className="check-line"><input type="checkbox" checked={c[k]} onChange={(e) => setC({ ...c, [k]: e.target.checked })} /> {label}</label>
  );
  return (
    <Modal title="Ajustes del modo foco" onClose={() => onClose(c)} footer={<button className="btn primary" onClick={() => onClose(c)}>Listo</button>}>
      <div className="form">
        <div className="label">Ambientes</div>
        {THEMES.map((th) => (
          <Field key={th.id} label={th.label}>
            <Seg
              value={String(c.variants[th.id])}
              onChange={(v) => setC({ ...c, theme: th.id, variants: { ...c.variants, [th.id]: Number(v) as Variant } })}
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
