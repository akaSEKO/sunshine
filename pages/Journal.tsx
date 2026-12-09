import { useEffect, useMemo, useState } from 'react';
import { Bell, BellOff, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Lock, Pencil, Plus, Settings2, Trash2 } from 'lucide-react';
import { useStore, uid } from '../store/store';
import type { JournalEntry, JournalSettings, RoutineBlock, Swatch } from '../domain/types';
import { addDays, capitalize, fmtLong, weekday, WD_LETTER, type ISODate } from '../domain/dates';
import { DaysPicker, Field, Modal, Seg, SwatchPicker, toast } from '../components/ui';

const DEFAULT_PROMPTS: JournalSettings['prompts'] = [
  { id: 'prioridad', label: 'Mi prioridad de hoy', on: true },
  { id: 'gracias', label: '¿Qué agradezco hoy?', on: true },
  { id: 'bien', label: '¿Qué ha salido bien?', on: true },
  { id: 'aprendi', label: '¿Qué he aprendido?', on: false },
  { id: 'mejorar', label: '¿Qué haría distinto mañana?', on: false },
  { id: 'libre', label: 'Notas libres', on: true },
];
const MOODS = ['😞', '😕', '😐', '🙂', '😄'];
const BEFORE = [0, 5, 10, 15, 30, 60];
const ORDER = [1, 2, 3, 4, 5, 6, 0];

const nowHM = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const byTime = (a: RoutineBlock, b: RoutineBlock) => (a.start ?? '99:99').localeCompare(b.start ?? '99:99') || a.order - b.order;

export function useJournal() {
  const { state } = useStore();
  const me = state.currentUser;
  const mine = state.personal.filter((d) => d.owner === me);
  const blocks = mine.filter((d): d is RoutineBlock => d.kind === 'bloque').sort((a, b) => a.order - b.order);
  const settings: JournalSettings =
    mine.find((d): d is JournalSettings => d.kind === 'ajustes') ?? { id: `${me}:ajustes`, owner: me, kind: 'ajustes', prompts: DEFAULT_PROMPTS, moodOn: true };
  const entry = (date: ISODate): JournalEntry =>
    mine.find((d): d is JournalEntry => d.kind === 'diario' && d.date === date) ?? { id: `${me}:diario:${date}`, owner: me, kind: 'diario', date, answers: {} };
  return { me, blocks, settings, entry };
}

export default function Journal() {
  const { today } = useStore();
  const [tab, setTab] = useState<'hoy' | 'rutina' | 'diario'>('hoy');
  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker"><Lock style={{ width: 12, height: 12, verticalAlign: -1 }} /> Solo lo ves tú · {capitalize(fmtLong(today))}</p>
          <h1>Journal</h1>
        </div>
      </div>
      <Seg value={tab} onChange={setTab} options={[{ v: 'hoy', l: 'Hoy' }, { v: 'rutina', l: 'Rutina' }, { v: 'diario', l: 'Diario' }]} />
      <div style={{ height: 16 }} />
      {tab === 'hoy' && <Today onEdit={() => setTab('rutina')} />}
      {tab === 'rutina' && <Routine />}
      {tab === 'diario' && <Diary />}
    </>
  );
}

function Today({ onEdit }: { onEdit: () => void }) {
  const { api, today } = useStore();
  const { blocks, entry } = useJournal();
  const [now, setNow] = useState(nowHM());
  useEffect(() => {
    const t = setInterval(() => setNow(nowHM()), 30000);
    return () => clearInterval(t);
  }, []);
  const wd = weekday(today);
  const list = blocks.filter((b) => b.days.includes(wd)).sort(byTime);
  const e = entry(today);
  const done = new Set(e.done ?? []);
  const toggle = (id: string) => {
    const next = done.has(id) ? [...done].filter((x) => x !== id) : [...done, id];
    api.upsertPersonal({ ...e, done: next });
  };
  const current = list.find((b) => b.start && b.start <= now && (b.end ? now < b.end : false));
  const next = list.find((b) => b.start && b.start > now);
  if (!list.length)
    return (
      <section className="card">
        <p style={{ marginTop: 0 }}>Hoy no tienes bloques en tu rutina.</p>
        <button className="btn" onClick={onEdit}><Plus />Montar mi rutina</button>
      </section>
    );
  return (
    <section className="card">
      <div className="card-h">
        <h2>{current ? `Ahora: ${current.title}` : next ? `Lo siguiente: ${next.title}` : 'Día completo'}</h2>
        <span className="sub">{done.size} de {list.length} hechos</span>
      </div>
      <div className="timeline">
        {list.map((b) => {
          const isNow = b === current;
          const past = b.end ? b.end <= now : b.start ? b.start < now && !isNow : false;
          return (
            <button key={b.id} className={`tl-item sw-${b.color ?? 'sand'}${isNow ? ' now' : ''}${past ? ' past' : ''}`} aria-pressed={done.has(b.id)} onClick={() => toggle(b.id)}>
              <span className="tl-time">{b.start ?? '—'}{b.end ? <small>{b.end}</small> : null}</span>
              <span className="tl-title">{b.title}</span>
              <span className="tl-check" aria-hidden="true">{done.has(b.id) ? '✓' : ''}</span>
            </button>
          );
        })}
      </div>
      <p className="muted" style={{ fontSize: 12.5, marginBottom: 0 }}>Toca un bloque para marcarlo como hecho.</p>
    </section>
  );
}

function Routine() {
  const { api } = useStore();
  const { me, blocks } = useJournal();
  const [day, setDay] = useState<number | 'todos'>('todos');
  const [edit, setEdit] = useState<RoutineBlock | null>(null);
  const shown = day === 'todos' ? blocks : blocks.filter((b) => b.days.includes(day)).sort(byTime);
  const move = (id: string, dir: -1 | 1) => {
    const ids = blocks.map((b) => b.id);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    api.reorderBlocks(ids);
  };
  const blank = (): RoutineBlock => ({
    id: `${me}:bloque:${uid()}`, owner: me, kind: 'bloque', title: '', start: '09:00', days: day === 'todos' ? [1, 2, 3, 4, 5] : [day],
    notify: true, before: 10, color: 'sand', order: blocks.length,
  });
  return (
    <section className="card">
      <div className="card-h">
        <h2>Mi rutina</h2>
        <button className="btn sm" onClick={() => setEdit(blank())}><Plus />Bloque</button>
      </div>
      <div className="chips-row" role="group" aria-label="Filtrar por día">
        <button className="chip-btn" aria-pressed={day === 'todos'} onClick={() => setDay('todos')}>Todos</button>
        {ORDER.map((d) => (
          <button key={d} className="chip-btn" aria-pressed={day === d} onClick={() => setDay(d)}>{WD_LETTER[d]}</button>
        ))}
      </div>
      <div className="list" style={{ marginTop: 8 }}>
        {shown.length === 0 && <div className="empty">Sin bloques. Prueba: «Gym» los jueves a las 18:00.</div>}
        {shown.map((b) => (
          <div className="trow" key={b.id}>
            <span className={`dot-sw sw-${b.color ?? 'sand'}`} aria-hidden="true" />
            <div className="body" onClick={() => setEdit(b)}>
              <div className="title">{b.title}</div>
              <div className="meta">
                <span className="tag">{b.start ?? 'Sin hora'}{b.end ? ` – ${b.end}` : ''}</span>
                <span className="tag">{ORDER.filter((d) => b.days.includes(d)).map((d) => WD_LETTER[d]).join(' ')}</span>
                {b.notify && b.start ? <span className="tag"><Bell />{b.before ? `${b.before} min antes` : 'a la hora'}</span> : <span className="tag"><BellOff />sin aviso</span>}
              </div>
            </div>
            {day === 'todos' && (
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <button className="icon-btn ghost sm" aria-label="Subir" onClick={() => move(b.id, -1)}><ChevronUp /></button>
                <button className="icon-btn ghost sm" aria-label="Bajar" onClick={() => move(b.id, 1)}><ChevronDown /></button>
              </div>
            )}
            <button className="icon-btn ghost" aria-label="Editar" onClick={() => setEdit(b)}><Pencil /></button>
          </div>
        ))}
      </div>
      <p className="muted" style={{ fontSize: 12.5, marginBottom: 0 }}>Los avisos llegan con hasta 5 minutos de margen. Actívalos en Ajustes → Notificaciones («Mi rutina»).</p>
      {edit && <BlockSheet block={edit} onClose={() => setEdit(null)} />}
    </section>
  );
}

function BlockSheet({ block, onClose }: { block: RoutineBlock; onClose: () => void }) {
  const { api, state } = useStore();
  const [b, setB] = useState(block);
  const exists = state.personal.some((d) => d.id === block.id);
  const set = (p: Partial<RoutineBlock>) => setB((x) => ({ ...x, ...p }));
  const save = () => {
    if (!b.title.trim() || !b.days.length) return toast('Pon un nombre y al menos un día');
    api.upsertPersonal({ ...b, title: b.title.trim(), start: b.start || undefined, end: b.end || undefined });
    onClose();
  };
  return (
    <Modal
      title={exists ? 'Editar bloque' : 'Nuevo bloque'}
      onClose={onClose}
      footer={
        <>
          {exists && <button className="btn ghost danger" onClick={() => { api.removePersonal(b.id); onClose(); toast('Bloque eliminado'); }}><Trash2 />Eliminar</button>}
          <span style={{ flex: 1 }} />
          <button className="btn primary" onClick={save}>Guardar</button>
        </>
      }
    >
      <div className="form">
        <Field label="Qué"><input className="input" autoFocus value={b.title} onChange={(e) => set({ title: e.target.value })} placeholder="Gym, leer, edición, paseo…" /></Field>
        <div className="row2">
          <Field label="Empieza"><input className="input" type="time" value={b.start ?? ''} onChange={(e) => set({ start: e.target.value })} /></Field>
          <Field label="Termina (opcional)"><input className="input" type="time" value={b.end ?? ''} onChange={(e) => set({ end: e.target.value })} /></Field>
        </div>
        <Field label="Días"><DaysPicker value={b.days} onChange={(days) => set({ days })} /></Field>
        <label className="check-line"><input type="checkbox" checked={b.notify} onChange={(e) => set({ notify: e.target.checked })} /> Avisarme con una notificación</label>
        {b.notify && (
          <Field label="Cuándo">
            <Seg value={String(b.before)} onChange={(v) => set({ before: Number(v) })} options={BEFORE.map((n) => ({ v: String(n), l: n ? `${n}′ antes` : 'A la hora' }))} />
          </Field>
        )}
        <Field label="Color"><SwatchPicker value={(b.color ?? 'sand') as Swatch} onChange={(color) => set({ color })} /></Field>
      </div>
    </Modal>
  );
}

function Diary() {
  const { api, today } = useStore();
  const { settings, entry } = useJournal();
  const [date, setDate] = useState(today);
  const [cfg, setCfg] = useState(false);
  const saved = entry(date);
  const [draft, setDraft] = useState(saved);
  useEffect(() => setDraft(entry(date)), [date]); // eslint-disable-line react-hooks/exhaustive-deps
  // Guardado automático al dejar de escribir
  useEffect(() => {
    if (JSON.stringify(draft) === JSON.stringify(saved)) return;
    const t = setTimeout(() => api.upsertPersonal(draft), 700);
    return () => clearTimeout(t);
  }, [draft]); // eslint-disable-line react-hooks/exhaustive-deps
  const prompts = settings.prompts.filter((p) => p.on);
  const extra = useMemo(() => Object.keys(draft.answers).filter((k) => draft.answers[k] && !prompts.some((p) => p.id === k)), [draft, prompts]);
  return (
    <section className="card">
      <div className="card-h">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button className="icon-btn ghost" aria-label="Día anterior" onClick={() => setDate(addDays(date, -1))}><ChevronLeft /></button>
          <h2 style={{ fontSize: 22 }}>{date === today ? 'Hoy' : capitalize(fmtLong(date))}</h2>
          <button className="icon-btn ghost" aria-label="Día siguiente" disabled={date >= today} onClick={() => setDate(addDays(date, 1))}><ChevronRight /></button>
        </div>
        <button className="icon-btn ghost" aria-label="Elegir preguntas" onClick={() => setCfg(true)}><Settings2 /></button>
      </div>
      {settings.moodOn && (
        <>
          <div className="label">¿Cómo estás?</div>
          <div className="moods" role="group" aria-label="Ánimo">
            {MOODS.map((m, i) => (
              <button key={i} aria-pressed={draft.mood === i + 1} onClick={() => setDraft({ ...draft, mood: draft.mood === i + 1 ? undefined : i + 1 })}>{m}</button>
            ))}
          </div>
        </>
      )}
      {prompts.map((p) => (
        <div key={p.id}>
          <div className="label">{p.label}</div>
          <textarea className="textarea" rows={p.id === 'libre' ? 5 : 2} value={draft.answers[p.id] ?? ''} onChange={(e) => setDraft({ ...draft, answers: { ...draft.answers, [p.id]: e.target.value } })} />
        </div>
      ))}
      {extra.map((k) => (
        <div key={k}>
          <div className="label">{settings.prompts.find((p) => p.id === k)?.label ?? k} (oculta)</div>
          <p style={{ whiteSpace: 'pre-wrap', margin: 0, fontSize: 14 }}>{draft.answers[k]}</p>
        </div>
      ))}
      <p className="muted" style={{ fontSize: 12.5, marginBottom: 0 }}>Se guarda solo. Nadie más puede leerlo.</p>
      {cfg && <DiarySettings onClose={() => setCfg(false)} />}
    </section>
  );
}

function DiarySettings({ onClose }: { onClose: () => void }) {
  const { api } = useStore();
  const { settings } = useJournal();
  const [s, setS] = useState(settings);
  const [label, setLabel] = useState('');
  return (
    <Modal title="Opciones del diario" onClose={onClose} footer={<button className="btn primary" onClick={() => { api.upsertPersonal(s); onClose(); }}>Guardar</button>}>
      <div className="form">
        <label className="check-line"><input type="checkbox" checked={s.moodOn} onChange={(e) => setS({ ...s, moodOn: e.target.checked })} /> Ánimo del día</label>
        {s.prompts.map((p) => (
          <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <label className="check-line" style={{ flex: 1 }}>
              <input type="checkbox" checked={p.on} onChange={(e) => setS({ ...s, prompts: s.prompts.map((x) => (x.id === p.id ? { ...x, on: e.target.checked } : x)) })} /> {p.label}
            </label>
            {!DEFAULT_PROMPTS.some((d) => d.id === p.id) && (
              <button className="icon-btn ghost" aria-label="Quitar pregunta" onClick={() => setS({ ...s, prompts: s.prompts.filter((x) => x.id !== p.id) })}><Trash2 /></button>
            )}
          </div>
        ))}
        <form style={{ display: 'flex', gap: 8 }} onSubmit={(e) => {
          e.preventDefault();
          if (!label.trim()) return;
          setS({ ...s, prompts: [...s.prompts, { id: uid(), label: label.trim(), on: true }] });
          setLabel('');
        }}>
          <input className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Nueva pregunta (p. ej. ¿He entrenado?)" />
          <button className="btn"><Plus /></button>
        </form>
      </div>
    </Modal>
  );
}
