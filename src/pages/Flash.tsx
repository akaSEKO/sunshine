import { useState } from 'react';
import { Archive, ArchiveRestore, ListPlus, Lightbulb, Trash2 } from 'lucide-react';
import { useStore } from '../store/store';
import type { Assignee, FlashNote } from '../domain/types';
import { todayISO } from '../domain/dates';
import { AssigneeSeg, Field, Modal, Seg, toast } from '../components/ui';
import { AttachmentChips, FlashComposer } from '../components/Flash';
import { ASSIGNEE_LABEL } from '../domain/selectors';

/** Notas rápidas (antes «Ideas Flash»): ahora viven dentro de la Biblioteca. */
export default function Flash({ embedded }: { embedded?: boolean } = {}) {
  const { state } = useStore();
  const [filter, setFilter] = useState<'inbox' | 'todas' | 'archivadas'>('inbox');
  const [open, setOpen] = useState(!embedded);
  const list = state.flash.filter((f) => (filter === 'archivadas' ? f.archived : !f.archived && (filter === 'todas' || (!f.clientId && !f.assignee))));
  const inbox = state.flash.filter((f) => !f.archived && !f.clientId && !f.assignee).length;
  if (embedded && !open)
    return (
      <section className="card flash-mini">
        <FlashComposer />
        {state.flash.some((f) => !f.archived) && <button type="button" className="linklike" onClick={() => setOpen(true)}>Ver las notas rápidas{inbox ? ` (${inbox} sin clasificar)` : ''}</button>}
      </section>
    );
  return (
    <>
      {!embedded && (
        <div className="page-head">
          <div>
            <p className="kicker">Apuntar rápido, ordenar después</p>
            <h1>Notas rápidas</h1>
          </div>
        </div>
      )}
      <section className="card">
        <FlashComposer />
        {embedded && <button type="button" className="linklike" onClick={() => setOpen(false)}>Ocultar las notas</button>}
      </section>
      <div className="cal-tools" style={{ marginTop: 18 }}>
        <Seg value={filter} onChange={setFilter} options={[{ v: 'inbox', l: 'Sin clasificar' }, { v: 'todas', l: 'Activas' }, { v: 'archivadas', l: 'Archivadas' }]} />
      </div>
      <div className="grid g2">
        {list.map((f) => <FlashCard key={f.id} f={f} />)}
      </div>
      {list.length === 0 && <div className="empty">{filter === 'inbox' ? 'Nada sin clasificar.' : 'No hay notas aquí.'}</div>}
    </>
  );
}

function FlashCard({ f }: { f: FlashNote }) {
  const { state, api } = useStore();
  const [toTask, setToTask] = useState(false);
  const [toIdea, setToIdea] = useState(false);
  const client = state.clients.find((c) => c.id === f.clientId);
  const when = new Date(f.createdAt);
  return (
    <div className={`flash-card${client ? ` sw-${client.swatch}` : ''}`}>
      <div className="muted" style={{ fontSize: 12 }}>
        {ASSIGNEE_LABEL[f.createdBy]} · {when.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} {when.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}
        {f.convertedTo && ` · convertida en ${f.convertedTo}`}
      </div>
      {f.text && <p>{f.text}</p>}
      <AttachmentChips items={f.attachments} />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <select className="select" style={{ minHeight: 34, fontSize: 13, width: 'auto' }} value={f.clientId ?? ''} onChange={(e) => api.updateFlash(f.id, { clientId: e.target.value || undefined })} aria-label="Cliente">
          <option value="">Sin cliente</option>
          {state.clients.filter((c) => !c.archived).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select className="select" style={{ minHeight: 34, fontSize: 13, width: 'auto' }} value={f.assignee ?? ''} onChange={(e) => api.updateFlash(f.id, { assignee: (e.target.value || undefined) as Assignee | undefined })} aria-label="Responsable">
          <option value="">Sin responsable</option>
          <option value="jenni">Jenni</option>
          <option value="sergio">Sergio</option>
          <option value="ambos">Ambos</option>
        </select>
      </div>
      <div className="acts">
        {!f.archived && <button className="btn sm" onClick={() => setToTask(true)}><ListPlus />Tarea</button>}
        {!f.archived && <button className="btn sm" onClick={() => setToIdea(true)}><Lightbulb />Idea de contenido</button>}
        <button className="btn sm ghost" onClick={() => api.updateFlash(f.id, { archived: !f.archived })}>{f.archived ? <><ArchiveRestore />Recuperar</> : <><Archive />Archivar</>}</button>
        <button className="btn sm ghost danger" onClick={() => { api.removeFlash(f.id); toast('Nota eliminada'); }}><Trash2 /></button>
      </div>
      {toTask && <ToTask f={f} onClose={() => setToTask(false)} />}
      {toIdea && <ToIdea f={f} onClose={() => setToIdea(false)} />}
    </div>
  );
}

function ToTask({ f, onClose }: { f: FlashNote; onClose: () => void }) {
  const { state, api } = useStore();
  const [d, setD] = useState(todayISO());
  const [who, setWho] = useState<Assignee>(f.assignee ?? state.currentUser);
  return (
    <Modal title="Convertir en tarea" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" onClick={() => { api.flashToTask(f.id, d, who); toast('Tarea creada'); onClose(); }}>Crear tarea</button></>}>
      <div className="form">
        <p className="note" style={{ margin: 0 }}>{f.text.slice(0, 140) || 'Nota con adjuntos'}</p>
        <Field label="Fecha"><input className="input" type="date" value={d} onChange={(e) => e.target.value && setD(e.target.value)} /></Field>
        <Field label="Responsable"><AssigneeSeg value={who} onChange={setWho} /></Field>
      </div>
    </Modal>
  );
}

function ToIdea({ f, onClose }: { f: FlashNote; onClose: () => void }) {
  const { state, api } = useStore();
  const [client, setClient] = useState(f.clientId ?? '');
  return (
    <Modal title="Convertir en idea de contenido" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={!client} onClick={() => { api.flashToIdea(f.id, client); toast('Idea añadida al cliente'); onClose(); }}>Guardar</button></>}>
      <Field label="Cliente">
        <select className="select" value={client} onChange={(e) => setClient(e.target.value)}>
          <option value="">Elegir cliente</option>
          {state.clients.filter((c) => !c.archived).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </Field>
    </Modal>
  );
}
