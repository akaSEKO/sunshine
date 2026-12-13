import { useEffect, useState } from 'react';
import { TaskDetailView } from './TaskDetail';
import type { Assignee, Rule, TaskKind } from '../domain/types';
import { uid, useStore } from '../store/store';
import { todayISO, weekday, type ISODate } from '../domain/dates';
import { DaysPicker, Modal, toast } from './ui';
import { Box, BrandPick, DayPick, KindPick, Pills, TimePick, WhoPick } from './Picks';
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
  const { state, api, today } = useStore();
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

  const [more, setMore] = useState(false);
  const clients = state.clients.filter((c) => !c.archived);
  return (
    <Modal
      title="Nueva tarea"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn primary" disabled={!valid} onClick={save}>Crear tarea</button>
        </>
      }
    >
      <div className="pk-form">
        <Box title="Qué hay que hacer">
          <input className="pk-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={piece ? `${kind === 'story' ? 'Story' : 'Post'} (título opcional)` : 'Llamar a Sultán por el menú…'} autoFocus />
        </Box>
        <Box title="Tipo">
          <KindPick value={kind} onChange={setKind} options={KIND_OPTIONS} />
          {piece && <Pills label="Acción" value={action} onChange={setAction} options={[{ v: 'crear', l: 'Crear' }, { v: 'subir', l: 'Subir' }]} />}
        </Box>
        <Box title="Marca">
          <BrandPick value={client} onChange={setClient} clients={clients} none="Sin cliente (interna)" />
        </Box>
        <Box title="Quién" sub={assignee === 'ambos' ? 'Una sola tarea para los dos: la hace quien la coja.' : undefined}>
          <WhoPick value={assignee} onChange={setAssignee} />
        </Box>
        <Box title="Cuándo">
          <Pills label="Repetir" value={repeat} onChange={setRepeat} options={[{ v: 'no', l: 'Una vez' }, { v: 'semanal', l: 'Cada semana' }]} />
          {repeat === 'no' ? <DayPick value={d} onChange={setD} today={today} /> : <DaysPicker value={days} onChange={setDays} />}
          <TimePick value={time} onChange={setTime} />
          {repeat === 'semanal' && <p className="muted" style={{ margin: 0, fontSize: 12 }}>Se crea una automatización en Ajustes. Podréis cambiar un día suelto sin tocar el resto.</p>}
        </Box>
        {more || note ? (
          <Box title="Descripción">
            <textarea className="textarea pk-note" value={note} autoFocus={more && !note} onChange={(e) => setNote(e.target.value)} />
          </Box>
        ) : (
          <button type="button" className="pk-add" onClick={() => setMore(true)}>+ Añadir descripción</button>
        )}
      </div>
    </Modal>
  );
}
