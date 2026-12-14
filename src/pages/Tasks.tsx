// Tareas (1.26): todo lo pendiente de los dos, con buscador. Hoy · 7 días · Todo, por días y en las tarjetas de Inicio.
import { useMemo, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import type { Task } from '../domain/types';
import { useStore } from '../store/store';
import { byPublish, isDone, isPiece, overdue, pieceState, pieceType, publishDate } from '../domain/selectors';
import { addDays, capitalize, fmtLong, fmtRelative } from '../domain/dates';
import { CardRow } from '../components/CardRow';
import { BrandChips } from '../components/BrandChips';
import { NewTaskSheet } from '../components/TaskSheet';
import { generationRange } from '../domain/engine';
import { useBrandPick } from '../lib/brandPick';

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export default function Tasks({ user }: { user: 'jenni' | 'sergio' }) {
  const { state, today } = useStore();
  const [range, setRange] = useState<'hoy' | 'semana' | 'todo'>('semana');
  const [q, setQ] = useState('');
  const [brand] = useBrandPick();
  const [newTask, setNewTask] = useState(false);
  void user; // Tareas de los dos juntas (la ruta sigue siendo #tareas-jenni / #tareas-sergio)
  const sort = byPublish(state);
  const end = range === 'hoy' ? today : range === 'semana' ? addDays(today, 6) : generationRange(today).to;
  const name = (t: Task) => state.clients.find((c) => c.id === t.clientId)?.name ?? '';
  const words = norm(q).split(/\s+/).filter(Boolean);
  const match = (t: Task) => {
    if (brand !== 'all' && t.clientId !== brand) return false;
    if (!words.length) return true;
    const hay = norm(`${t.title} ${name(t)} ${pieceType(state, t) ?? ''} ${state.posts[t.id]?.title ?? ''} ${t.note ?? ''}`);
    return words.every((w) => hay.includes(w));
  };
  // Si una pieza tiene pendiente su tarea de «crear», sale solo la de crear (como en Inicio)
  const covered = useMemo(() => new Set(Object.values(state.tasks).filter((t) => t.action === 'crear' && t.status === 'pendiente' && !isPiece(t)).flatMap((t) => t.items ?? [])), [state.tasks]);
  const late = overdue(state, today).filter((t) => !isPiece(t) && match(t)).sort(sort);
  const list = Object.values(state.tasks)
    .filter((t) => t.date >= today && t.date <= end && match(t))
    .filter((t) => !isPiece(t) || (t.status !== 'omitida' && !covered.has(t.id) && pieceState(t) !== 'subida'))
    .sort(sort);
  // Agrupadas por el día en que se sube (lo de crear va con el día de su publicación)
  const pub = (t: Task) => publishDate(state, t);
  const days = [...new Set(list.map(pub))].sort();
  const open = list.filter((t) => !isDone(state, t)).length;
  const label = (d: string) => {
    const r = fmtRelative(d, today);
    return capitalize(r === 'hoy' || r === 'mañana' ? `${r} · ${fmtLong(d)}` : fmtLong(d));
  };

  return (
    <>
      <div className="page-head">
        <div><h1>Tareas</h1></div>
        <div className="actions">
          <button className="btn primary" onClick={() => setNewTask(true)}><Plus />Nueva tarea</button>
        </div>
      </div>
      <BrandChips />
      <label className="tk-search">
        <Search />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar: marca, título, reel, rodaje…" aria-label="Buscar tareas" />
        {q && <button type="button" onClick={() => setQ('')} aria-label="Borrar búsqueda"><X /></button>}
      </label>
      <div className="seg hm-seg" role="tablist">
        {([['hoy', 'Hoy'], ['semana', '7 días'], ['todo', 'Todo']] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={range === k} className={range === k ? 'on' : ''} onClick={() => setRange(k)}>{l}</button>
        ))}
      </div>
      <p className="tk-count muted">{open} {open === 1 ? 'pendiente' : 'pendientes'}{late.length ? ` · ${late.length} ${late.length === 1 ? 'atrasada' : 'atrasadas'}` : ''}</p>

      {late.length > 0 && (
        <section className="tk-day">
          <div className="dh late"><b>Atrasadas</b><span>conservan su fecha</span></div>
          <div className="list tc-list">{late.map((t) => <CardRow key={t.id} t={t} />)}</div>
        </section>
      )}
      {days.length === 0 && !late.length && <div className="empty">{q ? 'No hay nada con esa búsqueda.' : 'Nada pendiente.'}</div>}
      {days.map((d) => {
        const ts = list.filter((t) => pub(t) === d);
        return (
          <section className="tk-day" key={d}>
            <div className="dh"><b>{label(d)}</b><span>{ts.filter((t) => isDone(state, t)).length} de {ts.length}</span></div>
            <div className="list tc-list">{ts.map((t) => <CardRow key={t.id} t={t} />)}</div>
          </section>
        );
      })}
      {newTask && <NewTaskSheet onClose={() => setNewTask(false)} />}
    </>
  );
}
