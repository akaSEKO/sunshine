import { useState } from 'react';
import { Plus } from 'lucide-react';
import { uid, useStore } from '../store/store';
import type { Assignee, Client, Rule, Swatch } from '../domain/types';
import { isDone, weekRange } from '../domain/selectors';
import { addDays, todayISO, weekdayName } from '../domain/dates';
import { AssigneeSeg, DaysPicker, Field, Modal, SwatchPicker, SWATCHES, toast } from '../components/ui';
import { go } from '../router';
import { Media } from '../lib/media';

export default function Clients() {
  const { state, today } = useStore();
  const [adding, setAdding] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const all = Object.values(state.tasks);
  const wk = weekRange(today);
  const list = state.clients.filter((c) => !!c.archived === showArchived);

  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">{state.clients.filter((c) => !c.archived).length} clientes activos</p>
          <h1>Clientes</h1>
        </div>
        <div className="actions">
          <button className="btn" onClick={() => setShowArchived(!showArchived)}>{showArchived ? 'Ver activos' : 'Ver archivados'}</button>
          <button className="btn primary" onClick={() => setAdding(true)}><Plus />Añadir cliente</button>
        </div>
      </div>

      <div className="grid g3">
        {list.map((c) => {
          const mine = all.filter((t) => t.clientId === c.id);
          const toCreate = mine.filter((t) => t.action === 'crear' && t.date <= addDays(today, 6) && !isDone(state, t)).length;
          const weekPieces = mine.filter((t) => t.action === 'subir' && (t.kind === 'story' || t.kind === 'post') && t.date >= wk.from && t.date <= wk.to && t.status !== 'omitida');
          const ready = weekPieces.filter((t) => t.status === 'hecha' || t.prep === 'programada').length;
          const posts = state.rules.filter((r) => r.clientId === c.id && r.type === 'post' && r.active).flatMap((r) => r.days);
          return (
            <a key={c.id} className={`client-card sw-${c.swatch}`} href={`#cliente-${c.id}`}>
              <div className="top">
                <div>
                  <h3>{c.name}</h3>
                  <div className="k">{c.kind}{c.owner !== 'ambos' ? ` · solo ${c.owner === 'jenni' ? 'Jenni' : 'Sergio'}` : ''}</div>
                </div>
                {c.logo ? <Media className="logo" src={c.logo} alt="" /> : <span className="logo">{c.name.charAt(0)}</span>}
              </div>
              <div className="k">Posts: {posts.length ? [1, 2, 3, 4, 5, 6, 0].filter((d) => posts.includes(d)).map(weekdayName).join(' y ') : 'sin días fijos'}</div>
              <div className="nums">
                <div><b>{toCreate}</b><span>por crear (7 días)</span></div>
                <div><b>{ready}/{weekPieces.length}</b><span>listo esta semana</span></div>
              </div>
            </a>
          );
        })}
        {!showArchived && (
          <button className="client-card add" onClick={() => setAdding(true)}>
            <Plus />
            Añadir cliente
          </button>
        )}
        {showArchived && list.length === 0 && <div className="empty">No hay clientes archivados.</div>}
      </div>
      {adding && <NewClient onClose={() => setAdding(false)} />}
    </>
  );
}

function slug(s: string) {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || uid();
}

export function NewClient({ onClose }: { onClose: () => void }) {
  const { state, api } = useStore();
  const used = new Set(state.clients.map((c) => c.swatch));
  const [name, setName] = useState('');
  const [kind, setKind] = useState('');
  const [swatch, setSwatch] = useState<Swatch>(SWATCHES.find((s) => !used.has(s)) ?? 'sand');
  const [owner, setOwner] = useState<Assignee>('ambos');
  const [postDays, setPostDays] = useState<number[]>([]);
  const [storyDays, setStoryDays] = useState<number[]>([]);
  const [storyTime, setStoryTime] = useState('');
  const [closed, setClosed] = useState<number[]>([]);
  const [prodDay, setProdDay] = useState(1);
  const [hours, setHours] = useState('');
  const [services, setServices] = useState('');
  const [instructions, setInstructions] = useState('');

  const save = () => {
    let id = slug(name);
    if (state.clients.some((c) => c.id === id)) id = `${id}-${uid().slice(0, 4)}`;
    const client: Client = {
      id, name: name.trim(), kind: kind.trim(), swatch, owner, closedDays: closed, productionDay: prodDay,
      hours, services, instructions, createdAt: todayISO(),
    };
    const rules: Rule[] = [];
    if (storyDays.length)
      rules.push({ id: `${id}-story`, type: 'story', clientId: id, title: 'Story', days: storyDays, time: storyTime || undefined, timeMode: storyTime ? 'antes' : undefined, assignee: owner, active: true });
    if (postDays.length) rules.push({ id: `${id}-post`, type: 'post', clientId: id, title: 'Post', days: postDays, assignee: owner, active: true });
    api.addClient(client, rules);
    toast(`${client.name} añadido con su espacio de trabajo`);
    onClose();
    go({ name: 'cliente', id });
  };

  return (
    <Modal
      title="Nuevo cliente"
      sub="Se crea su espacio (ficha, feed, ideas, rodajes) y sus tareas recurrentes."
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn primary" disabled={!name.trim()} onClick={save}>Crear cliente</button>
        </>
      }
    >
      <div className="form">
        <div className="row2">
          <Field label="Nombre"><input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
          <Field label="Tipo de negocio"><input className="input" value={kind} onChange={(e) => setKind(e.target.value)} placeholder="Restaurante, clínica…" /></Field>
        </div>
        <Field label="Color identificativo"><SwatchPicker value={swatch} onChange={setSwatch} /></Field>
        <Field label="Responsable"><AssigneeSeg value={owner} onChange={setOwner} /></Field>
        <Field label="Días de subida de posts"><DaysPicker value={postDays} onChange={setPostDays} /></Field>
        <Field label="Días de stories (se pueden quitar con la ✕ cada día)"><DaysPicker value={storyDays} onChange={setStoryDays} /></Field>
        <div className="row2">
          <Field label="Stories antes de (opcional)"><input className="input" type="time" value={storyTime} onChange={(e) => setStoryTime(e.target.value)} /></Field>
          <Field label="Día para crear su contenido">
            <select className="select" value={prodDay} onChange={(e) => setProdDay(Number(e.target.value))}>
              {[1, 2, 3, 4].map((d) => <option key={d} value={d}>{weekdayName(d)}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Días de cierre"><DaysPicker value={closed} onChange={setClosed} /></Field>
        <Field label="Horarios"><input className="input" value={hours} onChange={(e) => setHours(e.target.value)} /></Field>
        <Field label="Servicios"><input className="input" value={services} onChange={(e) => setServices(e.target.value)} /></Field>
        <Field label="Reglas e instrucciones específicas"><textarea className="textarea" value={instructions} onChange={(e) => setInstructions(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
