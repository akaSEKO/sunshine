import IdeaBox from './IdeaBox';
import { useRef, useState } from 'react';
import { Archive, ArrowLeft, CalendarCheck, Camera, ChevronLeft, ChevronRight, Copy, History as HistoryIcon, IdCard, ImagePlus, LayoutGrid, Library, Link2, MessageCircle, Plus, RefreshCw, Repeat, Trash2 } from 'lucide-react';
import { CanvaButtons, openPublisher } from '../components/Publisher';
import { uid, useStore } from '../store/store';
import type { Client, PostCard, Rule, Task } from '../domain/types';
import { POST_STATES } from '../domain/types';
import { addMonths, capitalize, fmtMonthYear, fmtShort, monthKey, weekdayName, fromISO, type ISODate } from '../domain/dates';
import { ASSIGNEE_LABEL, pieceState } from '../domain/selectors';
import { manualCreationDate } from '../domain/engine';
import { AssigneeSeg, DaysPicker, Field, Modal, Seg, SwatchPicker, toast, BackLink, TileRow } from '../components/ui';
import { Media, uploadMedia } from '../lib/media';
import { PiecePill } from '../components/tasks';
import { ShootSheet } from './Shoots';
import { NotesPanel } from '../components/Notes';
import { notesOf } from '../domain/selectors';
import { StoryBankEditor } from '../components/StoryBank';

type Tab = 'resumen' | 'feed' | 'ideas' | 'reserva' | 'rodajes' | 'reglas' | 'historico';

export default function ClientDetail({ id }: { id: string }) {
  const { state } = useStore();
  const client = state.clients.find((c) => c.id === id);
  const [tab, setTab] = useState<Tab>('feed');
  const [approval, setApproval] = useState(false);
  if (!client)
    return (
      <div className="empty">
        Este cliente no existe.
        <a className="btn" href="#clientes">Volver a clientes</a>
      </div>
    );
  return (
    <>
      <BackLink to={{ name: 'clientes' }}>Clientes</BackLink>
      <div className={`client-head sw-${client.swatch}`}>
        {client.logo ? <Media className="logo" src={client.logo} alt="" /> : <span className="logo">{client.name.charAt(0)}</span>}
        <div style={{ flex: 1 }}>
          <h1>{client.name}</h1>
          <div style={{ fontSize: 14, color: 'var(--ink-2)' }}>
            {client.kind}{client.owner !== 'ambos' ? ` · gestionado por ${ASSIGNEE_LABEL[client.owner]}` : ''}{client.archived ? ' · archivado' : ''}
          </div>
        </div>
      </div>
      <div className="chips-row" style={{ margin: '-6px 0 14px' }}>
        {(client.canvaFeed || client.canvaStories || client.metricoolBlogId) && (
          <>
            <CanvaButtons client={client} />
            <button className="btn sm" onClick={() => openPublisher({ clientId: client.id })}><CalendarCheck />Programar</button>
          </>
        )}
        <button className="btn sm" onClick={() => setApproval(true)}><Link2 />Enlace para el cliente</button>
      </div>
      {approval && <ApprovalLink client={client} onClose={() => setApproval(false)} />}
      <TileRow
        compact
        label="Apartados de la marca"
        tiles={([
          ['feed', 'Feed', LayoutGrid, '#e2559b'], ['resumen', 'Ficha', IdCard, '#5b7cff'], ['ideas', 'Biblioteca', Library, '#f0a52a'], ['reserva', 'Stories de reserva', Archive, '#9a6bff'],
          ['rodajes', 'Rodajes', Camera, '#ff7a45'], ['reglas', 'Automatiza\u00ADciones', Repeat, '#2fae8f'], ['historico', 'Histórico', HistoryIcon, '#7d8597'],
        ] as [Tab, string, typeof Camera, string][]).map(([k, l, icon, c]) => ({ key: k, label: l, icon, c, on: tab === k, onClick: () => setTab(k) }))}
      />
      {tab === 'resumen' && <Info client={client} />}
      {tab === 'feed' && <Feed client={client} />}
      {tab === 'ideas' && <IdeaBox clientId={client.id} embedded />}
      {tab === 'reserva' && <StoryBankEditor client={client} />}
      {tab === 'rodajes' && <ClientShoots client={client} />}
      {tab === 'reglas' && <Rules client={client} />}
      {tab === 'historico' && <History client={client} />}
    </>
  );
}

// ---------- Ficha ----------
function Info({ client }: { client: Client }) {
  const { api } = useStore();
  const [edit, setEdit] = useState(false);
  const [d, setD] = useState<Client>(client);
  const logo = useRef<HTMLInputElement>(null);
  const rows: [keyof Client, string][] = [
    ['kind', 'Tipo de negocio'], ['identity', 'Identidad visual'], ['colors', 'Colores corporativos'], ['contact', 'Contacto'],
    ['hours', 'Horarios'], ['services', 'Servicios contratados'], ['instructions', 'Instrucciones'], ['notes', 'Observaciones'],
  ];
  if (!edit)
    return (
      <section className="card">
        <div className="card-h">
          <h2>Ficha</h2>
          <button className="btn sm" onClick={() => { setD(client); setEdit(true); }}>Editar</button>
        </div>
        <dl className="kv">
          {rows.map(([k, l]) => (
            <div key={k} style={{ display: 'contents' }}>
              <dt>{l}</dt>
              <dd>{(client[k] as string) || <span className="muted">Sin rellenar</span>}</dd>
            </div>
          ))}
          <dt>Pilares de contenido</dt><dd>{client.pillars?.length ? client.pillars.map((p) => p.name + (p.perMonth ? ` (${p.perMonth}/mes)` : '')).join(' · ') : <span className="muted">Sin pilares · se ponen en Ajustes → Marcas</span>}</dd>
          <dt>Responsable</dt><dd>{ASSIGNEE_LABEL[client.owner]}</dd>
          <dt>Días de cierre</dt><dd>{client.closedDays.length ? client.closedDays.map(weekdayName).join(', ') : 'Ninguno'}</dd>
          <dt>Día de producción</dt><dd>{weekdayName(client.productionDay)} (semanas 1 y 2)</dd>
        </dl>
        <div style={{ marginTop: 18, display: 'flex', gap: 8 }}>
          <button className="btn" onClick={() => { api.updateClient(client.id, { archived: !client.archived }); toast(client.archived ? 'Cliente recuperado' : 'Cliente archivado: su histórico se conserva'); }}>
            {client.archived ? 'Recuperar cliente' : 'Archivar cliente'}
          </button>
        </div>
      </section>
    );
  return (
    <section className="card">
      <div className="form">
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          {d.logo ? <Media className="logo" src={d.logo} alt="" style={{ width: 64, height: 64 }} /> : <span className="logo" style={{ width: 64, height: 64 }}>{d.name.charAt(0)}</span>}
          <input ref={logo} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { setD({ ...d, logo: await uploadMedia(f, 400) }); } catch { toast('No se pudo subir la imagen'); } }} />
          <button className="btn sm" onClick={() => logo.current?.click()}><ImagePlus />Logotipo</button>
          {d.logo && <button className="btn sm ghost" onClick={() => setD({ ...d, logo: undefined })}>Quitar</button>}
        </div>
        <Field label="Nombre"><input className="input" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></Field>
        <Field label="Color identificativo"><SwatchPicker value={d.swatch} onChange={(s) => setD({ ...d, swatch: s })} /></Field>
        <Field label="Responsable"><AssigneeSeg value={d.owner} onChange={(o) => setD({ ...d, owner: o })} /></Field>
        {rows.map(([k, l]) => (
          <Field key={k} label={l}>
            <textarea className="textarea" style={{ minHeight: 60 }} value={(d[k] as string) ?? ''} onChange={(e) => setD({ ...d, [k]: e.target.value })} />
          </Field>
        ))}
        <Field label="Días de cierre"><DaysPicker value={d.closedDays} onChange={(v) => setD({ ...d, closedDays: v })} /></Field>
        <Field label="Día de producción">
          <select className="select" value={d.productionDay} onChange={(e) => setD({ ...d, productionDay: Number(e.target.value) })}>
            {[1, 2, 3, 4].map((x) => <option key={x} value={x}>{weekdayName(x)}</option>)}
          </select>
        </Field>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button className="btn" onClick={() => setEdit(false)}>Cancelar</button>
          <button className="btn primary" onClick={() => { api.updateClient(client.id, d); setEdit(false); toast('Ficha guardada'); }}>Guardar</button>
        </div>
      </div>
    </section>
  );
}

// ---------- Feed mensual ----------
function Feed({ client }: { client: Client }) {
  const { state, api, today } = useStore();
  const [month, setMonth] = useState(monthKey(today) + '-01');
  const [order, setOrder] = useState<'ig' | 'cron'>('ig');
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const mk = monthKey(month);
  const posts = Object.values(state.tasks)
    .filter((t) => t.clientId === client.id && t.kind === 'post' && t.action === 'subir' && monthKey(t.date) === mk)
    .sort((a, b) => (order === 'ig' ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)));
  const done = posts.filter((t) => ['programada', 'subida'].includes(pieceState(t))).length;

  return (
    <>
      <div className="cal-tools">
        <div className="nav">
          <button className="icon-btn" onClick={() => setMonth(addMonths(month, -1))} aria-label="Mes anterior"><ChevronLeft /></button>
          <h2>{capitalize(fmtMonthYear(month))}</h2>
          <button className="icon-btn" onClick={() => setMonth(addMonths(month, 1))} aria-label="Mes siguiente"><ChevronRight /></button>
        </div>
        <Seg value={order} onChange={setOrder} options={[{ v: 'ig', l: 'Como en Instagram' }, { v: 'cron', l: 'Por fecha' }]} />
        <span className="muted" style={{ fontSize: 13 }}>{done}/{posts.length} listos · arrastra para reordenar</span>
      </div>
      <div className="feed">
        {posts.map((t) => {
          const card = state.posts[t.id];
          return (
            <button
              key={t.id}
              className={`tile sw-${client.swatch}${drag === t.id ? ' dragging' : ''}${over === t.id ? ' over' : ''}`}
              draggable
              onDragStart={() => setDrag(t.id)}
              onDragEnd={() => { setDrag(null); setOver(null); }}
              onDragOver={(e) => { if (drag && drag !== t.id) { e.preventDefault(); setOver(t.id); } }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => { e.preventDefault(); if (drag && drag !== t.id) { api.swapPosts(drag, t.id); toast('Publicaciones intercambiadas'); } setDrag(null); setOver(null); }}
              onClick={() => setOpen(t.id)}
            >
              {card?.image ? (
                <>
                  <Media src={card.image} alt={card.title ?? ''} />
                  <span className="dt">{fmtShort(t.date)}</span>
                </>
              ) : (
                <div className="ph">
                  <span className="dd">{fromISO(t.date).getDate()}<small>{weekdayName(fromISO(t.date).getDay())}</small></span>
                  <span className="fm">{[notesOf(state, t).permanent?.text, card?.format, card?.title].filter(Boolean).join(' · ')}</span>
                </div>
              )}
              <span className="st"><PiecePill t={t} today={today} /></span>
            </button>
          );
        })}
        <button className="tile add" onClick={() => setAdding(true)}><span><Plus size={18} /><br />Añadir</span></button>
      </div>
      {posts.length === 0 && <p className="muted">No hay publicaciones este mes.</p>}
      {open && <PostSheet id={open} client={client} onClose={() => setOpen(null)} />}
      {adding && <AddPost client={client} month={month} onClose={() => setAdding(false)} />}
    </>
  );
}

function AddPost({ client, month, onClose }: { client: Client; month: ISODate; onClose: () => void }) {
  const { state, api, today } = useStore();
  const [d, setD] = useState(month < today ? today : month);
  const save = () => {
    const id = `post-${uid()}`;
    api.addTask({ id, kind: 'post', action: 'subir', title: 'Post', clientId: client.id, date: d, assignee: client.owner, prep: 'pendiente' });
    api.addTask({ id: `crear:${id}`, kind: 'post', action: 'crear', title: 'Crear post', clientId: client.id, date: manualCreationDate(state, d, today), assignee: client.owner, items: [id] });
    toast('Publicación añadida al feed y al calendario');
    onClose();
  };
  return (
    <Modal title="Añadir publicación" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" onClick={save}>Añadir</button></>}>
      <div className="form">
        <Field label="Fecha de publicación"><input className="input" type="date" value={d} onChange={(e) => e.target.value && setD(e.target.value)} /></Field>
        <p className="note">Se crea también su tarea de crear, con al menos 2 días de margen.</p>
      </div>
    </Modal>
  );
}

function PostSheet({ id, client, onClose }: { id: string; client: Client; onClose: () => void }) {
  const { state, api, today } = useStore();
  const t = state.tasks[id];
  const crear = state.tasks[`crear:${id}`];
  const [c, setC] = useState<PostCard>(() => state.posts[id] ?? { id, state: t?.prep === 'programada' ? 'Programado' : t?.prep === 'hecha' ? 'Aprobado' : 'Idea', responsible: t?.assignee });
  const [pub, setPub] = useState(t?.date ?? today);
  const [prod, setProd] = useState(crear?.date ?? '');
  const [confirm, setConfirm] = useState(false);
  const [uploading, setUploading] = useState(false);
  const img = useRef<HTMLInputElement>(null);
  if (!t) return null;
  const others = Object.values(state.tasks)
    .filter((x) => x.clientId === client.id && x.kind === 'post' && x.action === 'subir' && x.id !== id && x.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date));
  const set = (p: Partial<PostCard>) => setC({ ...c, ...p });
  const save = () => {
    api.upsertPost(c);
    if (pub !== t.date) api.moveTask(id, pub);
    if (crear && prod && prod !== crear.date) api.moveTask(crear.id, prod);
    toast('Ficha guardada');
    onClose();
  };
  const text = (k: keyof PostCard, label: string, rows = 2) => (
    <Field label={label}>
      <textarea className="textarea" style={{ minHeight: rows * 30 }} value={(c[k] as string) ?? ''} onChange={(e) => set({ [k]: e.target.value } as Partial<PostCard>)} />
    </Field>
  );
  return (
    <Modal
      wide
      title={c.title || `Post · ${fmtShort(t.date)}`}
      sub={`${client.name} · se sube el ${fmtShort(t.date)}`}
      onClose={onClose}
      footer={
        <>
          {confirm ? (
            <div className="left" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span style={{ fontSize: 13 }}>¿Eliminar esta publicación?</span>
              <button className="btn sm danger" onClick={() => { api.deleteTask(id); onClose(); toast('Publicación eliminada'); }}>Sí</button>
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
      <div className="grid g2" style={{ alignItems: 'start' }}>
        <div className="form">
          <div className={`tile sw-${client.swatch}`} style={{ cursor: 'default', borderRadius: 14, width: '100%', maxWidth: 260 }}>
            {c.image ? <Media src={c.image} alt="" /> : <div className="ph"><span className="fm">Sin imagen</span></div>}
          </div>
          <input ref={img} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; setUploading(true); try { set({ image: await uploadMedia(f) }); } catch { toast('No se pudo subir la imagen'); } finally { setUploading(false); } }} />
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn sm" onClick={() => img.current?.click()}><ImagePlus />{uploading ? 'Subiendo…' : c.image ? 'Cambiar imagen' : 'Subir imagen'}</button>
            {c.image && <button className="btn sm ghost" onClick={() => set({ image: undefined })}>Quitar</button>}
          </div>
          <Field label="Estado">
            <select className="select" value={c.state} onChange={(e) => set({ state: e.target.value as PostCard['state'] })}>
              {POST_STATES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </Field>
          <p className="note" style={{ margin: 0 }}>“Aprobado” = hecho sin programar · “Programado” = en Metricool. Se refleja en el calendario.</p>
          <div className="chips-row">
            <button className="btn sm primary" onClick={() => { api.upsertPost(c); onClose(); openPublisher({ taskId: id }); }}><CalendarCheck />Programar en Metricool</button>
            <CanvaButtons client={client} only="feed" />
          </div>
          <div className="row2">
            <Field label="Fecha de producción"><input className="input" type="date" value={prod} onChange={(e) => setProd(e.target.value)} disabled={!crear} /></Field>
            <Field label="Fecha de publicación"><input className="input" type="date" value={pub} onChange={(e) => e.target.value && setPub(e.target.value)} /></Field>
          </div>
          <Field label="Responsable"><AssigneeSeg value={c.responsible ?? t.assignee} onChange={(r) => set({ responsible: r })} /></Field>
          <NotesPanel task={t} />
          {others.length > 0 && (
            <Field label="Intercambiar posición con…">
              <select className="select" value="" onChange={(e) => { if (e.target.value) { api.upsertPost(c); api.swapPosts(id, e.target.value); toast('Publicaciones intercambiadas'); onClose(); } }}>
                <option value="">Elegir otra publicación</option>
                {others.map((o) => <option key={o.id} value={o.id}>{fmtShort(o.date)}{state.posts[o.id]?.title ? ` · ${state.posts[o.id].title}` : ''}</option>)}
              </select>
            </Field>
          )}
        </div>
        <div className="form">
          <Field label="Título"><input className="input" value={c.title ?? ''} onChange={(e) => set({ title: e.target.value })} /></Field>
          <div className="row2">
            <Field label="Formato">
              <select className="select" value={c.format ?? ''} onChange={(e) => set({ format: e.target.value as PostCard['format'] })}>
                <option value="">Por decidir</option>
                <option>Reel</option>
                <option>Carrusel</option>
                <option>Estático</option>
              </select>
            </Field>
            <Field label="Pilar de contenido"><input className="input" value={c.pillar ?? ''} onChange={(e) => set({ pillar: e.target.value })} /></Field>
          </div>
          <Field label="Objetivo"><input className="input" value={c.goal ?? ''} onChange={(e) => set({ goal: e.target.value })} /></Field>
          {text('idea', 'Idea creativa')}
          {text('script', 'Guion', 3)}
          {text('copy', 'Copy', 3)}
          <Field label="CTA"><input className="input" value={c.cta ?? ''} onChange={(e) => set({ cta: e.target.value })} /></Field>
          {text('refs', 'Referencias visuales (enlaces)')}
          {text('notes', 'Observaciones')}
        </div>
      </div>
    </Modal>
  );
}

// ---------- Rodajes del cliente ----------
function ClientShoots({ client }: { client: Client }) {
  const { state } = useStore();
  const [open, setOpen] = useState<string | 'new' | null>(null);
  const list = state.shoots.filter((s) => s.clientId === client.id).sort((a, b) => b.date.localeCompare(a.date));
  return (
    <section className="card">
      <div className="card-h">
        <h2>Rodajes</h2>
        <button className="btn sm primary" onClick={() => setOpen('new')}><Plus />Rodaje</button>
      </div>
      {list.length === 0 && <div className="empty">Sin rodajes. Las semanas 3 y 4 son para grabar el material del mes siguiente.</div>}
      <div className="list">
        {list.map((s) => (
          <div className="trow" key={s.id} onClick={() => setOpen(s.id)} style={{ cursor: 'pointer' }}>
            <div className="body">
              <div className="title">{s.title}</div>
              <div className="meta"><span className="tag">{fmtShort(s.date)}{s.location ? ` · ${s.location}` : ''}</span></div>
            </div>
          </div>
        ))}
      </div>
      {open && <ShootSheet id={open === 'new' ? undefined : open} clientId={client.id} onClose={() => setOpen(null)} />}
    </section>
  );
}

// ---------- Automatizaciones ----------
function Rules({ client }: { client: Client }) {
  const { state, api } = useStore();
  const rules = state.rules.filter((r) => r.clientId === client.id);
  const [adding, setAdding] = useState(false);
  const label = (r: Rule) => (r.type === 'story' ? 'Stories' : r.type === 'post' ? 'Subir post' : r.type === 'meta_ads' ? 'Meta Ads (revisión)' : 'Tarea recurrente');
  return (
    <section className="card">
      <div className="card-h">
        <h2>Automatizaciones</h2>
        <button className="btn sm" onClick={() => setAdding(true)}><Plus />Regla de stories</button>
      </div>
      <p className="note" style={{ marginTop: 0 }}>Al cambiar los días se recalculan las tareas futuras que no hayáis tocado a mano. Lo ya hecho o editado se conserva.</p>
      <div className="list">
        {rules.map((r) => (
          <div className="trow" key={r.id} style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <div className="body" style={{ cursor: 'default', minWidth: 200 }}>
              <div className="title">{r.title}</div>
              <div className="meta">
                <span className="tag">{label(r)}</span>
                {r.time && <span className="tag">{r.timeMode === 'antes' ? 'antes de las' : 'a las'} {r.time}</span>}
                {r.note && <span className="tag">{r.note}</span>}
              </div>
            </div>
            <DaysPicker value={r.days} onChange={(days) => api.updateRule(r.id, { days })} />
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, minHeight: 40 }}>
              <input type="checkbox" checked={r.active} onChange={(e) => api.updateRule(r.id, { active: e.target.checked })} />
              Activa
            </label>
          </div>
        ))}
      </div>
      {adding && (
        <Modal title="Nueva regla de stories" onClose={() => setAdding(false)}>
          <NewStoryRule client={client} onDone={() => setAdding(false)} />
        </Modal>
      )}
    </section>
  );
}

function NewStoryRule({ client, onDone }: { client: Client; onDone: () => void }) {
  const { api } = useStore();
  const [title, setTitle] = useState('Story · ');
  const [days, setDays] = useState<number[]>([]);
  const [time, setTime] = useState('');
  return (
    <div className="form">
      <Field label="Título"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      <Field label="Días"><DaysPicker value={days} onChange={setDays} /></Field>
      <Field label="Hora límite (opcional)"><input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} /></Field>
      <div>
        <button className="btn primary" disabled={!days.length} onClick={() => {
          api.addRule({ id: `${client.id}-story-${uid()}`, type: 'story', clientId: client.id, title: title.trim() || 'Story', days, time: time || undefined, timeMode: time ? 'antes' : undefined, assignee: client.owner, active: true });
          toast('Regla creada');
          onDone();
        }}>Crear regla</button>
      </div>
    </div>
  );
}

// ---------- Histórico ----------
function History({ client }: { client: Client }) {
  const { state, today } = useStore();
  const pieces = Object.values(state.tasks).filter((t) => t.clientId === client.id && t.action === 'subir' && (t.kind === 'story' || t.kind === 'post'));
  const months = [...new Set(pieces.map((t) => monthKey(t.date)))].sort().reverse();
  const stat = (list: Task[]) => ({
    total: list.filter((t) => t.status !== 'omitida').length,
    ready: list.filter((t) => t.status === 'hecha' || t.prep === 'programada').length,
    omit: list.filter((t) => t.status === 'omitida').length,
    missed: list.filter((t) => t.date < today && t.status === 'pendiente' && t.prep !== 'programada').length,
  });
  return (
    <section className="card">
      <div className="card-h"><h2>Histórico</h2><span className="sub">Nada se borra al cambiar de mes</span></div>
      <div className="scroll">
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
          <thead>
            <tr style={{ textAlign: 'left', color: 'var(--muted)', fontSize: 12 }}>
              <th style={{ padding: 8 }}>Mes</th><th style={{ padding: 8, textAlign: 'right' }}>Posts listos</th><th style={{ padding: 8, textAlign: 'right' }}>Stories listas</th><th style={{ padding: 8, textAlign: 'right' }}>Quitadas ✕</th><th style={{ padding: 8, textAlign: 'right' }}>No subidas</th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => {
              const p = stat(pieces.filter((t) => t.kind === 'post' && monthKey(t.date) === m));
              const s = stat(pieces.filter((t) => t.kind === 'story' && monthKey(t.date) === m));
              return (
                <tr key={m} style={{ borderTop: '1px solid var(--line)' }}>
                  <td style={{ padding: 8 }}>{capitalize(fmtMonthYear(m + '-01'))}</td>
                  <td style={{ padding: 8, textAlign: 'right' }}>{p.ready}/{p.total}</td>
                  <td style={{ padding: 8, textAlign: 'right' }}>{s.ready}/{s.total}</td>
                  <td style={{ padding: 8, textAlign: 'right' }}>{s.omit}</td>
                  <td style={{ padding: 8, textAlign: 'right', color: p.missed + s.missed ? 'var(--bad)' : undefined }}>{p.missed + s.missed}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {months.length === 0 && <div className="empty">Sin historial todavía.</div>}
      <p className="muted" style={{ fontSize: 12.5 }}>{fromISO(client.createdAt).getFullYear() ? `En la app desde ${fmtShort(client.createdAt)}.` : ''}</p>
    </section>
  );
}

/** Enlace secreto para que el cliente vea sus próximas piezas y diga «Me gusta» o pida cambios (sin cuenta). */
function ApprovalLink({ client, onClose }: { client: Client; onClose: () => void }) {
  const { api } = useStore();
  const newToken = () => {
    const b = crypto.getRandomValues(new Uint8Array(18));
    return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  const token = client.approvalToken;
  const url = token ? `${location.origin}/aprobar/${token}` : '';
  const msg = `¡Hola! Aquí podéis ver lo próximo que vamos a publicar de ${client.name} y decirnos si os gusta o qué cambiaríais: ${url}`;
  const copy = () => void navigator.clipboard?.writeText(url).then(() => toast('Enlace copiado.'), () => toast('No se ha podido copiar.'));
  return (
    <Modal
      title="Enlace para el cliente"
      sub={`${client.name} ve las piezas de las próximas 3 semanas (con fotos, vídeos y copy) y puede aprobarlas o pedir cambios. No necesita cuenta.`}
      onClose={onClose}
      footer={
        token ? (
          <>
            <button className="btn ghost danger" onClick={() => { if (confirm('¿Desactivar el enlace? El cliente ya no podrá abrirlo.')) { api.updateClient(client.id, { approvalToken: undefined }); toast('Enlace desactivado.'); } }}><Trash2 />Desactivar</button>
            <span style={{ flex: 1 }} />
            <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer"><MessageCircle />WhatsApp</a>
            <button className="btn primary" onClick={copy}><Copy />Copiar</button>
          </>
        ) : (
          <button className="btn primary" onClick={() => api.updateClient(client.id, { approvalToken: newToken() })}><Link2 />Crear el enlace</button>
        )
      }
    >
      {token ? (
        <div className="form">
          <div className="appr-url">{url}</div>
          <p className="muted" style={{ fontSize: 13, margin: 0 }}>
            Cuando el cliente aprueba o pide un cambio, os llega un aviso y queda como nota en la pieza (con el nombre de la marca). Si alguien que no debe tiene el enlace, cambiadlo:
          </p>
          <button className="btn sm" style={{ justifySelf: 'start' }} onClick={() => { if (confirm('El enlace anterior dejará de funcionar. ¿Crear uno nuevo?')) api.updateClient(client.id, { approvalToken: newToken() }); }}><RefreshCw />Crear un enlace nuevo</button>
        </div>
      ) : (
        <p style={{ margin: 0 }}>Todavía no hay enlace. Al crearlo, lo podéis mandar por WhatsApp.</p>
      )}
    </Modal>
  );
}
