// Stories de reserva por marca: ideas que sirven cualquier día. Cuando una story está vacía, se propone una de aquí.
import { useState } from 'react';
import { Loader2, Plus, Sparkles, Trash2 } from 'lucide-react';
import { uid, useStore } from '../store/store';
import type { Client, StoryBankItem, Task } from '../domain/types';
import { fmtShort } from '../domain/dates';
import { storyBankIdeas } from '../lib/assistant';
import { Modal, toast } from './ui';

const KINDS = ['proceso', 'equipo', 'producto', 'detrás', 'encuesta', 'pregunta', 'local', 'otra'];
const KIND_LABEL: Record<string, string> = { proceso: 'Proceso', equipo: 'Equipo', producto: 'Producto', 'detrás': 'Detrás de cámaras', encuesta: 'Encuesta', pregunta: 'Pregunta', local: 'El local', otra: 'Otra' };

/** La que menos se ha usado (y hace más tiempo). */
export function nextFromBank(c: Client): StoryBankItem | undefined {
  const list = c.storyBank ?? [];
  return [...list].sort((a, b) => (a.used?.length ?? 0) - (b.used?.length ?? 0) || (a.used?.[a.used.length - 1] ?? '').localeCompare(b.used?.[b.used.length - 1] ?? ''))[0];
}

/** ¿Esta story está vacía (sin título ni idea) y sin hacer? */
export const isEmptyStory = (state: ReturnType<typeof useStore>['state'], t: Task) =>
  t.kind === 'story' && t.action === 'subir' && t.status === 'pendiente' && (t.prep ?? 'pendiente') === 'pendiente' && !state.posts[t.id]?.title && !state.posts[t.id]?.idea;

export function StoryBankEditor({ client }: { client: Client }) {
  const { state, api, today } = useStore();
  const [text, setText] = useState('');
  const [kind, setKind] = useState('proceso');
  const [busy, setBusy] = useState(false);
  const list = client.storyBank ?? [];
  const save = (storyBank: StoryBankItem[]) => api.updateClient(client.id, { storyBank });
  const add = () => {
    if (!text.trim()) return;
    save([...list, { id: uid(), text: text.trim(), kind }]);
    setText('');
  };
  const suggest = async () => {
    setBusy(true);
    try {
      const ideas = await storyBankIdeas(state, today, client.id);
      if (!ideas.length) throw new Error('Banano no ha propuesto ninguna');
      save([...list, ...ideas.map((x) => ({ id: uid(), text: String(x.text).slice(0, 200), kind: KINDS.includes(x.kind) ? x.kind : 'otra' }))]);
      toast(`${ideas.length} ideas añadidas a la reserva`);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card">
      <div className="card-h">
        <h2>Stories de reserva</h2>
        <button className="btn sm" disabled={busy} onClick={suggest}>{busy ? <Loader2 className="spin" /> : <Sparkles />}Que Banano proponga</button>
      </div>
      <p className="muted" style={{ marginTop: 0, fontSize: 13.5 }}>
        Ideas de {client.name} que sirven cualquier día. Cuando a una story le falta contenido, Sunshine os propone una de aquí (la que menos habéis usado).
      </p>
      <div className="list">
        {list.length === 0 && <div className="empty">Todavía no hay ninguna.</div>}
        {list.map((s) => (
          <div className="trow" key={s.id}>
            <div className="body" style={{ cursor: 'default' }}>
              <div className="title" style={{ fontWeight: 500 }}>{s.text}</div>
              <div className="meta">
                <span className="tag">{KIND_LABEL[s.kind ?? 'otra'] ?? 'Otra'}</span>
                <span className="tag">{s.used?.length ? `Usada ${s.used.length} ${s.used.length === 1 ? 'vez' : 'veces'} · la última el ${fmtShort(s.used[s.used.length - 1])}` : 'Sin usar'}</span>
              </div>
            </div>
            <button className="icon-btn ghost" aria-label="Quitar" onClick={() => save(list.filter((x) => x.id !== s.id))}><Trash2 /></button>
          </div>
        ))}
      </div>
      <form className="sb-add" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Ej.: Las manos de Rodri estirando una masa" />
        <select className="select" value={kind} onChange={(e) => setKind(e.target.value)}>
          {KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
        </select>
        <button className="btn" disabled={!text.trim()}><Plus />Añadir</button>
      </form>
    </section>
  );
}

/** Elegir una story de reserva para una story vacía. */
export function StoryBankPicker({ task, onClose }: { task: Task; onClose: () => void }) {
  const { state, api } = useStore();
  const client = state.clients.find((c) => c.id === task.clientId);
  if (!client) return null;
  const list = [...(client.storyBank ?? [])].sort((a, b) => (a.used?.length ?? 0) - (b.used?.length ?? 0));
  const use = (s: StoryBankItem) => {
    const card = state.posts[task.id] ?? { id: task.id, state: 'Idea' as const };
    api.upsertPost({ ...card, title: s.text.length > 60 ? s.text.slice(0, 57) + '…' : s.text, idea: s.text, state: card.state === 'Idea' ? 'Planificado' : card.state });
    api.updateClient(client.id, { storyBank: (client.storyBank ?? []).map((x) => (x.id === s.id ? { ...x, used: [...(x.used ?? []), task.date] } : x)) });
    toast('Story de reserva puesta');
    onClose();
  };
  return (
    <Modal title={`Story de reserva · ${client.name}`} sub={`Para la story del ${fmtShort(task.date)}. Primero las que menos habéis usado.`} onClose={onClose}>
      {list.length === 0 ? (
        <div className="empty">
          {client.name} aún no tiene stories de reserva.
          <a className="btn sm" href={`#cliente-${client.id}`} onClick={onClose}>Añadirlas en su ficha</a>
        </div>
      ) : (
        <div className="list">
          {list.map((s) => (
            <button className="trow sb-pick" key={s.id} onClick={() => use(s)}>
              <div className="body">
                <div className="title" style={{ fontWeight: 500 }}>{s.text}</div>
                <div className="meta"><span className="tag">{KIND_LABEL[s.kind ?? 'otra'] ?? 'Otra'} · {s.used?.length ? `usada ${s.used.length}` : 'sin usar'}</span></div>
              </div>
            </button>
          ))}
        </div>
      )}
    </Modal>
  );
}
