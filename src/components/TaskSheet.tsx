import { useEffect, useState } from 'react';
import { TaskDetailView } from './TaskDetail';
import type { Assignee, Rule, TaskKind } from '../domain/types';
import { uid, useStore } from '../store/store';
import { todayISO, weekday, type ISODate } from '../domain/dates';
import { AssigneeSeg, DaysPicker, Field, Modal, Seg, toast } from './ui';
import { registerTaskOpener } from './tasks';
import { notifyPartner } from '../lib/notify';

export const KIND_OPTIONS: { v: TaskKind; l: string }[] = [
  { v: 'post', l: 'Post' },
  { v: 'story', l: 'Story' },
  { v: 'meta_ad', l: 'Meta Ads' },
  { v: 'rodaje', l: 'Rodaje' },
  { v: 'reunion', l: 'Reunión' },
  { v: 'planificar', l: 'Planificar contenido' },
  { v: 'proyecto', l: 'Proyecto' },
  { v: 'otra', l: 'Otra tarea' },
];

/** Hoja de detalle de una tarea existente. Se abre desde cualquier fila con openTask(id). */
export function TaskSheetHost() {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    registerTaskOpener(setId);
    return () => registerTaskOpener(null);
  }, []);
  if (!id) return null;
  return <TaskDetailView id={id} onClose={() => setId(null)} />;
}

/** Formulario de nueva tarea (con opción de repetir cada semana). */
export function NewTaskSheet({ onClose, date, clientId }: { onClose: () => void; date?: ISODate; clientId?: string }) {
  const { state, api } = useStore();
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<TaskKind>('otra');
  const [action, setAction] = useState<'crear' | 'subir'>('subir');
  const [client, setClient] = useState(clientId ?? '');
  const [d, setD] = useState(date ?? todayISO());
  const [time, setTime] = useState('');
  const [assignee, setAssignee] = useState<Assignee>(state.currentUser);
  const [note, setNote] = useState('');
  const [repeat, setRepeat] = useState<'no' | 'semanal'>('no');
  const [days, setDays] = useState<number[]>([weekday(date ?? todayISO())]);
  const piece = kind === 'story' || kind === 'post';
  const valid = title.trim() || piece;

  const save = () => {
    const finalTitle = title.trim() || (kind === 'story' ? 'Story' : kind === 'post' ? 'Post' : 'Tarea');
    if (repeat === 'semanal' && days.length) {
      const r: Rule = {
        id: `custom-${uid()}`,
        type: piece ? (kind as 'story' | 'post') : 'custom',
        taskKind: piece ? undefined : kind,
        clientId: client || undefined,
        title: finalTitle,
        days,
        time: time || undefined,
        timeMode: time ? 'a las' : undefined,
        note: note || undefined,
        assignee,
        active: true,
      };
      if (piece && !client) return toast('Elige un cliente para repetir stories o posts');
      api.addRule(r);
      toast('Tarea recurrente creada');
    } else {
      const id = uid();
      api.addTask({
        id,
        kind,
        action: piece ? action : null,
        title: finalTitle,
        clientId: client || undefined,
        date: d,
        time: time || undefined,
        timeMode: time ? 'a las' : undefined,
        assignee,
        note: note || undefined,
        prep: piece && action === 'subir' ? 'pendiente' : undefined,
        items: piece && action === 'crear' ? [] : undefined,
      });
      if (assignee !== state.currentUser)
        notifyPartner({ type: 'asignada', taskId: id, taskTitle: finalTitle, to: assignee });
      toast('Tarea creada');
    }
    onClose();
  };

  return (
    <Modal
      title="Nueva tarea"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn primary" disabled={!valid} onClick={save}>Crear</button>
        </>
      }
    >
      <div className="form">
        <Field label="Tipo">
          <select className="select" value={kind} onChange={(e) => setKind(e.target.value as TaskKind)}>
            {KIND_OPTIONS.map((o) => (
              <option key={o.v} value={o.v}>{o.l}</option>
            ))}
          </select>
        </Field>
        {piece && (
          <Field label="Acción">
            <Seg value={action} onChange={setAction} options={[{ v: 'crear', l: 'Crear' }, { v: 'subir', l: 'Subir' }]} />
          </Field>
        )}
        <Field label={piece ? 'Título (opcional)' : 'Título'}>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={piece ? (kind === 'story' ? 'Story' : 'Post') : '¿Qué hay que hacer?'} autoFocus />
        </Field>
        <Field label="Cliente">
          <select className="select" value={client} onChange={(e) => setClient(e.target.value)}>
            <option value="">Sin cliente (interno)</option>
            {state.clients.filter((c) => !c.archived).map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Responsable">
          <AssigneeSeg value={assignee} onChange={setAssignee} />
        </Field>
        <Field label="Repetir">
          <Seg value={repeat} onChange={setRepeat} options={[{ v: 'no', l: 'Una vez' }, { v: 'semanal', l: 'Cada semana' }]} />
        </Field>
        {repeat === 'no' ? (
          <div className="row2">
            <Field label="Fecha">
              <input className="input" type="date" value={d} onChange={(e) => e.target.value && setD(e.target.value)} />
            </Field>
            <Field label="Hora (opcional)">
              <input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </Field>
          </div>
        ) : (
          <>
            <Field label="Días">
              <DaysPicker value={days} onChange={setDays} />
            </Field>
            <Field label="Hora (opcional)">
              <input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </Field>
            <p className="note">Se crea una automatización en Ajustes. Podrás cambiar un día suelto sin alterar el resto.</p>
          </>
        )}
        <Field label="Descripción (opcional)">
          <textarea className="textarea" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
