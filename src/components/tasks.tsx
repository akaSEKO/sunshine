import { useState } from 'react';
import { CalendarCheck, Check, ChevronRight, Clock, X, Star, Upload } from 'lucide-react';
import type { Task } from '../domain/types';
import { useStore } from '../store/store';
import { batchProgress, isBatch, isDone, isPiece, itemsOf, kindLabel, pieceState } from '../domain/selectors';
import { fmtRelative, fmtShort, type ISODate } from '../domain/dates';
import { Avatar, ClientChip, toast } from './ui';
import { NoteBadges } from './Notes';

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
  if (st === 'sin-programar') return <span className="pill warn">Falta programar</span>;
  if (t.date < today) return <span className="pill bad">{t.kind === 'story' ? 'No subida' : 'Atrasado'}</span>;
  if (t.date === today) return <span className="pill bad">Sin crear</span>;
  return <span className="pill mute">Por crear</span>;
}

export function PieceActions({ t, today }: { t: Task; today: ISODate }) {
  const { api } = useStore();
  const st = pieceState(t);
  const onDay = t.date <= today;
  const omit = () => {
    if (st === 'omitida') return api.setStatus(t.id, 'pendiente');
    api.setStatus(t.id, 'omitida');
    toast(
      t.prep === 'programada' ? 'Quitada. Recuerda quitarla también de Metricool.' : 'Story quitada: hoy no se sube.',
      () => api.setStatus(t.id, 'pendiente'),
    );
  };
  return (
    <div className="pact">
      {onDay ? (
        <button aria-pressed={st === 'subida'} title="Subida" onClick={() => api.setStatus(t.id, st === 'subida' ? 'pendiente' : 'hecha')}>
          <Upload /><span className="lb">Subida</span>
        </button>
      ) : (
        <button aria-pressed={st === 'sin-programar'} title="Hecha (sin programar)" onClick={() => api.setPrep(t.id, t.prep === 'hecha' ? 'pendiente' : 'hecha')}>
          <Check /><span className="lb">Hecha</span>
        </button>
      )}
      <button
        aria-pressed={st === 'programada'}
        title="Hecha y programada en Metricool"
        onClick={() => api.setPrep(t.id, t.prep === 'programada' ? (onDay ? 'pendiente' : 'hecha') : 'programada')}
      >
        <CalendarCheck /><span className="lb">Programada</span>
      </button>
      {t.kind === 'story' && (
        <button className="x" aria-pressed={st === 'omitida'} title={st === 'omitida' ? 'Volver a poner' : 'Hoy no se sube'} onClick={omit}>
          <X />
        </button>
      )}
    </div>
  );
}

function Meta({ t, today, showClient = true, showDate }: { t: Task; today: ISODate; showClient?: boolean; showDate?: boolean }) {
  const { state } = useStore();
  const client = state.clients.find((c) => c.id === t.clientId);
  const project = state.projects.find((p) => p.id === t.projectId);
  const tl = timeLabel(t);
  const late = t.date < today && !isDone(state, t);
  return (
    <div className="meta">
      {showClient && client && <ClientChip client={client} />}
      {project && <span className={`chip sw-${project.swatch}`}>{project.name}</span>}
      <span className="tag">{kindLabel(t)}</span>
      {tl && <span className="tag"><Clock />{tl}</span>}
      {t.priority && <span className="pill prio"><Star />Prioridad</span>}
      {late && !isPiece(t) && <span className="pill bad">Atrasada · {fmtShort(t.date)}</span>}
      {showDate && !late && <span className="tag">{fmtRelative(t.date, today)}</span>}
      <NoteBadges t={t} />
    </div>
  );
}

export function PieceRow({ t, showClient = true, showDate }: { t: Task; showClient?: boolean; showDate?: boolean }) {
  const { today } = useStore();
  const st = pieceState(t);
  return (
    <div className={`trow${st === 'omitida' ? ' is-omit' : ''}`}>
      <div className="body" onClick={() => openTask(t.id)}>
        <div className="title">
          {showDate ? `${fmtShort(t.date)} · ` : ''}
          {t.title}
        </div>
        <div className="meta">
          {showClient && <Meta t={t} today={today} />}
          {!showClient && timeLabel(t) && <span className="tag"><Clock />{timeLabel(t)}</span>}
          {!showClient && t.priority && <span className="pill prio"><Star />Prioridad</span>}
          <PiecePill t={t} today={today} />
          {!showClient && <NoteBadges t={t} />}
        </div>
      </div>
      <PieceActions t={t} today={today} />
    </div>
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
  const done = p.total === 0 || p.done === p.total;

  if (single) {
    const it = items[0];
    return (
      <div className={`trow${done ? ' is-done' : ''}`}>
        <button
          className="check"
          aria-pressed={done}
          aria-label="Marcar post como hecho"
          onClick={() => api.setPrep(it.id, it.prep === 'pendiente' ? 'hecha' : 'pendiente')}
        >
          <Check />
        </button>
        <div className="body" onClick={() => openTask(t.id)}>
          <div className="title">{t.kind === 'story' ? `Crear ${it.title !== 'Story' ? it.title.toLowerCase() : 'story'}` : 'Crear post'} · se sube {fmtRelative(it.date, today)}</div>
          <Meta t={t} today={today} showClient={showClient} />
        </div>
        <div className="pact">
          <button aria-pressed={it.prep === 'programada'} title="Hecho y programado en Metricool" onClick={() => api.setPrep(it.id, it.prep === 'programada' ? 'hecha' : 'programada')}>
            <CalendarCheck /><span className="lb">Programado</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className={`trow${done ? ' is-done' : ''}`}>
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
            <button className="btn sm" onClick={() => api.setBatch(t.id, 'hecha')}><Check />Todas hechas</button>
            <button className="btn sm" onClick={() => api.setBatch(t.id, 'programada')}><CalendarCheck />Todas programadas</button>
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

function BatchItem({ t }: { t: Task }) {
  const { api } = useStore();
  const st = pieceState(t);
  return (
    <div className={`trow${st === 'omitida' ? ' is-omit' : ''}`}>
      <div className="body" onClick={() => openTask(t.id)}>
        <div className="title">{fmtShort(t.date)} · {t.title}</div>
        <div className="meta">
          {t.priority && <span className="pill prio"><Star />Prioridad</span>}
          {timeLabel(t) && <span className="tag"><Clock />{timeLabel(t)}</span>}
          <NoteBadges t={t} />
        </div>
      </div>
      <div className="pact">
        <button aria-pressed={st === 'sin-programar'} title="Hecha" onClick={() => api.setPrep(t.id, t.prep === 'hecha' ? 'pendiente' : 'hecha')}>
          <Check /><span className="lb">Hecha</span>
        </button>
        <button aria-pressed={st === 'programada' || st === 'subida'} title="Hecha y programada" onClick={() => api.setPrep(t.id, t.prep === 'programada' ? 'hecha' : 'programada')}>
          <CalendarCheck /><span className="lb">Programada</span>
        </button>
        <button
          className="x"
          aria-pressed={st === 'omitida'}
          title={st === 'omitida' ? 'Volver a poner' : 'Ese día no se sube'}
          onClick={() => api.setStatus(t.id, st === 'omitida' ? 'pendiente' : 'omitida')}
        >
          <X />
        </button>
      </div>
    </div>
  );
}

export function SimpleRow({ t, showClient = true, showDate }: { t: Task; showClient?: boolean; showDate?: boolean }) {
  const { api, today } = useStore();
  const done = t.status === 'hecha';
  return (
    <div className={`trow${done ? ' is-done' : ''}`}>
      <button className="check" aria-pressed={done} aria-label={done ? 'Marcar como pendiente' : 'Marcar como hecha'} onClick={() => api.setStatus(t.id, done ? 'pendiente' : 'hecha')}>
        <Check />
      </button>
      <div className="body" onClick={() => openTask(t.id)}>
        <div className="title">{t.title}</div>
        <div className="meta">
          <Meta t={t} today={today} showClient={showClient} showDate={showDate} />
          {t.note && t.block && <span className="tag">{t.note}</span>}
        </div>
      </div>
      <Avatar who={t.assignee} size="xs" />
    </div>
  );
}

export function TaskRow({ t, showClient = true, showDate }: { t: Task; showClient?: boolean; showDate?: boolean }) {
  if (isPiece(t)) return <PieceRow t={t} showClient={showClient} showDate={showDate} />;
  if (isBatch(t)) return <BatchRow t={t} showClient={showClient} />;
  return <SimpleRow t={t} showClient={showClient} showDate={showDate} />;
}
