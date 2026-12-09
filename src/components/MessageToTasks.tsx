// «Mensaje de un cliente»: se pega un WhatsApp o un audio transcrito y Banano lo convierte en tareas (se revisan antes).
import { useState } from 'react';
import { Check, Copy, Loader2, Sparkles, Trash2 } from 'lucide-react';
import { uid, useStore } from '../store/store';
import type { Assignee, TaskKind } from '../domain/types';
import { tasksFromMessage, type MessageTask } from '../lib/assistant';
import { notifyPartner } from '../lib/notify';
import { AssigneeSeg, Field, Modal, toast } from './ui';

const KINDS: { v: MessageTask['kind']; l: string }[] = [
  { v: 'otra', l: 'Tarea' },
  { v: 'post', l: 'Post' },
  { v: 'story', l: 'Story' },
  { v: 'reunion', l: 'Reunión' },
  { v: 'rodaje', l: 'Rodaje' },
];

interface Draft extends MessageTask { on: boolean; key: string }

export function MessageToTasks({ onClose, clientId }: { onClose: () => void; clientId?: string }) {
  const { state, api, today } = useStore();
  const clients = state.clients.filter((c) => !c.archived);
  const [text, setText] = useState('');
  const [client, setClient] = useState(clientId ?? '');
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [reply, setReply] = useState('');

  const read = async () => {
    setBusy(true);
    try {
      const r = await tasksFromMessage(state, today, text, client || undefined);
      if (!r.tasks.length) throw new Error('No he encontrado nada que hacer en ese mensaje');
      const owner = (cid?: string) => {
        const c = clients.find((x) => x.id === cid);
        return c?.owner === 'jenni' || c?.owner === 'sergio' ? c.owner : undefined;
      };
      setDrafts(
        r.tasks.map((t) => {
          const cid = clients.some((c) => c.id === t.clientId) ? t.clientId : client || undefined;
          return {
            ...t, clientId: cid, key: uid(), on: true,
            date: /^\d{4}-\d{2}-\d{2}$/.test(t.date) ? t.date : today,
            assignee: owner(cid) ?? (['jenni', 'sergio', 'ambos'].includes(t.assignee ?? '') ? t.assignee : 'ambos'),
          };
        }),
      );
      setReply(r.reply ?? '');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const set = (k: string, p: Partial<Draft>) => setDrafts((ds) => ds && ds.map((d) => (d.key === k ? { ...d, ...p } : d)));
  const create = () => {
    if (!drafts) return;
    let n = 0;
    for (const d of drafts) {
      if (!d.on || !d.title.trim()) continue;
      const id = uid();
      api.addTask({
        id, kind: d.kind as TaskKind, action: null, title: d.title.trim().slice(0, 90), clientId: d.clientId, date: d.date,
        time: d.time || undefined, timeMode: d.time ? 'a las' : undefined, assignee: (d.assignee ?? 'ambos') as Assignee, note: d.note || undefined,
      });
      if (d.assignee && d.assignee !== state.currentUser && d.assignee !== 'ambos') notifyPartner({ type: 'asignada', taskId: id, taskTitle: d.title, to: d.assignee });
      n++;
    }
    toast(`${n} ${n === 1 ? 'tarea creada' : 'tareas creadas'}`);
    onClose();
  };
  const copyReply = async () => {
    try {
      await navigator.clipboard.writeText(reply);
      toast('Respuesta copiada');
    } catch {
      toast('No se ha podido copiar');
    }
  };

  return (
    <Modal
      wide
      title="Mensaje de un cliente"
      sub="Pega el WhatsApp, el correo o el audio transcrito: Banano saca las tareas con su fecha y su marca. Las revisas antes de crearlas."
      onClose={onClose}
      footer={
        drafts ? (
          <>
            <button className="btn" onClick={() => setDrafts(null)}>Volver al mensaje</button>
            <button className="btn primary" disabled={!drafts.some((d) => d.on)} onClick={create}><Check />Crear {drafts.filter((d) => d.on).length}</button>
          </>
        ) : (
          <>
            <button className="btn" onClick={onClose}>Cancelar</button>
            <button className="btn primary" disabled={!text.trim() || busy} onClick={read}>{busy ? <Loader2 className="spin" /> : <Sparkles />}{busy ? 'Leyendo…' : 'Sacar las tareas'}</button>
          </>
        )
      }
    >
      {!drafts ? (
        <div className="form">
          <Field label="Marca (si no la elegís, Banano la deduce)">
            <select className="select" value={client} onChange={(e) => setClient(e.target.value)}>
              <option value="">La que diga el mensaje</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Mensaje">
            <textarea className="textarea" style={{ minHeight: 180 }} autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="«Hola chicos, para el viernes necesitaría una story del menú nuevo y cambiar la foto del perfil…»" />
          </Field>
        </div>
      ) : (
        <div className="mt-list">
          {drafts.map((d) => (
            <div className={`mt-item${d.on ? '' : ' off'}`} key={d.key}>
              <div className="mt-h">
                <input type="checkbox" checked={d.on} onChange={(e) => set(d.key, { on: e.target.checked })} aria-label="Crear esta tarea" />
                <input className="input mt-title" value={d.title} onChange={(e) => set(d.key, { title: e.target.value })} />
                <button className="icon-btn ghost" aria-label="Quitar" onClick={() => setDrafts(drafts.filter((x) => x.key !== d.key))}><Trash2 /></button>
              </div>
              <div className="mt-row">
                <select className="select" value={d.clientId ?? ''} onChange={(e) => set(d.key, { clientId: e.target.value || undefined })}>
                  <option value="">Sin marca</option>
                  {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <select className="select" value={d.kind} onChange={(e) => set(d.key, { kind: e.target.value as Draft['kind'] })}>
                  {KINDS.map((k) => <option key={k.v} value={k.v}>{k.l}</option>)}
                </select>
                <input className="input" type="date" value={d.date} onChange={(e) => e.target.value && set(d.key, { date: e.target.value })} />
                <input className="input" type="time" value={d.time ?? ''} onChange={(e) => set(d.key, { time: e.target.value || undefined })} />
              </div>
              <AssigneeSeg value={(d.assignee ?? 'ambos') as Assignee} onChange={(a) => set(d.key, { assignee: a })} />
              {d.note && <p className="mt-note">{d.note}</p>}
            </div>
          ))}
          {reply && (
            <div className="callout">
              <b>Respuesta para el cliente</b>
              <span style={{ whiteSpace: 'pre-wrap' }}>{reply}</span>
              <div><button className="btn sm" onClick={copyReply}><Copy />Copiar</button></div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
