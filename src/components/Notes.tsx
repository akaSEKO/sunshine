import { Fragment, useEffect, useState } from 'react';
import { MessageCircle, Pin, Send, X } from 'lucide-react';
import type { Note, Task } from '../domain/types';
import { useStore } from '../store/store';
import { isUnread, noteTarget, notesOf, slotOf, taskLabel } from '../domain/selectors';
import { weekdayName } from '../domain/dates';
import { notifyPartner } from '../lib/notify';
import { Avatar } from './ui';

const URL_RE = /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/gi;

/** Texto con enlaces clicables (Pinterest, Canva, Drive…). */
export function Linkified({ text }: { text: string }) {
  const parts = text.split(URL_RE);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <a key={i} href={p} target="_blank" rel="noreferrer" className="note-link">
            {p.replace(/^https?:\/\/(www\.)?/, '').slice(0, 48)}
            {p.replace(/^https?:\/\/(www\.)?/, '').length > 48 ? '…' : ''}
          </a>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}

function when(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const t = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  return sameDay ? t : `${d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} · ${t}`;
}

export function NotesPanel({ task }: { task: Task }) {
  const { state, api } = useStore();
  const me = state.currentUser;
  const target = noteTarget(state, task);
  const { permanent, temporal } = notesOf(state, task);
  const [perm, setPerm] = useState(permanent?.text ?? '');
  const [editingPerm, setEditingPerm] = useState(false);
  const [text, setText] = useState('');
  const recurring = !!target.ruleId;
  const label = taskLabel(state, target);

  useEffect(() => {
    api.markNotesRead(task);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.id, temporal.length, permanent?.updatedAt]);

  useEffect(() => {
    if (!editingPerm) setPerm(permanent?.text ?? '');
  }, [permanent?.text, editingPerm]);

  const savePerm = () => {
    setEditingPerm(false);
    if ((permanent?.text ?? '') === perm.trim()) return;
    api.setPermanent(task, perm);
    if (perm.trim()) notifyPartner({ type: 'permanente', taskId: target.id, taskTitle: label, text: perm.trim() });
  };
  const send = () => {
    const v = text.trim();
    if (!v) return;
    api.addNote(task, v);
    setText('');
    notifyPartner({ type: 'nota', taskId: target.id, taskTitle: label, text: v });
  };

  return (
    <div className="notes">
      <div className={`perm${permanent ? ' has' : ''}`}>
        <Pin aria-hidden="true" />
        <div style={{ flex: 1 }}>
          <div className="perm-h">
            Nota permanente
            <span>{recurring ? `se repite cada ${weekdayName(new Date(target.date + 'T12:00').getDay())}` : 'fija en esta tarea'}</span>
          </div>
          <input
            className="perm-input"
            value={perm}
            placeholder={recurring ? 'Ej.: Plato de pasta' : 'Añadir nota fija'}
            onFocus={() => setEditingPerm(true)}
            onChange={(e) => setPerm(e.target.value)}
            onBlur={savePerm}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            aria-label="Nota permanente"
          />
        </div>
      </div>

      <div className="thread">
        <div className="thread-h">
          <MessageCircle aria-hidden="true" />
          Notas de este día
          <span>solo para esta {target.kind === 'story' ? 'story' : target.kind === 'post' ? 'publicación' : 'tarea'}</span>
        </div>
        {temporal.length === 0 && <p className="muted" style={{ fontSize: 13, margin: '4px 0 8px' }}>Ideas, cambios, referencias o enlaces de Pinterest para esta vez.</p>}
        {temporal.map((n) => (
          <Bubble key={n.id} n={n} mine={n.author === me} onDelete={() => api.deleteNote(n.id)} />
        ))}
        <div className="composer">
          <textarea
            className="textarea"
            rows={2}
            value={text}
            placeholder={`Escribe a ${me === 'jenni' ? 'Sergio' : 'Jenni'}…`}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send();
            }}
          />
          <button className="icon-btn" style={{ background: 'var(--ink)', color: 'var(--bg)', borderColor: 'var(--ink)' }} onClick={send} disabled={!text.trim()} aria-label="Enviar nota">
            <Send />
          </button>
        </div>
      </div>
    </div>
  );
}

function Bubble({ n, mine, onDelete }: { n: Note; mine: boolean; onDelete: () => void }) {
  return (
    <div className={`bubble${mine && !n.byClient ? ' mine' : ''}${n.byClient ? ' from-client' : ''}`}>
      {n.byClient ? <span className="avatar xs client-av">{n.byClient.charAt(0)}</span> : <Avatar who={n.author} size="xs" />}
      <div className="b">
        <div className="bh">
          <b>{n.byClient ? `${n.byClient} (cliente)` : n.author === 'jenni' ? 'Jenni' : 'Sergio'}</b>
          <span>{when(n.createdAt)}</span>
          {mine && (
            <button onClick={onDelete} aria-label="Borrar nota">
              <X />
            </button>
          )}
        </div>
        <p>
          <Linkified text={n.text} />
        </p>
      </div>
    </div>
  );
}

/** Indicadores en las filas: nota permanente y nº de notas (con punto si hay sin leer). */
export function NoteBadges({ t }: { t: Task }) {
  const { state } = useStore();
  const { permanent, temporal } = notesOf(state, t);
  const me = state.currentUser;
  const unread = temporal.some((n) => isUnread(n, me)) || (permanent ? isUnread(permanent, me) : false);
  if (!permanent && !temporal.length) return null;
  return (
    <>
      {permanent && (
        <span className="tag pin" title="Nota permanente">
          <Pin />
          {permanent.text}
        </span>
      )}
      {temporal.length > 0 && (
        <span className={`tag notes-count${unread ? ' unread' : ''}`} title={unread ? 'Notas sin leer' : 'Notas'}>
          <MessageCircle />
          {temporal.length}
        </span>
      )}
    </>
  );
}

export { slotOf };
