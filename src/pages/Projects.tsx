import { useState } from 'react';
import { ChevronLeft, Plus, Trash2 } from 'lucide-react';
import { uid, useStore } from '../store/store';
import type { Assignee, Project } from '../domain/types';
import { byDate } from '../domain/selectors';
import { fmtShort, todayISO } from '../domain/dates';
import { AssigneeSeg, Field, Modal, SwatchPicker, toast } from '../components/ui';
import { AttachButtons, AttachmentChips } from '../components/Flash';
import { TaskRow } from '../components/tasks';

function pctOf(state: ReturnType<typeof useStore>['state'], p: Project) {
  const tasks = Object.values(state.tasks).filter((t) => t.projectId === p.id && !t.block);
  const units = p.phases.length + tasks.length;
  return units ? Math.round(((p.phases.filter((x) => x.done).length + tasks.filter((t) => t.status === 'hecha').length) / units) * 100) : 0;
}

/** Proyectos (1.26): lista sencilla con su progreso; tocáis uno y se abre. */
export default function Projects() {
  const { state } = useStore();
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const p = state.projects.find((x) => x.id === openId);
  if (p)
    return (
      <>
        <button type="button" className="btn ghost sm back-link" style={{ marginBottom: 10 }} onClick={() => setOpenId(null)}><ChevronLeft />Proyectos</button>
        <ProjectView key={p.id} p={p} />
      </>
    );
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Proyectos</h1>
        </div>
        <div className="actions">
          <button className="btn primary" onClick={() => setAdding(true)}><Plus />Nuevo proyecto</button>
        </div>
      </div>
      {state.projects.length === 0 && <div className="empty">No hay proyectos.</div>}
      <div className="list cl-list">
        {state.projects.map((x) => {
          const pct = pctOf(state, x);
          const next = x.phases.find((f) => !f.done);
          return (
            <button key={x.id} type="button" className={`crow cl-row pj-row sw-${x.swatch}`} onClick={() => setOpenId(x.id)}>
              <span className="blogo">{x.name.charAt(0)}</span>
              <span className="tc-body">
                <b className="tc-brand">{x.name}</b>
                <span className="cl-sub">{next ? `Ahora: ${next.name}` : x.description || 'Sin fases'}</span>
                <span className="clbar" aria-hidden="true"><i style={{ width: `${pct}%` }} /></span>
              </span>
              <span className="tc-act">{pct}%</span>
            </button>
          );
        })}
      </div>
      {adding && <NewProject onClose={(id) => { setAdding(false); if (id) setOpenId(id); }} />}
    </>
  );
}

function ProjectView({ p }: { p: Project }) {
  const { state, api, today } = useStore();
  const [phase, setPhase] = useState('');
  const [task, setTask] = useState('');
  const [taskDate, setTaskDate] = useState(todayISO());
  const [taskWho, setTaskWho] = useState<Assignee>('ambos');
  const save = (patch: Partial<Project>) => api.upsertProject({ ...p, ...patch });
  const tasks = Object.values(state.tasks).filter((t) => t.projectId === p.id && !t.block).sort(byDate);
  const fridays = Object.values(state.tasks).filter((t) => t.projectId === p.id && t.block && t.date >= today).sort(byDate).slice(0, 4);
  const doneTasks = tasks.filter((t) => t.status === 'hecha').length;
  const units = p.phases.length + tasks.length;
  const pct = units ? Math.round(((p.phases.filter((x) => x.done).length + doneTasks) / units) * 100) : 0;

  return (
    <div className="home">
      <div>
        <section className={`card sw-${p.swatch}`} style={{ boxShadow: 'none' }}>
          <div className="card-h"><h2>{p.name}</h2><span style={{ fontFamily: 'var(--serif)', fontSize: 44, lineHeight: 1 }}>{pct}%</span></div>
          <div className="bar" style={{ background: 'color-mix(in srgb, var(--surface) 60%, transparent)' }}><i style={{ width: `${pct}%` }} /></div>
          <p style={{ margin: '12px 0 0', fontSize: 14 }}>{p.description}</p>
        </section>

        <section className="card">
          <div className="card-h"><h3>Fases</h3><span className="sub">{p.phases.filter((x) => x.done).length}/{p.phases.length}</span></div>
          {p.phases.length === 0 && <div className="empty" style={{ paddingTop: 0 }}>Añadid las fases del proyecto y su fecha de entrega.</div>}
          <div className="list">
            {p.phases.map((ph) => (
              <div className={`trow${ph.done ? ' is-done' : ''}`} key={ph.id}>
                <button className="check" aria-pressed={ph.done} onClick={() => save({ phases: p.phases.map((x) => (x.id === ph.id ? { ...x, done: !x.done } : x)) })} aria-label="Fase hecha">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><path d="M5 12l5 5L20 7" /></svg>
                </button>
                <div className="body" style={{ cursor: 'default' }}><div className="title">{ph.name}</div></div>
                <input className="input" type="date" style={{ width: 160, minHeight: 36 }} value={ph.due ?? ''} aria-label="Fecha de entrega" onChange={(e) => save({ phases: p.phases.map((x) => (x.id === ph.id ? { ...x, due: e.target.value || undefined } : x)) })} />
                <button className="icon-btn ghost" aria-label="Quitar fase" onClick={() => save({ phases: p.phases.filter((x) => x.id !== ph.id) })}><Trash2 /></button>
              </div>
            ))}
          </div>
          <form style={{ display: 'flex', gap: 8, marginTop: 10 }} onSubmit={(e) => { e.preventDefault(); if (phase.trim()) { save({ phases: [...p.phases, { id: uid(), name: phase.trim(), done: false }] }); setPhase(''); } }}>
            <input className="input" value={phase} onChange={(e) => setPhase(e.target.value)} placeholder="Nueva fase" />
            <button className="btn">Añadir</button>
          </form>
        </section>

        <section className="card">
          <div className="card-h"><h3>Tareas pendientes</h3><span className="sub">{doneTasks}/{tasks.length}</span></div>
          {tasks.length === 0 && <div className="empty" style={{ paddingTop: 0 }}>Sin tareas. Aparecerán también en el calendario y en las tareas de cada uno.</div>}
          <div className="list">{tasks.map((t) => <TaskRow key={t.id} t={t} showDate />)}</div>
          <form className="form" style={{ marginTop: 12 }} onSubmit={(e) => {
            e.preventDefault();
            if (!task.trim()) return;
            api.addTask({ kind: 'proyecto', action: null, title: task.trim(), projectId: p.id, date: taskDate, assignee: taskWho });
            setTask('');
            toast('Tarea añadida');
          }}>
            <input className="input" value={task} onChange={(e) => setTask(e.target.value)} placeholder="Nueva tarea del proyecto" />
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input className="input" type="date" style={{ width: 170 }} value={taskDate} onChange={(e) => e.target.value && setTaskDate(e.target.value)} aria-label="Fecha" />
              <AssigneeSeg value={taskWho} onChange={setTaskWho} />
              <button className="btn primary">Añadir</button>
            </div>
          </form>
        </section>
      </div>

      <div>
        <section className="card">
          <div className="card-h"><h3>Calendario</h3></div>
          <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 14 }}>
            <input type="checkbox" checked={p.fridays} onChange={(e) => save({ fridays: e.target.checked })} />
            Reservar los viernes por la mañana
          </label>
          <Field label="Fecha de fin (libera los viernes después)">
            <input className="input" type="date" value={p.endDate ?? ''} onChange={(e) => save({ endDate: e.target.value || undefined })} />
          </Field>
          {fridays.length > 0 && <p className="muted" style={{ fontSize: 13 }}>Próximos: {fridays.map((t) => fmtShort(t.date)).join(' · ')}</p>}
        </section>
        <section className="card">
          <div className="card-h"><h3>Ideas</h3></div>
          <textarea className="textarea" defaultValue={p.ideas} onBlur={(e) => e.target.value !== p.ideas && save({ ideas: e.target.value })} placeholder="Ideas para el proyecto" />
        </section>
        <section className="card">
          <div className="card-h"><h3>Referencias y archivos</h3></div>
          <textarea className="textarea" defaultValue={p.refs} onBlur={(e) => e.target.value !== p.refs && save({ refs: e.target.value })} placeholder="Enlaces y notas de referencia" />
          <div style={{ marginTop: 10, display: 'grid', gap: 10 }}>
            <AttachmentChips items={p.attachments} onRemove={(id) => save({ attachments: p.attachments.filter((a) => a.id !== id) })} />
            <AttachButtons onAdd={(a) => save({ attachments: [...p.attachments, a] })} />
          </div>
        </section>
      </div>
    </div>
  );
}

function NewProject({ onClose }: { onClose: (id?: string) => void }) {
  const { api } = useStore();
  const [name, setName] = useState('');
  const [swatch, setSwatch] = useState<Project['swatch']>('sand');
  const [description, setDescription] = useState('');
  return (
    <Modal
      title="Nuevo proyecto"
      onClose={() => onClose()}
      footer={
        <>
          <button className="btn" onClick={() => onClose()}>Cancelar</button>
          <button className="btn primary" disabled={!name.trim()} onClick={() => {
            const id = uid();
            api.upsertProject({ id, name: name.trim(), swatch, description, fridays: false, phases: [], ideas: '', refs: '', attachments: [] });
            onClose(id);
          }}>Crear</button>
        </>
      }
    >
      <div className="form">
        <Field label="Nombre"><input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
        <Field label="Color"><SwatchPicker value={swatch} onChange={setSwatch} /></Field>
        <Field label="Descripción"><textarea className="textarea" value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
