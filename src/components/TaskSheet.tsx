import { useEffect, useState } from 'react';
import { CalendarCheck, FileText, Trash2 } from 'lucide-react';
import { CanvaButtons, openPublisher } from './Publisher';
import { pieceTitle, withDays } from '../domain/plans';
import { PlanSheetPage, planPageIndex } from './PlanDoc';
import type { AppState, Client } from '../domain/types';
import type { Assignee, Rule, Task, TaskKind } from '../domain/types';
import { uid, useStore } from '../store/store';
import { isBatch, isPiece, itemsOf, kindLabel, pieceState } from '../domain/selectors';
import { fmtLong, capitalize, todayISO, weekday, type ISODate } from '../domain/dates';
import { AssigneeSeg, DaysPicker, Field, Modal, Seg, toast } from './ui';
import { BatchRow, PieceActions, PiecePill, registerTaskOpener } from './tasks';
import { go } from '../router';
import { NotesPanel } from './Notes';
import { notifyPartner } from '../lib/notify';
import { taskLabel } from '../domain/selectors';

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
  return <TaskDetail id={id} onClose={() => setId(null)} />;
}

function TaskDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { state, api, today } = useStore();
  const t = state.tasks[id];
  const [draft, setDraft] = useState<Task | null>(t ?? null);
  const [confirm, setConfirm] = useState(false);
  if (!t || !draft) return null;
  const client = state.clients.find((c) => c.id === t.clientId);
  const set = (p: Partial<Task>) => setDraft({ ...draft, ...p });
  const dirty = ['title', 'date', 'time', 'assignee', 'note', 'priority', 'clientId'].some((k) => (draft as any)[k] !== (t as any)[k]);
  const save = () => {
    if (draft.assignee !== t.assignee && draft.assignee !== state.currentUser)
      notifyPartner({ type: 'asignada', taskId: id, taskTitle: taskLabel(state, { ...t, ...draft }), to: draft.assignee });
    if (dirty) api.updateTask(id, { title: draft.title, date: draft.date, time: draft.time || undefined, assignee: draft.assignee, note: draft.note, priority: draft.priority, clientId: draft.clientId, timeMode: draft.time ? draft.timeMode ?? 'a las' : undefined });
    onClose();
  };
  const del = () => {
    const snapshot = t;
    api.deleteTask(id);
    toast('Tarea eliminada', () => api.addTask({ ...snapshot }));
    onClose();
  };

  return (
    <Modal
      title={pieceTitle(state, t)}
      sub={`${kindLabel(t)}${client ? ' · ' + client.name : ''} · ${capitalize(fmtLong(t.date))}`}
      onClose={onClose}
      footer={
        <>
          {confirm ? (
            <div className="left" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span style={{ fontSize: 13 }}>¿Eliminar esta tarea?</span>
              <button className="btn sm danger" onClick={del}>Sí, eliminar</button>
              <button className="btn sm ghost" onClick={() => setConfirm(false)}>No</button>
            </div>
          ) : (
            <button className="btn ghost danger left" onClick={() => setConfirm(true)}><Trash2 />Eliminar</button>
          )}
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn primary" onClick={save}>Guardar</button>
        </>
      }
    >
      <div className="form">
        {isPiece(t) && (
          <div className="card" style={{ padding: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <PiecePill t={t} today={today} />
              <PieceActions t={t} today={today} />
            </div>
            <div className="chips-row" style={{ marginTop: 10 }}>
              {t.action === 'subir' && !t.status.startsWith('omit') && (
                <button className="btn sm" onClick={() => openPublisher({ taskId: t.id })}><CalendarCheck />Programar en Metricool</button>
              )}
              <CanvaButtons client={client} only={t.kind === 'story' ? 'stories' : 'feed'} />
              {t.kind === 'post' && (
                <button className="btn sm ghost" onClick={() => { onClose(); go({ name: 'cliente', id: t.clientId! }); }}>
                  Ficha en el feed de {client?.name}
                </button>
              )}
            </div>
            {state.posts[t.id]?.metricool && (
              <p className={`note${state.posts[t.id].metricool!.ok ? '' : ' bad'}`} style={{ margin: '10px 0 0' }}>
                {state.posts[t.id].metricool!.ok ? 'Programado desde Sunshine' : 'Falló al programar'} · {new Date(state.posts[t.id].metricool!.at).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}
                {state.posts[t.id].metricool!.message ? ` · ${state.posts[t.id].metricool!.message}` : ''}
              </p>
            )}
            {pieceState(t) === 'omitida' && <p className="note" style={{ margin: '10px 0 0' }}>Quitada con la ✕: no cuenta como fallo.</p>}
          </div>
        )}
        {isPiece(t) && client && <FromPlan state={state} taskId={t.id} client={client} onClose={onClose} />}
        {!isPiece(t) && t.action === 'crear' && itemsOf(state, t).length === 1 && (
          <div className="chips-row">
            <button className="btn sm" onClick={() => openPublisher({ taskId: itemsOf(state, t)[0].id })}><CalendarCheck />Programar en Metricool</button>
            <CanvaButtons client={client} only={t.kind === 'story' ? 'stories' : 'feed'} />
          </div>
        )}
        {isBatch(t) && t.scope && (
          <div className="card" style={{ padding: '6px 14px' }}>
            <BatchRow t={t} showClient={false} defaultOpen />
          </div>
        )}
        {t.shootId && <button className="btn sm" onClick={() => { onClose(); go({ name: 'rodajes' }); }}>Ver ficha del rodaje</button>}

        <NotesPanel task={t} />

        <Field label="Título">
          <input className="input" value={draft.title} onChange={(e) => set({ title: e.target.value })} />
        </Field>
        <div className="row2">
          <Field label="Fecha">
            <input className="input" type="date" value={draft.date} onChange={(e) => e.target.value && set({ date: e.target.value })} />
          </Field>
          <Field label="Hora (opcional)">
            <input className="input" type="time" value={draft.time ?? ''} onChange={(e) => set({ time: e.target.value })} />
          </Field>
        </div>
        <Field label="Responsable">
          <AssigneeSeg value={draft.assignee} onChange={(a) => set({ assignee: a })} />
        </Field>
        <Field label="Descripción">
          <textarea className="textarea" value={draft.note ?? ''} onChange={(e) => set({ note: e.target.value })} />
        </Field>
        <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 14 }}>
          <input type="checkbox" checked={!!draft.priority} onChange={(e) => set({ priority: e.target.checked })} /> Marcar como prioridad
        </label>
        {t.ruleId && (
          <p className="note">Esta tarea la genera una automatización. Lo que cambies aquí solo afecta a este día; la regla no se modifica.</p>
        )}
      </div>
    </Modal>
  );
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

/** Si la pieza viene de un plan de contenido: su texto y el botón para ver su hoja del PDF. */
function FromPlan({ state, taskId, client, onClose }: { state: AppState; taskId: string; client: Client; onClose: () => void }) {
  const [show, setShow] = useState(false);
  const card = state.posts[taskId];
  const fp = card?.fromPlan;
  const plan = fp ? state.plans.find((p) => p.id === fp.planId) : undefined;
  if (!card || !fp || !plan) return null;
  const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  return (
    <div className="card plan-from">
      <div className="plan-from-h">
        <small>Plan de contenido de {meses[Number(plan.month.slice(5, 7)) - 1]} · {fp.story ? `pack ${fp.idx + 1}` : `publicación ${fp.idx + 1}`}</small>
        <b>{card.title}</b>
      </div>
      {card.idea && <p className="plan-from-t">{card.idea}</p>}
      <div className="chips-row">
        <button className="btn sm primary" onClick={() => setShow((v) => !v)}><FileText />{show ? 'Ocultar la hoja' : 'Ver la hoja del plan'}</button>
        <button className="btn sm ghost" onClick={() => { onClose(); go({ name: 'plan', id: plan.id }); }}>Abrir el plan</button>
      </div>
      {show && (
        <div style={{ marginTop: 12 }}>
          <PlanSheetPage plan={withDays(state, plan)} client={client} page={planPageIndex(plan, fp.idx, fp.story)} />
        </div>
      )}
    </div>
  );
}
