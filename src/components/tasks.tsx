import { useRef, useState } from 'react';
import { CalendarCheck, Check, ChevronRight, Clock, Palette, Send, X, Star, Upload } from 'lucide-react';
import { openPublisher } from './Publisher';
import { celebrate } from '../lib/celebrate';
import { pieceTitle } from '../domain/plans';
import type { Task } from '../domain/types';
import { useStore } from '../store/store';
import { ACT_LABEL, actionOf, batchProgress, claimOf, customTitle, isBatch, isDone, isPiece, itemsOf, kindLabel, pieceState, pieceType } from '../domain/selectors';
import { fmtRelative, fmtShort, type ISODate } from '../domain/dates';
import { Avatar, ClientChip, toast } from './ui';
import { NoteBadges } from './Notes';
import { MARK_LABEL, markMany, marksOf, nextMark, notifyDone, toggleMark, type Mark } from '../lib/marks';
import { RowActions } from './RowMenu';
import { anim, POP, sparks } from '../lib/motion';
import { ui } from '../lib/uisound';

let openFn: ((id: string) => void) | null = null;
export const openTask = (id: string) => openFn?.(id);
export const registerTaskOpener = (fn: ((id: string) => void) | null) => {
  openFn = fn;
};

export function timeLabel(t: Task): string | null {
  if (!t.time) return null;
  return `${t.timeMode === 'antes' ? 'antes de las' : t.timeMode === 'desde' ? 'desde las' : 'a las'} ${t.time}`;
}

export function PiecePill({ t, today }: { t: Task; today: ISODate }) {
  const st = pieceState(t);
  if (st === 'omitida') return <span className="pill mute">Quitada</span>;
  if (st === 'subida') return <span className="pill ok"><Check />Subida</span>;
  if (st === 'programada') return <span className="pill ok"><CalendarCheck />Programada</span>;
  if (st === 'sin-programar') return <span className="pill warn">Terminado · sin programar</span>;
  if (t.date < today) return <span className="pill bad">{t.kind === 'story' ? 'No subida' : 'Atrasado'}</span>;
  if (t.date === today) return <span className="pill bad">Sin crear</span>;
  return <span className="pill mute">Por crear</span>;
}

export function PieceActions({ t, compact }: { t: Task; today?: ISODate; compact?: boolean }) {
  const { api, state } = useStore();
  const m = marksOf(t);
  const st = pieceState(t);
  const flip = (mark: Mark) => toggleMark(api, state, t, mark);
  const omit = () => {
    if (st === 'omitida') return api.setStatus(t.id, 'pendiente');
    api.setStatus(t.id, 'omitida');
    toast(
      t.prep === 'programada' ? 'Quitada. Recuerda quitarla también de Metricool.' : 'Story quitada: ese día no se sube.',
      () => api.setStatus(t.id, 'pendiente'),
    );
  };
  return (
    <div className={`pact${compact ? ' compact' : ''}`}>
      <button aria-pressed={m.terminado} title="Terminado" aria-label="Terminado" onClick={() => flip('terminado')}><Check /></button>
      <button aria-pressed={m.programado} title="Programado" aria-label="Programado" onClick={() => flip('programado')}><CalendarCheck /></button>
      <button aria-pressed={m.subido} title="Subido" aria-label="Subido" onClick={() => flip('subido')}><Upload /></button>
      {t.kind === 'story' && (
        <button className="x" aria-pressed={st === 'omitida'} title={st === 'omitida' ? 'Volver a poner' : 'Ese día no se sube'} aria-label={st === 'omitida' ? 'Volver a poner' : 'No se sube'} onClick={omit}>
          <X />
        </button>
      )}
      {st !== 'omitida' && !m.subido && <CanvaQuick t={t} />}
      {st !== 'omitida' && !m.subido && (
        <button className="mc" title="Programar en Metricool" aria-label="Programar en Metricool" onClick={() => openPublisher({ taskId: t.id })}><Send /></button>
      )}
    </div>
  );
}

/** Acceso rápido a Canva: posts → «Feed <marca>», stories → «Historias <marca>». */
export function CanvaQuick({ t }: { t: Task }) {
  const { state } = useStore();
  const c = state.clients.find((x) => x.id === t.clientId);
  if (!c) return null;
  const story = t.kind === 'story';
  const url = story ? c.canvaStories : c.canvaFeed;
  const name = `${story ? 'Historias' : 'Feed'} ${c.name}`;
  if (!url)
    return (
      <button className="cv off" title={`Falta el enlace de «${name}»`} aria-label={`Canva: falta el enlace de ${name}`}
        onClick={() => toast(`Falta el enlace de «${name}». Pégalo en Ajustes → Clientes: plantillas y enlaces.`)}>
        <Palette />
      </button>
    );
  return (
    <a className="cv" href={url} target="_blank" rel="noopener noreferrer" title={`Abrir «${name}» en Canva`} aria-label={`Abrir ${name} en Canva`}>
      <Palette />
    </a>
  );
}

/** Fila que se puede deslizar en el móvil: derecha = siguiente estado / hecha; izquierda = quitar (stories). */
export function Swipe({ children, onRight, onLeft, rightLabel, leftLabel, className }: {
  children: React.ReactNode; onRight?: () => void; onLeft?: () => void; rightLabel?: string; leftLabel?: string; className?: string;
}) {
  const [dx, setDx] = useState(0);
  const start = useRef<{ x: number; y: number; lock?: 'h' | 'v' } | null>(null);
  const TH = 72;
  const onDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse') return;
    start.current = { x: e.clientX, y: e.clientY };
  };
  const onMove = (e: React.PointerEvent) => {
    const s0 = start.current;
    if (!s0) return;
    const ddx = e.clientX - s0.x;
    const ddy = e.clientY - s0.y;
    if (!s0.lock) {
      if (Math.abs(ddx) < 8 && Math.abs(ddy) < 8) return;
      s0.lock = Math.abs(ddx) > Math.abs(ddy) * 1.3 ? 'h' : 'v';
    }
    if (s0.lock !== 'h') return;
    let v = ddx;
    if (v > 0 && !onRight) v = 0;
    if (v < 0 && !onLeft) v = 0;
    setDx(Math.max(-140, Math.min(140, v)));
  };
  const onUp = () => {
    const was = start.current?.lock === 'h';
    start.current = null;
    if (was) {
      if (dx > TH) {
        onRight?.();
        navigator.vibrate?.(8);
      } else if (dx < -TH) {
        onLeft?.();
        navigator.vibrate?.(8);
      }
    }
    setDx(0);
  };
  return (
    <div className={`swipe ${className ?? ''}`}>
      {dx > 0 && <div className={`swipe-bg right${dx > TH ? ' on' : ''}`}><Check />{rightLabel}</div>}
      {dx < 0 && <div className={`swipe-bg left${dx < -TH ? ' on' : ''}`}>{leftLabel}<X /></div>}
      <div
        className="swipe-fg"
        style={{ transform: dx ? `translateX(${dx}px)` : undefined, transition: dx ? 'none' : undefined }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        {children}
      </div>
    </div>
  );
}

/** Clase de color de la marca para la fila (como en «Hoy se sube»). */
export function useTint(t: Task, on = true): string {
  const { state } = useStore();
  if (!on) return '';
  const c = state.clients.find((x) => x.id === t.clientId);
  return c ? ` tinted sw-${c.swatch}` : '';
}

export function usePieceSwipe(t: Task) {
  const { api, state, today } = useStore();
  const nm = nextMark(t, today);
  return {
    onRight: nm ? () => toggleMark(api, state, t, nm) : undefined,
    rightLabel: nm ? MARK_LABEL[nm] : undefined,
    onLeft: t.kind === 'story' && t.status !== 'omitida' ? () => {
      api.setStatus(t.id, 'omitida');
      toast('Story quitada: ese día no se sube.', () => api.setStatus(t.id, 'pendiente'));
    } : undefined,
    leftLabel: 'No se sube',
  };
}

/** Etiqueta de color con lo que hay que hacer: Crear, Subir, Programar… */
export function ActTag({ t }: { t: Pick<Task, 'kind' | 'action'> }) {
  const v = actionOf(t);
  return v ? <span className={`act act-${v}`}>{ACT_LABEL[v]}</span> : null;
}

function Meta({ t, today, showClient = true, showDate, hideKind }: { t: Task; today: ISODate; showClient?: boolean; showDate?: boolean; hideKind?: boolean }) {
  const { state } = useStore();
  const client = state.clients.find((c) => c.id === t.clientId);
  const project = state.projects.find((p) => p.id === t.projectId);
  const tl = timeLabel(t);
  const late = t.date < today && !isDone(state, t);
  const ptype = pieceType(state, t);
  const claim = claimOf(state, isPiece(t) ? t.id : t.items?.length === 1 ? t.items[0] : undefined);
  return (
    <div className="meta">
      {showClient && client && <ClientChip client={client} />}
      {ptype && <span className={`ktype k-${ptype.toLowerCase()}`}>{ptype}</span>}
      {!ptype && !hideKind && <span className="tag">{kindLabel(t)}</span>}
      <ActTag t={t} />
      {claim && <span className={`claim ${claim.by}`} title="Lo tiene cogido">✋ {claim.by === 'jenni' ? 'Jenni' : 'Sergio'}</span>}
      {project && <span className={`chip sw-${project.swatch}`}>{project.name}</span>}
      {tl && <span className="tag"><Clock />{tl}</span>}
      {t.priority && <span className="pill prio"><Star />Prioridad</span>}
      {late && !isPiece(t) && <span className="pill bad">Atrasada · {fmtShort(t.date)}</span>}
      {showDate && !late && <span className="tag">{fmtRelative(t.date, today)}</span>}
      <NoteBadges t={t} />
    </div>
  );
}

export function PieceRow({ t, showClient = true, showDate }: { t: Task; showClient?: boolean; showDate?: boolean }) {
  const { today, state } = useStore();
  const st = pieceState(t);
  const sw = usePieceSwipe(t);
  const tint = useTint(t, showClient);
  return (
    <Swipe {...sw}>
    <div className={`trow${st === 'omitida' ? ' is-omit' : ''}${tint}`}>
      <div className="body" onClick={() => openTask(t.id)}>
        <div className="title">
          {showDate ? `${fmtShort(t.date)} · ` : ''}
          {pieceTitle(state, t)}
        </div>
        <div className="meta">
          {showClient && <Meta t={t} today={today} />}
          {!showClient && pieceType(state, t) && <span className={`ktype k-${pieceType(state, t)!.toLowerCase()}`}>{pieceType(state, t)}</span>}
          {!showClient && <ActTag t={t} />}
          {!showClient && timeLabel(t) && <span className="tag"><Clock />{timeLabel(t)}</span>}
          {!showClient && t.priority && <span className="pill prio"><Star />Prioridad</span>}
          <PiecePill t={t} today={today} />
          {!showClient && <NoteBadges t={t} />}
        </div>
      </div>
      <RowActions t={t} />
    </div>
    </Swipe>
  );
}

function Ring({ done, total }: { done: number; total: number }) {
  const p = total ? done / total : 1;
  const c = 2 * Math.PI * 10;
  return (
    <svg viewBox="0 0 26 26" aria-hidden="true">
      <circle cx="13" cy="13" r="10" fill="none" stroke="var(--line-2)" strokeWidth="2.4" />
      <circle cx="13" cy="13" r="10" fill="none" stroke="var(--ink)" strokeWidth="2.4" strokeDasharray={`${c * p} ${c}`} transform="rotate(-90 13 13)" strokeLinecap="round" />
      {p === 1 && <path d="M8.5 13.2l3 3 6-6.4" fill="none" stroke="var(--ink)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}

export function BatchRow({ t, showClient = true, defaultOpen = false }: { t: Task; showClient?: boolean; defaultOpen?: boolean }) {
  const { state, api, today } = useStore();
  const [open, setOpen] = useState(defaultOpen);
  const items = itemsOf(state, t);
  const p = batchProgress(state, t);
  const single = !t.scope && items.length === 1;
  const tint = useTint(t, showClient);
  const done = p.total === 0 || p.done === p.total;

  if (single) {
    const it = items[0];
    return (
      <SingleCreate it={it} done={done} t={t} showClient={showClient} />
    );
  }

  return (
    <>
      <div className={`trow${done ? ' is-done' : ''}${tint}`}>
        <button className="check ring" onClick={() => setOpen(!open)} aria-label={`${p.done} de ${p.total} hechas`} title={`${p.done}/${p.total}`}>
          <Ring done={p.done} total={p.total} />
        </button>
        <div className="body" onClick={() => setOpen(!open)}>
          <div className="title">{t.title}</div>
          <div className="meta">
            <Meta t={t} today={today} showClient={showClient} />
            <span className="tag">{p.done}/{p.total} hechas · {p.programmed} programadas</span>
          </div>
        </div>
        <button className="icon-btn ghost" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Ver stories del lote">
          <ChevronRight className={`chev${open ? ' open' : ''}`} />
        </button>
      </div>
      {open && (
        <div className="batch-items">
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', padding: '6px 0' }}>
            <button className="btn sm" onClick={() => markMany(api, state, items.filter((x) => x.status === 'pendiente'), 'terminado')}><Check />Todas terminadas</button>
            <button className="btn sm" onClick={() => markMany(api, state, items.filter((x) => x.status === 'pendiente'), 'programado')}><CalendarCheck />Todas programadas</button>
            <button className="btn sm ghost" onClick={() => openTask(t.id)}>Editar tarea</button>
          </div>
          {items.length === 0 && <div className="empty">No quedan stories en este lote.</div>}
          {items.map((it) => (
            <BatchItem key={it.id} t={it} />
          ))}
        </div>
      )}
    </>
  );
}

function SingleCreate({ it, t, done, showClient }: { it: Task; t: Task; done: boolean; showClient: boolean }) {
  const { today, state } = useStore();
  const sw = usePieceSwipe(it);
  const tint = useTint(t, showClient);
  return (
    <Swipe {...sw}>
      <div className={`trow${done ? ' is-done' : ''}${tint}`}>
        <div className="body" onClick={() => openTask(t.id)}>
          <div className="title">{customTitle(t) ?? (customTitle(it) ? `Crear «${customTitle(it)}»` : null) ?? (t.kind === 'story' ? (state.posts[it.id]?.title ? `Crear historia «${state.posts[it.id].title}»` : `Crear ${it.title !== 'Story' ? it.title.toLowerCase() : 'story'}`) : state.posts[it.id]?.title ? `Crear ${(state.posts[it.id].format || 'post').toLowerCase()} «${state.posts[it.id].title}»` : 'Crear post')} · se sube {fmtRelative(it.date, today)}</div>
          <Meta t={t} today={today} showClient={showClient} hideKind />
        </div>
        <RowActions t={it} />
      </div>
    </Swipe>
  );
}

function BatchItem({ t }: { t: Task }) {
  const { state } = useStore();
  const st = pieceState(t);
  const sw = usePieceSwipe(t);
  return (
    <Swipe {...sw}>
    <div className={`trow${st === 'omitida' ? ' is-omit' : ''}`}>
      <div className="body" onClick={() => openTask(t.id)}>
        <div className="title">{fmtShort(t.date)} · {pieceTitle(state, t)}</div>
        <div className="meta">
          <ActTag t={t} />
          {t.priority && <span className="pill prio"><Star />Prioridad</span>}
          {timeLabel(t) && <span className="tag"><Clock />{timeLabel(t)}</span>}
          <NoteBadges t={t} />
        </div>
      </div>
      <RowActions t={t} />
    </div>
    </Swipe>
  );
}

export function SimpleRow({ t, showClient = true, showDate }: { t: Task; showClient?: boolean; showDate?: boolean }) {
  const { api, today, state } = useStore();
  const done = t.status === 'hecha';
  const tint = useTint(t, showClient);
  const btn = useRef<HTMLButtonElement>(null);
  const toggleDone = () => {
    api.setStatus(t.id, done ? 'pendiente' : 'hecha');
    ui(done ? 'tap' : 'pick');
    anim(btn.current, [{ scale: 0.5 }, { scale: 1 }], POP);
    if (!done) {
      sparks(btn.current, '#2fbf8a');
      celebrate('hecha', `«${t.title}»`);
      notifyDone(state, t);
    }
  };
  return (
    <Swipe onRight={toggleDone} rightLabel={done ? 'Pendiente' : 'Hecha'}>
    <div className={`trow${done ? ' is-done' : ''}${tint}`}>
      <div className="body" onClick={() => openTask(t.id)}>
        <div className="title">{t.title}</div>
        <div className="meta">
          <Meta t={t} today={today} showClient={showClient} showDate={showDate} />
          {t.note && t.block && <span className="tag">{t.note}</span>}
        </div>
      </div>
      <Avatar who={t.assignee} size="xs" />
      <button ref={btn} className="rb st" data-l={done ? 'terminado' : ''} aria-pressed={done} aria-label={done ? 'Marcar como pendiente' : 'Marcar como hecha'} onClick={toggleDone}>
        {done && <Check />}
      </button>
    </div>
    </Swipe>
  );
}

export function TaskRow({ t, showClient = true, showDate }: { t: Task; showClient?: boolean; showDate?: boolean }) {
  if (isPiece(t)) return <PieceRow t={t} showClient={showClient} showDate={showDate} />;
  if (isBatch(t)) return <BatchRow t={t} showClient={showClient} />;
  return <SimpleRow t={t} showClient={showClient} showDate={showDate} />;
}
