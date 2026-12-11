import { useState } from 'react';
import { Camera, Clapperboard, History, Plus, Trash2, Undo2, Users, X } from 'lucide-react';
import { openShootDay, openShootList } from '../components/ShootDay';
import { uid, useStore } from '../store/store';
import type { CheckItem, Meeting, Shoot } from '../domain/types';
import { fmtShort, todayISO } from '../domain/dates';
import { AssigneeSeg, Avatar, Field, Modal, TileRow, toast } from '../components/ui';

function Checklist({ items, onChange, placeholder }: { items: CheckItem[]; onChange: (i: CheckItem[]) => void; placeholder: string }) {
  const [txt, setTxt] = useState('');
  return (
    <div className="checklist">
      {items.map((it) => (
        <div className={`ci${it.done ? ' done' : ''}`} key={it.id}>
          <input type="checkbox" checked={it.done} onChange={(e) => onChange(items.map((x) => (x.id === it.id ? { ...x, done: e.target.checked } : x)))} aria-label="Hecho" />
          <input type="text" value={it.text} onChange={(e) => onChange(items.map((x) => (x.id === it.id ? { ...x, text: e.target.value } : x)))} />
          <button className="icon-btn ghost" style={{ width: 32, height: 32 }} onClick={() => onChange(items.filter((x) => x.id !== it.id))} aria-label="Quitar"><X /></button>
        </div>
      ))}
      <form
        style={{ display: 'flex', gap: 6 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!txt.trim()) return;
          onChange([...items, { id: uid(), text: txt.trim(), done: false }]);
          setTxt('');
        }}
      >
        <input className="input" style={{ minHeight: 38 }} value={txt} placeholder={placeholder} onChange={(e) => setTxt(e.target.value)} />
        <button className="btn sm">Añadir</button>
      </form>
    </div>
  );
}

export function ShootSheet({ id, clientId, onClose }: { id?: string; clientId?: string; onClose: () => void }) {
  const { state, api } = useStore();
  const existing = state.shoots.find((s) => s.id === id);
  const [s, setS] = useState<Shoot>(
    existing ?? {
      id: uid(), title: '', clientId, date: todayISO(), responsible: 'sergio', shots: [], gear: [], prep: [], onSet: [],
    },
  );
  const [confirm, setConfirm] = useState(false);
  const set = (p: Partial<Shoot>) => setS({ ...s, ...p });
  const save = () => {
    api.upsertShoot({ ...s, title: s.title.trim() || 'Rodaje' });
    toast(existing ? 'Rodaje guardado' : 'Rodaje creado y añadido al calendario');
    onClose();
  };
  const area = (k: keyof Shoot, l: string) => (
    <Field label={l}><textarea className="textarea" style={{ minHeight: 64 }} value={(s[k] as string) ?? ''} onChange={(e) => set({ [k]: e.target.value } as Partial<Shoot>)} /></Field>
  );
  return (
    <Modal
      wide
      title={existing ? s.title || 'Rodaje' : 'Nuevo rodaje'}
      onClose={onClose}
      footer={
        <>
          {existing && (confirm ? (
            <div className="left" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span style={{ fontSize: 13 }}>¿Eliminar?</span>
              <button className="btn sm danger" onClick={() => { api.deleteShoot(s.id); onClose(); }}>Sí</button>
              <button className="btn sm ghost" onClick={() => setConfirm(false)}>No</button>
            </div>
          ) : <button className="btn ghost danger left" onClick={() => setConfirm(true)}><Trash2 />Eliminar</button>)}
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn primary" onClick={save}>Guardar</button>
        </>
      }
    >
      <div className="grid g2" style={{ alignItems: 'start' }}>
        <div className="form">
          <Field label="Título"><input className="input" value={s.title} onChange={(e) => set({ title: e.target.value })} autoFocus={!existing} /></Field>
          <Field label="Cliente">
            <select className="select" value={s.clientId ?? ''} onChange={(e) => set({ clientId: e.target.value || undefined })}>
              <option value="">Sin cliente</option>
              {state.clients.filter((c) => !c.archived).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <div className="row2">
            <Field label="Fecha"><input className="input" type="date" value={s.date} onChange={(e) => e.target.value && set({ date: e.target.value })} /></Field>
            <Field label="Hora"><input className="input" type="time" value={s.time ?? ''} onChange={(e) => set({ time: e.target.value || undefined })} /></Field>
          </div>
          {existing && (
            <button type="button" className="btn" onClick={() => { onClose(); openShootList(existing.id); }}>Lista para el cliente (lo que tiene que tener listo)</button>
          )}
          <Field label="Hasta (más o menos)"><input className="input" type="time" value={s.until ?? ''} onChange={(e) => set({ until: e.target.value || undefined })} /></Field>
          {existing?.moved?.length ? (
            <div className="callout">
              <span>Para dejar libre este día se movieron {existing.moved.length} {existing.moved.length === 1 ? 'tarea' : 'tareas'}.</span>
              <button className="btn sm" type="button" onClick={() => { api.undoShootMoves(existing.id); setS({ ...s, moved: undefined }); toast('Las tareas han vuelto a su día'); }}><Undo2 />Devolverlas a su día</button>
            </div>
          ) : null}
          <Field label="Localización"><input className="input" value={s.location ?? ''} onChange={(e) => set({ location: e.target.value })} /></Field>
          <Field label="Responsable"><AssigneeSeg value={s.responsible} onChange={(r) => set({ responsible: r })} /></Field>
          {area('goal', 'Objetivo')}
          {area('contents', 'Contenidos que se van a grabar')}
          {area('scripts', 'Guiones')}
          {area('refs', 'Referencias visuales (enlaces)')}
          {area('notes', 'Observaciones')}
        </div>
        <div className="form">
          <div><div className="label">Listado de planos</div><Checklist items={s.shots} onChange={(shots) => set({ shots })} placeholder="Nuevo plano" /></div>
          <div><div className="label">Material necesario</div><Checklist items={s.gear} onChange={(gear) => set({ gear })} placeholder="Cámara, luces…" /></div>
          <div><div className="label">Checklist de preparación</div><Checklist items={s.prep} onChange={(prep) => set({ prep })} placeholder="Confirmar con el cliente…" /></div>
          <div><div className="label">Checklist durante el rodaje</div><Checklist items={s.onSet} onChange={(onSet) => set({ onSet })} placeholder="Grabar recursos de ambiente…" /></div>
        </div>
      </div>
    </Modal>
  );
}

function MeetingSheet({ id, onClose }: { id?: string; onClose: () => void }) {
  const { state, api } = useStore();
  const existing = state.meetings.find((m) => m.id === id);
  const [m, setM] = useState<Meeting>(existing ?? { id: uid(), title: '', date: todayISO(), responsible: 'ambos' });
  const set = (p: Partial<Meeting>) => setM({ ...m, ...p });
  return (
    <Modal
      title={existing ? m.title || 'Reunión' : 'Nueva reunión'}
      onClose={onClose}
      footer={
        <>
          {existing && <button className="btn ghost danger left" onClick={() => { api.deleteMeeting(m.id); onClose(); }}><Trash2 />Eliminar</button>}
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn primary" onClick={() => { api.upsertMeeting({ ...m, title: m.title.trim() || 'Reunión' }); toast('Reunión guardada'); onClose(); }}>Guardar</button>
        </>
      }
    >
      <div className="form">
        <Field label="Título"><input className="input" value={m.title} onChange={(e) => set({ title: e.target.value })} autoFocus={!existing} /></Field>
        <Field label="Cliente">
          <select className="select" value={m.clientId ?? ''} onChange={(e) => set({ clientId: e.target.value || undefined })}>
            <option value="">Sin cliente</option>
            {state.clients.filter((c) => !c.archived).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <div className="row2">
          <Field label="Fecha"><input className="input" type="date" value={m.date} onChange={(e) => e.target.value && set({ date: e.target.value })} /></Field>
          <Field label="Hora"><input className="input" type="time" value={m.time ?? ''} onChange={(e) => set({ time: e.target.value || undefined })} /></Field>
        </div>
        <Field label="Lugar"><input className="input" value={m.place ?? ''} onChange={(e) => set({ place: e.target.value })} /></Field>
        <Field label="Responsable"><AssigneeSeg value={m.responsible} onChange={(r) => set({ responsible: r })} /></Field>
        <Field label="Notas"><textarea className="textarea" value={m.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

export default function Shoots({ embedded }: { embedded?: boolean } = {}) {
  const { state, today } = useStore();
  const [shoot, setShoot] = useState<string | 'new' | null>(null);
  const [meeting, setMeeting] = useState<string | 'new' | null>(null);
  const [past, setPast] = useState(false);
  const shoots = state.shoots.filter((s) => (past ? s.date < today : s.date >= today)).sort((a, b) => (past ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)));
  const meetings = state.meetings.filter((s) => (past ? s.date < today : s.date >= today)).sort((a, b) => (past ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)));
  const client = (id?: string) => state.clients.find((c) => c.id === id);

  const done = (s: Shoot) => {
    const all = [...s.prep, ...s.onSet];
    return all.length ? `${all.filter((x) => x.done).length}/${all.length} checklist` : 'Sin checklist';
  };

  return (
    <>
      {embedded ? (
        <div className="card-h shoots-h" id="rodajes">
          <h2>Rodajes y reuniones</h2>
          <button className="btn ghost sm" onClick={() => setPast(!past)}><History />{past ? 'Ver próximos' : 'Ver anteriores'}</button>
        </div>
      ) : (
        <div className="page-head">
          <div>
            <p className="kicker">Semanas 3 y 4: rodajes, fotografía y reuniones</p>
            <h1>Rodajes y reuniones</h1>
          </div>
          <div className="actions">
            <button className="btn ghost sm" onClick={() => setPast(!past)}><History />{past ? 'Ver próximos' : 'Ver anteriores'}</button>
          </div>
        </div>
      )}
      <TileRow
        label="Nuevo"
        tiles={[
          { key: 'grabar', label: 'Hoy toca grabación', sub: 'Libera el día y ordena el plan', icon: Camera, c: '#5b7cff', onClick: () => openShootDay({}) },
          { key: 'rodaje', label: 'Nuevo rodaje', sub: 'Otro día, con su lista', icon: Clapperboard, c: '#ff7a45', onClick: () => setShoot('new') },
          { key: 'reunion', label: 'Nueva reunión', sub: 'Con hora y lugar', icon: Users, c: '#2fae8f', onClick: () => setMeeting('new') },
        ]}
      />
      <div className="grid g2" style={{ alignItems: 'start' }}>
        <section className="card">
          <div className="card-h"><h2>Rodajes</h2></div>
          {shoots.length === 0 && <div className="empty">{past ? 'Sin rodajes anteriores.' : 'No hay rodajes previstos.'}</div>}
          <div className="list">
            {shoots.map((s) => {
              const c = client(s.clientId);
              return (
                <div className="trow" key={s.id} onClick={() => setShoot(s.id)} style={{ cursor: 'pointer' }}>
                  <div className="body">
                    <div className="title">{s.title}</div>
                    <div className="meta">
                      {c && <span className={`chip sw-${c.swatch}`}>{c.name}</span>}
                      <span className="tag">{fmtShort(s.date)}{s.time ? ` · ${s.time}${s.until ? `–${s.until}` : ''}` : ''}{s.location ? ` · ${s.location}` : ''}</span>
                      <span className="tag">{done(s)} · {s.shots.length} planos</span>
                    </div>
                  </div>
                  <Avatar who={s.responsible} size="xs" />
                </div>
              );
            })}
          </div>
        </section>
        <section className="card">
          <div className="card-h"><h2>Reuniones</h2></div>
          {meetings.length === 0 && <div className="empty">{past ? 'Sin reuniones anteriores.' : 'No hay reuniones previstas.'}</div>}
          <div className="list">
            {meetings.map((m) => {
              const c = client(m.clientId);
              return (
                <div className="trow" key={m.id} onClick={() => setMeeting(m.id)} style={{ cursor: 'pointer' }}>
                  <div className="body">
                    <div className="title">{m.title}</div>
                    <div className="meta">
                      {c && <span className={`chip sw-${c.swatch}`}>{c.name}</span>}
                      <span className="tag">{fmtShort(m.date)}{m.time ? ` · ${m.time}` : ''}{m.place ? ` · ${m.place}` : ''}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
      {shoot && <ShootSheet id={shoot === 'new' ? undefined : shoot} onClose={() => setShoot(null)} />}
      {meeting && <MeetingSheet id={meeting === 'new' ? undefined : meeting} onClose={() => setMeeting(null)} />}
    </>
  );
}
