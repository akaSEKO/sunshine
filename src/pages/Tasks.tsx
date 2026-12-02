import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useStore } from '../store/store';
import { byKind, forUser, isDone, isPiece, overdue, pieceState } from '../domain/selectors';
import { addDays, capitalize, fmtLong, fmtRelative, rangeDays } from '../domain/dates';
import { Seg } from '../components/ui';
import { PieceRow, TaskRow } from '../components/tasks';
import { NewTaskSheet } from '../components/TaskSheet';
import { generationRange } from '../domain/engine';

export default function Tasks({ user }: { user: 'jenni' | 'sergio' }) {
  const { state, today } = useStore();
  const [range, setRange] = useState<'hoy' | 'semana' | 'todo'>('semana');
  const [onlyMine, setOnlyMine] = useState(false);
  const [newTask, setNewTask] = useState(false);
  const name = user === 'jenni' ? 'Jenni' : 'Sergio';
  const mine = (t: { assignee: string }) => (onlyMine ? t.assignee === user : forUser(t as never, user));

  const late = overdue(state, today).filter(mine);
  const end = range === 'hoy' ? today : range === 'semana' ? addDays(today, 6) : generationRange(today).to;
  const days = rangeDays(today, end);
  const all = Object.values(state.tasks).filter(mine);

  const totalOpen = all.filter((t) => t.date >= today && t.date <= end && !isDone(state, t) && t.status !== 'omitida').length;

  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">{totalOpen} pendientes {range === 'hoy' ? 'hoy' : range === 'semana' ? 'esta semana' : 'en total'}{late.length ? ` · ${late.length} atrasadas` : ''}</p>
          <h1>Tareas de {name}</h1>
        </div>
        <div className="actions">
          <button className="btn primary" onClick={() => setNewTask(true)}><Plus />Nueva tarea</button>
        </div>
      </div>
      <div className="cal-tools">
        <Seg value={range} onChange={setRange} options={[{ v: 'hoy', l: 'Hoy' }, { v: 'semana', l: '7 días' }, { v: 'todo', l: 'Todo' }]} />
        <Seg
          value={onlyMine ? 'solo' : 'con'}
          onChange={(v) => setOnlyMine(v === 'solo')}
          options={[{ v: 'con', l: 'Incluir las de los dos' }, { v: 'solo', l: `Solo de ${name}` }]}
        />
      </div>

      {late.length > 0 && (
        <section className="card">
          <div className="card-h"><h2>Atrasadas</h2><span className="sub">Conservan su fecha original</span></div>
          <div className="list">{late.map((t) => <TaskRow key={t.id} t={t} />)}</div>
        </section>
      )}

      {days.map((d) => {
        const list = all.filter((t) => t.date === d).sort(byKind);
        const work = list.filter((t) => !isPiece(t));
        const pieces = list.filter(isPiece);
        if (!list.length && range !== 'hoy') return null;
        const openPieces = pieces.filter((t) => ['sin-crear', 'sin-programar'].includes(pieceState(t))).length;
        return (
          <section className="card" key={d}>
            <div className="card-h">
              <h2>{capitalize(fmtRelative(d, today) === 'hoy' || fmtRelative(d, today) === 'mañana' ? fmtRelative(d, today) : fmtLong(d))}</h2>
              <span className="sub">{work.filter((t) => isDone(state, t)).length}/{work.length} hechas</span>
            </div>
            {work.length === 0 && <div className="empty" style={{ paddingTop: 0 }}>Sin tareas de producción.</div>}
            <div className="list">{work.map((t) => <TaskRow key={t.id} t={t} />)}</div>
            {pieces.length > 0 && (
              <details style={{ marginTop: 10 }} open={d === today}>
                <summary style={{ cursor: 'pointer', fontWeight: 600, fontSize: 14, padding: '6px 0' }}>
                  Se sube: {pieces.length} {openPieces ? `· ${openPieces} sin programar ni subir` : '· todo listo'}
                </summary>
                <div className="list">{pieces.map((t) => <PieceRow key={t.id} t={t} />)}</div>
              </details>
            )}
          </section>
        );
      })}
      {newTask && <NewTaskSheet onClose={() => setNewTask(false)} />}
    </>
  );
}
