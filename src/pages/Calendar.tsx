import Shoots from './Shoots';
import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useStore } from '../store/store';
import type { AppState, Task } from '../domain/types';
import {
  ISODate, addDays, addMonths, capitalize, endOfMonth, fmtLong, fmtMonthYear, fmtDayMonth, fmtShort, fromISO, rangeDays, startOfMonth, startOfWeek, weekday, WD_LETTER,
} from '../domain/dates';
import { batchProgress, byKind, forUser, isBatch, isDone, isPiece, kindLabel, notesOf, pieceState } from '../domain/selectors';
import { isHoliday } from '../domain/engine';
import { Seg } from '../components/ui';
import { ActTag, TaskRow, PieceRow, openTask } from '../components/tasks';
import { NewTaskSheet } from '../components/TaskSheet';

type View = 'mes' | 'semana' | 'dia';
type TypeF = 'todos' | 'story' | 'post' | 'crear' | 'meta_ad' | 'rodaje' | 'reunion' | 'planificar' | 'proyecto' | 'otra';

export function useIsMobile() {
  const q = '(max-width: 899px)';
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return m;
}

function matchType(t: Task, f: TypeF) {
  if (f === 'todos') return true;
  if (f === 'crear') return isBatch(t);
  if (f === 'story' || f === 'post') return t.kind === f && t.action === 'subir';
  return t.kind === f;
}

function evClass(state: AppState, t: Task) {
  const c = state.clients.find((x) => x.id === t.clientId);
  const p = state.projects.find((x) => x.id === t.projectId);
  const sw = c?.swatch ?? p?.swatch;
  const done = isDone(state, t) || t.status === 'omitida';
  return `ev ${isBatch(t) || !sw ? 'neutral' : 'sw-' + sw}${done ? ' done' : ''}`;
}

function evLabel(state: AppState, t: Task) {
  const c = state.clients.find((x) => x.id === t.clientId);
  const card = t.kind === 'post' ? state.posts[t.id] : undefined;
  if (isPiece(t) && card?.title) return { b: `${card.format || 'Post'} · ${c?.name ?? ''}`, s: card.title };
  if (isPiece(t)) return { b: `${t.kind === 'story' ? 'Story' : 'Post'} · ${c?.name ?? ''}`, s: t.title !== 'Story' && t.title !== 'Post' ? t.title.replace(/^Story · /, '') : t.time ? `${t.timeMode === 'antes' ? 'antes' : ''} ${t.time}` : '' };
  if (isBatch(t)) {
    const p = batchProgress(state, t);
    const who = t.assignee === 'jenni' ? 'Jenni' : t.assignee === 'sergio' ? 'Sergio' : 'Los dos';
    if (!t.scope && t.items?.length === 1) {
      const it = state.tasks[t.items[0]];
      return { b: `${t.kind === 'story' ? 'Crear story' : 'Crear post'} · ${c?.name ?? ''}`, s: `${it ? 'para el ' + fmtShort(it.date) : ''} · ${who}${p.total && p.done === p.total ? ' · hecha' : ''}` };
    }
    return { b: `${t.kind === 'story' ? 'Crear stories' : 'Crear post'} · ${c?.name ?? ''}`, s: `${p.done}/${p.total} hechas` };
  }
  return { b: t.title, s: [c?.name, kindLabel(t), t.time].filter(Boolean).join(' · ') };
}

export default function Calendar() {
  const { state, api, today } = useStore();
  const mobile = useIsMobile();
  const [view, setView] = useState<View>('mes');
  const [cursor, setCursor] = useState<ISODate>(today);
  const [client, setClient] = useState('');
  const [person, setPerson] = useState<'todas' | 'jenni' | 'sergio'>('todas');
  const [type, setType] = useState<TypeF>('todos');
  const [newOn, setNewOn] = useState<ISODate | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);

  const visible = useMemo(
    // Lo que se publica (subir post/story) está en Metricool; aquí quedan rodajes, reuniones y el trabajo
    () => Object.values(state.tasks).filter((t) => !isPiece(t) && (!client || t.clientId === client) && forUser(t, person) && matchType(t, type)),
    [state.tasks, client, person, type],
  );
  const byDay = useMemo(() => {
    const m = new Map<ISODate, Task[]>();
    for (const t of visible) {
      const l = m.get(t.date) ?? [];
      l.push(t);
      m.set(t.date, l);
    }
    for (const l of m.values()) l.sort(byKind);
    return m;
  }, [visible]);

  const step = (n: number) => {
    if (view === 'mes') setCursor(addMonths(cursor, n));
    else if (view === 'semana') setCursor(addDays(cursor, 7 * n));
    else setCursor(addDays(cursor, n));
  };
  const title =
    view === 'mes'
      ? capitalize(fmtMonthYear(cursor))
      : view === 'semana'
        ? `${fmtDayMonth(startOfWeek(cursor))} – ${fmtDayMonth(addDays(startOfWeek(cursor), 6))}`
        : capitalize(fmtLong(cursor));

  const dnd = (date: ISODate) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!dragId) return;
      e.preventDefault();
      setOver(date);
    },
    onDragLeave: () => setOver((o) => (o === date ? null : o)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      if (dragId && state.tasks[dragId]?.date !== date) api.moveTask(dragId, date);
      setDragId(null);
      setOver(null);
    },
  });
  const drag = (t: Task) => ({
    draggable: !mobile,
    onDragStart: (e: React.DragEvent) => {
      setDragId(t.id);
      e.dataTransfer.effectAllowed = 'move';
    },
    onDragEnd: () => {
      setDragId(null);
      setOver(null);
    },
  });

  const clients = state.clients.filter((c) => !c.archived);

  // ---------- Vista mes ----------
  const Month = () => {
    const start = startOfWeek(startOfMonth(cursor));
    const end = addDays(startOfWeek(endOfMonth(cursor)), 6);
    const days = rangeDays(start, end);
    return (
      <>
        <div className="month">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
            <div className="wd" key={d}>{mobile ? WD_LETTER[d] : ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'][d]}</div>
          ))}
          {days.map((d) => {
            const list = byDay.get(d) ?? [];
            const hol = isHoliday(d, state.holidays);
            const pieces = list.filter(isPiece);
            const stories = pieces.filter((t) => t.kind === 'story' && t.status !== 'omitida');
            const posts = pieces.filter((t) => t.kind === 'post' && t.status !== 'omitida');
            const batches = list.filter(isBatch);
            const others = list.filter((t) => !isPiece(t) && !isBatch(t));
            const dots = [...new Set(list.map((t) => state.clients.find((c) => c.id === t.clientId)?.swatch ?? state.projects.find((p) => p.id === t.projectId)?.swatch).filter(Boolean))];
            const lines: JSX.Element[] = [];
            for (const t of others)
              lines.push(
                <div key={t.id} className={`ln ${evClass(state, t).replace('ev ', '')}`} {...drag(t)} onClick={(e) => { e.stopPropagation(); openTask(t.id); }}>
                  {t.title}
                </div>,
              );
            for (const t of posts) {
              const c = state.clients.find((x) => x.id === t.clientId);
              lines.push(
                <div key={t.id} className={`ln sw-${c?.swatch}`} style={{ opacity: pieceState(t) === 'programada' || pieceState(t) === 'subida' ? 0.55 : 1 }} onClick={(e) => { e.stopPropagation(); openTask(t.id); }}>
                  Post · {c?.name}
                </div>,
              );
            }
            if (batches.length) {
              const done = batches.filter((t) => isDone(state, t)).length;
              lines.push(<div key="b" className="ln" style={{ background: 'var(--surface-2)' }}>Crear <span className="c">{done}/{batches.length}</span></div>);
            }
            if (stories.length) {
              const ok = stories.filter((t) => ['programada', 'subida'].includes(pieceState(t))).length;
              lines.push(<div key="s" className="ln" style={{ background: 'var(--surface-2)' }}>Stories <span className="c">{ok}/{stories.length}</span></div>);
            }
            const cls = ['cell', d.slice(0, 7) !== cursor.slice(0, 7) && 'out', d === today && 'today', hol && 'hol', over === d && 'drop', mobile && d === cursor && 'sel'].filter(Boolean).join(' ');
            return (
              <div
                key={d}
                className={cls}
                role="button"
                tabIndex={0}
                aria-label={fmtLong(d)}
                onClick={() => (mobile ? setCursor(d) : (setCursor(d), setView('dia')))}
                onKeyDown={(e) => e.key === 'Enter' && (setCursor(d), setView('dia'))}
                {...dnd(d)}
              >
                <div className="d">
                  <span className="n">{fromISO(d).getDate()}</span>
                  <span className="h muted" style={{ fontSize: 11, fontWeight: 500 }}>{hol ? 'Festivo' : ''}</span>
                </div>
                {lines.slice(0, 5)}
                {lines.length > 5 && <div className="ln muted">+{lines.length - 5} más</div>}
                {mobile && (
                  <div className="dots">
                    {dots.slice(0, 5).map((s) => <span key={s} className={`dot dot-${s}`} />)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {mobile && DayList({ date: cursor })}
      </>
    );
  };

  // ---------- Vista semana ----------
  const Week = () => {
    const start = startOfWeek(cursor);
    const days = rangeDays(start, addDays(start, 6));
    if (mobile)
      return (
        <div>
          {days.map((d) => (
            <div key={d}>{DayList({ date: d, compact: true })}</div>
          ))}
        </div>
      );
    return (
      <div className="week">
        {days.map((d) => {
          const list = byDay.get(d) ?? [];
          const hol = isHoliday(d, state.holidays);
          return (
            <div key={d} className={`wcol${d === today ? ' today' : ''}${over === d ? ' drop' : ''}`} {...dnd(d)}>
              <h4>
                {['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'][weekday(d)]} {fromISO(d).getDate()}
                <span>{hol ? 'Festivo' : ''}</span>
              </h4>
              {list.map((t) => {
                const l = evLabel(state, t);
                const pin = notesOf(state, t).permanent?.text;
                if (pin) l.s = l.s ? `${pin} · ${l.s}` : pin;
                return (
                  <button key={t.id} className={evClass(state, t)} {...drag(t)} onClick={() => openTask(t.id)} style={dragId === t.id ? { opacity: 0.4 } : undefined}>
                    <b>{l.b}</b>
                    <ActTag t={t} />
                    {l.s && <span>{l.s}</span>}
                  </button>
                );
              })}
              <button className="btn sm ghost" style={{ marginTop: 'auto' }} onClick={() => setNewOn(d)}><Plus />Añadir</button>
            </div>
          );
        })}
      </div>
    );
  };

  // ---------- Lista de un día (vista día y móvil) ----------
  const DayList = ({ date, compact }: { date: ISODate; compact?: boolean }) => {
    const list = byDay.get(date) ?? [];
    const pieces = list.filter(isPiece);
    const work = list.filter((t) => !isPiece(t));
    const hol = isHoliday(date, state.holidays);
    return (
      <section className="card" style={{ marginTop: 14 }}>
        <div className="card-h">
          <h3>{capitalize(fmtLong(date))}</h3>
          <button className="btn sm" onClick={() => setNewOn(date)}><Plus />Tarea</button>
        </div>
        {hol && <p className="note" style={{ marginTop: 0 }}>{hol.label}: no se generan tareas de producción. Lo que se sube estos días debe quedar programado antes.</p>}
        {list.length === 0 && <div className="empty">Sin tareas.</div>}
        {work.length > 0 && (
          <>
            {!compact && <div className="label">Producción y otras tareas</div>}
            <div className="list">{work.map((t) => <TaskRow key={t.id} t={t} />)}</div>
          </>
        )}
        {pieces.length > 0 && (
          <>
            <div className="label">Se sube</div>
            {clients.map((c) => {
              const l = pieces.filter((t) => t.clientId === c.id);
              if (!l.length) return null;
              return (
                <div className={`group sw-${c.swatch}`} key={c.id}>
                  <div className="group-h"><b>{c.name}</b></div>
                  {l.map((t) => <PieceRow key={t.id} t={t} showClient={false} />)}
                </div>
              );
            })}
          </>
        )}
      </section>
    );
  };

  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">Rodajes, reuniones y trabajo · lo que se publica está en <a href="#metricool">Metricool</a></p>
          <h1>{title}</h1>
        </div>
        <div className="actions">
          <button className="btn primary" onClick={() => setNewOn(view === 'mes' && !mobile ? today : cursor)}><Plus />Nueva tarea</button>
        </div>
      </div>

      <div className="cal-tools">
        <Seg value={view} onChange={setView} label="Vista" options={[{ v: 'mes', l: 'Mes' }, { v: 'semana', l: 'Semana' }, { v: 'dia', l: 'Día' }]} />
        <div className="nav">
          <button className="icon-btn" onClick={() => step(-1)} aria-label="Anterior"><ChevronLeft /></button>
          <button className="btn sm" onClick={() => setCursor(today)}>Hoy</button>
          <button className="icon-btn" onClick={() => step(1)} aria-label="Siguiente"><ChevronRight /></button>
        </div>
        <div className="filters">
          <select className="select" value={client} onChange={(e) => setClient(e.target.value)} aria-label="Filtrar por cliente">
            <option value="">Todos los clientes</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select className="select" value={person} onChange={(e) => setPerson(e.target.value as typeof person)} aria-label="Filtrar por persona">
            <option value="todas">Jenni y Sergio</option>
            <option value="jenni">Jenni</option>
            <option value="sergio">Sergio</option>
          </select>
          <select className="select" value={type} onChange={(e) => setType(e.target.value as TypeF)} aria-label="Filtrar por tipo">
            <option value="todos">Todos los tipos</option>
            <option value="crear">Crear (producción)</option>
            <option value="meta_ad">Meta Ads</option>
            <option value="rodaje">Rodajes</option>
            <option value="reunion">Reuniones</option>
            <option value="planificar">Planificar contenido</option>
            <option value="proyecto">Proyectos</option>
            <option value="otra">Otras</option>
          </select>
        </div>
      </div>

      {view === 'mes' && Month()}
      {view === 'semana' && Week()}
      {view === 'dia' && DayList({ date: cursor })}

      <div className="legend">
        {clients.map((c) => <span key={c.id}><i className={`dot dot-${c.swatch}`} />{c.name}</span>)}
        {state.projects.map((p) => <span key={p.id}><i className={`dot dot-${p.swatch}`} />{p.name}</span>)}
        {!mobile && <span>Arrastra una tarea a otro día para cambiarla de fecha.</span>}
      </div>
      {newOn && <NewTaskSheet date={newOn} clientId={client || undefined} onClose={() => setNewOn(null)} />}
      <div className="cal-shoots"><Shoots embedded /></div>
    </>
  );
}
