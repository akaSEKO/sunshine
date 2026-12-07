import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarCheck, Check, ChevronLeft, ChevronRight, ExternalLink, Pause, Play, RotateCcw, Settings2, SkipForward, Upload, Volume2, VolumeX, X,
} from 'lucide-react';
import { useStore } from '../store/store';
import type { Task } from '../domain/types';
import { byKind, forUser, isBatch, isDone, isPiece, itemsOf, kindLabel, overdue } from '../domain/selectors';
import { fmtRelative } from '../domain/dates';
import { chime, startScene, startSound, THEMES, type Ambience, type Theme } from '../lib/ambience';
import { marksOf, toggleMark, type Mark } from '../lib/marks';
import { openTask } from '../components/tasks';
import { CanvaButtons, openPublisher } from '../components/Publisher';
import { Field, Modal } from '../components/ui';
import { go } from '../router';

interface Pomo { work: number; short: number; long: number; rounds: number }
const PKEY = 'sunshine.foco';
const SKEY = 'sunshine.foco.sesion';

function loadCfg(): { theme: Theme; volume: number; sound: boolean; pomo: Pomo } {
  try {
    const j = JSON.parse(localStorage.getItem(PKEY) ?? '');
    if (j?.pomo) return j;
  } catch {
    /* */
  }
  return { theme: 'poesia', volume: 0.6, sound: true, pomo: { work: 25, short: 5, long: 15, rounds: 4 } };
}

const VERSES = [
  'Lo pequeño, hecho con calma, también es enorme.',
  'Una cosa cada vez, como las olas.',
  'El mar no corre y llega a todas partes.',
  'Respira; lo siguiente ya sabe esperar.',
  'Hoy basta con hacerlo bien una vez.',
  'Cada pieza que sale es una luz encendida.',
];

/** Cola de trabajo: lo mío de hoy y lo atrasado, con los lotes abiertos pieza a pieza. */
function buildQueue(state: ReturnType<typeof useStore>['state'], today: string): string[] {
  const me = state.currentUser;
  const base = [
    ...overdue(state, today),
    ...Object.values(state.tasks).filter((t) => t.date === today && forUser(t, me) && !t.block),
  ];
  const seen = new Set<string>();
  const out: Task[] = [];
  for (const t of base.sort(byKind)) {
    if (!forUser(t, me) || seen.has(t.id)) continue;
    seen.add(t.id);
    if (isBatch(t)) {
      for (const it of itemsOf(state, t)) if (it.status === 'pendiente' && it.prep !== 'programada' && !seen.has(it.id)) { seen.add(it.id); out.push(it); }
    } else if (!isDone(state, t)) out.push(t);
  }
  return out.map((t) => t.id);
}

export default function Focus() {
  const { state, api, today } = useStore();
  const [cfg, setCfg] = useState(loadCfg);
  const [showCfg, setShowCfg] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const amb = useRef<Ambience | null>(null);
  const [playing, setPlaying] = useState(false);

  // Sesión: cola fija para que no se reordene al marcar
  const [session, setSession] = useState<{ ids: string[]; i: number; date: string }>(() => {
    try {
      const s = JSON.parse(sessionStorage.getItem(SKEY) ?? '');
      if (s?.date === today && Array.isArray(s.ids)) return s;
    } catch {
      /* */
    }
    return { ids: buildQueue(state, today), i: 0, date: today };
  });
  useEffect(() => sessionStorage.setItem(SKEY, JSON.stringify(session)), [session]);
  useEffect(() => localStorage.setItem(PKEY, JSON.stringify(cfg)), [cfg]);

  const ids = session.ids.filter((id) => state.tasks[id]);
  const idx = Math.min(session.i, Math.max(0, ids.length - 1));
  const t = ids.length && session.i < ids.length ? state.tasks[ids[idx]] : undefined;
  const doneCount = ids.filter((id) => { const x = state.tasks[id]; return x && (isPiece(x) ? marksOf(x).programado || marksOf(x).subido || x.status === 'omitida' : isDone(state, x)); }).length;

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
        chime();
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
  const resetPomo = () => {
    setRunning(false);
    setPhase('work');
    setRound(1);
    setLeft(cfg.pomo.work * 60);
  };
  const total = (phase === 'work' ? cfg.pomo.work : phase === 'short' ? cfg.pomo.short : cfg.pomo.long) * 60;

  // Escena
  useEffect(() => {
    if (!canvas.current) return;
    return startScene(canvas.current, cfg.theme);
  }, [cfg.theme]);
  // Sonido
  useEffect(() => {
    if (!playing || !cfg.sound) return;
    const a = startSound(cfg.theme, cfg.volume);
    amb.current = a;
    return () => {
      a.stop();
      amb.current = null;
    };
  }, [playing, cfg.sound, cfg.theme]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => amb.current?.setVolume(cfg.volume), [cfg.volume]);
  useEffect(() => () => amb.current?.stop(), []);

  const [verse, setVerse] = useState(0);
  useEffect(() => {
    const v = setInterval(() => setVerse((x) => x + 1), 90000);
    return () => clearInterval(v);
  }, []);

  const goto = (i: number) => setSession((s) => ({ ...s, i: Math.max(0, Math.min(i, s.ids.length)) }));
  const next = () => goto(idx + 1);
  const act = (mark: Mark) => {
    if (!t) return;
    const on = toggleMark(api, state, t, mark);
    if (on) setTimeout(next, 450);
  };
  const simpleDone = () => {
    if (!t) return;
    api.setStatus(t.id, 'hecha');
    setTimeout(next, 450);
  };
  const refresh = () => setSession({ ids: buildQueue(state, today), i: 0, date: today });

  const client = t ? state.clients.find((c) => c.id === t.clientId) : undefined;
  const m = t ? marksOf(t) : undefined;
  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(left % 60).padStart(2, '0');
  const pct = 1 - left / total;

  const start = () => {
    setPlaying(true);
    setRunning(true);
  };

  return (
    <div className={`focus th-${cfg.theme}`}>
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
          <button className="fbtn icon" aria-label="Reiniciar" onClick={resetPomo}><RotateCcw /></button>
          <button className="fbtn icon" aria-label={playing && cfg.sound ? 'Silenciar' : 'Sonido'} onClick={() => (playing && cfg.sound ? setCfg({ ...cfg, sound: false }) : (setPlaying(true), setCfg({ ...cfg, sound: true })))}>
            {playing && cfg.sound ? <Volume2 /> : <VolumeX />}
          </button>
          {playing && cfg.sound && (
            <input className="vol" type="range" min={0} max={1} step={0.05} value={cfg.volume} onChange={(e) => setCfg({ ...cfg, volume: Number(e.target.value) })} aria-label="Volumen" />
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
              <h2 onClick={() => openTask(t.id)}>{state.posts[t.id]?.title || (isPiece(t) ? `${t.title} · ${client?.name ?? ''}` : t.title)}</h2>
              {t.note && <p className="fc-note">{t.note}</p>}
              {isPiece(t) && m ? (
                <div className="fc-actions">
                  <button aria-pressed={m.terminado} onClick={() => act('terminado')}><Check />Terminado</button>
                  <button aria-pressed={m.programado} onClick={() => act('programado')}><CalendarCheck />Programado</button>
                  <button aria-pressed={m.subido} onClick={() => act('subido')}><Upload />Subido</button>
                </div>
              ) : (
                <div className="fc-actions">
                  <button aria-pressed={t.status === 'hecha'} onClick={simpleDone}><Check />Hecha</button>
                </div>
              )}
              <div className="fc-links">
                {isPiece(t) && (
                  <button className="fbtn" onClick={() => openPublisher({ taskId: t.id, onDone: (ok) => ok && setTimeout(next, 300) })}><CalendarCheck />Programar en Metricool</button>
                )}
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
                <button className="fbtn" onClick={refresh}><RotateCcw />Actualizar lista</button>
              </div>
            </div>
          )}
        </div>
        {cfg.theme === 'poesia' && <p className="verse">{VERSES[verse % VERSES.length]}</p>}
      </div>

      {showCfg && (
        <Modal title="Modo foco" onClose={() => setShowCfg(false)} footer={<button className="btn primary" onClick={() => { setShowCfg(false); resetPomo(); }}>Listo</button>}>
          <div className="form">
            <div className="row2">
              <Field label="Foco (min)"><input className="input" type="number" min={5} max={120} value={cfg.pomo.work} onChange={(e) => setCfg({ ...cfg, pomo: { ...cfg.pomo, work: Number(e.target.value) || 25 } })} /></Field>
              <Field label="Descanso (min)"><input className="input" type="number" min={1} max={60} value={cfg.pomo.short} onChange={(e) => setCfg({ ...cfg, pomo: { ...cfg.pomo, short: Number(e.target.value) || 5 } })} /></Field>
            </div>
            <div className="row2">
              <Field label="Descanso largo (min)"><input className="input" type="number" min={1} max={90} value={cfg.pomo.long} onChange={(e) => setCfg({ ...cfg, pomo: { ...cfg.pomo, long: Number(e.target.value) || 15 } })} /></Field>
              <Field label="Rondas hasta el largo"><input className="input" type="number" min={1} max={10} value={cfg.pomo.rounds} onChange={(e) => setCfg({ ...cfg, pomo: { ...cfg.pomo, rounds: Number(e.target.value) || 4 } })} /></Field>
            </div>
            <p className="muted" style={{ fontSize: 12.5, margin: 0 }}>Se guarda en este dispositivo. En el iPhone, deja la app abierta durante el pomodoro para oír la campana.</p>
          </div>
        </Modal>
      )}
    </div>
  );
}

export function useFocusCount() {
  const { state, today } = useStore();
  return useMemo(() => buildQueue(state, today).length, [state, today]);
}
