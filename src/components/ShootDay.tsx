// «Hoy toca grabación», «¿Qué se grabó?» y «Repartir lo atrasado».
import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Camera, Check, Shuffle } from 'lucide-react';
import { uid, useStore } from '../store/store';
import type { Assignee, Shoot, Task, UserId } from '../domain/types';
import { ISODate, addDays, fmtShort, monthName } from '../domain/dates';
import { isWorkday } from '../domain/engine';
import {
  type Move, type MovePlan, assigneeOf, planFilmPieces, planShootDay, plansToFilm, shooters, shootersLabel, spreadOverdue,
} from '../domain/shootDay';
import { Field, Modal, Seg, toast } from './ui';

export interface ShootDayInit {
  clientId?: string;
  date?: ISODate;
  time?: string;
  until?: string;
  location?: string;
  planId?: string;
}

let openFn: ((init: ShootDayInit) => void) | null = null;
/** Abre «Hoy toca grabación» desde cualquier sitio (Inicio, Rodajes, Banano). */
export const openShootDay = (init: ShootDayInit = {}) => openFn?.(init);

export function ShootDayHost() {
  const [init, setInit] = useState<ShootDayInit | null>(null);
  useEffect(() => {
    openFn = (i) => setInit(i);
    return () => {
      openFn = null;
    };
  }, []);
  return init ? <ShootDaySheet init={init} onClose={() => setInit(null)} /> : null;
}

const planMonth = (m: string) => monthName(Number(m.slice(5, 7)) - 1);
const WHO_OPTS = [
  { v: 'ambos' as Assignee, l: 'Los dos' },
  { v: 'jenni' as Assignee, l: 'Jenni' },
  { v: 'sergio' as Assignee, l: 'Sergio' },
];

/** Nombre claro de una tarea: «Crear reel «X»», «Planificar contenido…» */
function useLabel() {
  const { state } = useStore();
  return (id: string, fallback: string) => {
    const t = state.tasks[id];
    if (!t) return fallback;
    if (t.action === 'crear' && t.items?.length) {
      const p = state.tasks[t.items[0]];
      const card = p ? state.posts[p.id] : undefined;
      if (card?.title) return `Crear ${(card.format || (p.kind === 'story' ? 'historia' : 'post')).toLowerCase()} «${card.title}»`;
      if (p) return `${t.title} · se publica el ${fmtShort(p.date)}`;
    }
    return t.title;
  };
}

function MoveList({ plan, title, kind, off, onToggle }: { plan: MovePlan; title?: string; kind?: Move['why']; off?: Set<string>; onToggle?: (id: string, all?: string[]) => void }) {
  const { state } = useStore();
  const label = useLabel();
  const list = kind ? plan.moves.filter((m) => m.why === kind) : plan.moves;
  if (!list.length) return null;
  const ids = list.map((m) => m.id);
  const allOn = off ? ids.every((id) => !off.has(id)) : true;
  return (
    <div className="gd-moves">
      {title && (
        <div className="gd-moves-h">
          <div className="label">{title}</div>
          {onToggle && ids.length > 1 && (
            <button type="button" className="gd-all" onClick={() => onToggle('', allOn ? ids : ids.map((id) => '-' + id))}>{allOn ? 'Ninguna' : 'Todas'}</button>
          )}
        </div>
      )}
      {list.map((m) => {
        const c = state.clients.find((x) => x.id === m.clientId);
        const on = !off?.has(m.id);
        return (
          <div className={`trow${on ? '' : ' gd-off'}`} key={m.id}>
            {onToggle && (
              <button type="button" className={`gd-tick${on ? ' on' : ''}`} role="checkbox" aria-checked={on} aria-label={on ? 'Mover' : 'Dejar donde está'} onClick={() => onToggle(m.id)}>
                {on && <Check />}
              </button>
            )}
            <div className="body">
              <div className="title" style={{ fontWeight: 500 }}>{label(m.id, m.title)}</div>
              <div className="meta">
                {c && <span className={`chip sw-${c.swatch}`}>{c.name}</span>}
                {on ? (
                  <span className="tag">{fmtShort(m.from)} <ArrowRight className="gd-arr" /> <b>{fmtShort(m.to)}</b></span>
                ) : (
                  <span className="tag">Se queda el {fmtShort(m.from)}</span>
                )}
                <span className="tag">{m.assignee === 'ambos' ? 'Los dos' : m.assignee === 'jenni' ? 'Jenni' : 'Sergio'}</span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Rest({ items, title }: { items: { id: string; title: string; reason: string }[]; title: string }) {
  const label = useLabel();
  if (!items.length) return null;
  return (
    <div className="gd-moves">
      <div className="label">{title}</div>
      {items.map((x) => (
        <div className="trow" key={x.id}>
          <div className="body">
            <div className="title" style={{ fontWeight: 500 }}>{label(x.id, x.title)}</div>
            <div className="meta"><span className="tag">{x.reason}</span></div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function ShootDaySheet({ init, onClose }: { init: ShootDayInit; onClose: () => void }) {
  const { state, api, today } = useStore();
  const clients = state.clients.filter((c) => !c.archived);
  const [clientId, setClientId] = useState(init.clientId ?? '');
  const [date, setDate] = useState<ISODate>(init.date ?? today);
  const [time, setTime] = useState(init.time ?? '10:30');
  const [until, setUntil] = useState(init.until ?? '15:00');
  const [location, setLocation] = useState(init.location ?? '');
  const [who, setWho] = useState<Assignee>(assigneeOf(shooters(state, init.clientId)));
  const plans = useMemo(() => (clientId ? plansToFilm(state, clientId, date) : []), [state, clientId, date]);
  const [planId, setPlanId] = useState<string>(init.planId ?? '');
  const [planTouched, setPlanTouched] = useState(!!init.planId);

  // Al cambiar de marca: quién graba y qué plan se propone
  const pickClient = (id: string) => {
    setClientId(id);
    setWho(assigneeOf(shooters(state, id)));
    setPlanTouched(false);
  };
  useEffect(() => {
    if (!planTouched) setPlanId(plans[0]?.id ?? '');
  }, [plans, planTouched]);

  const whoList: UserId[] = who === 'ambos' ? ['jenni', 'sergio'] : [who];
  const plan = state.plans.find((p) => p.id === planId);
  const pieces = plan ? planFilmPieces(state, plan) : [];
  const preview = useMemo(
    () => (clientId ? planShootDay(state, { date, clientId, planId: planId || undefined, who: whoList }, today) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state, clientId, date, planId, who, today],
  );
  const [off, setOff] = useState<Set<string>>(new Set());
  const toggle = (id: string, all?: string[]) =>
    setOff((prev) => {
      const n = new Set(prev);
      if (all) for (const x of all) x.startsWith('-') ? n.delete(x.slice(1)) : n.add(x);
      else n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  const chosen = preview ? preview.moves.filter((m) => !off.has(m.id)) : [];
  const client = clients.find((c) => c.id === clientId);
  const single = client && (client.owner === 'jenni' || client.owner === 'sergio');
  const weekend = !isWorkday(date, state.holidays);

  const confirm = () => {
    if (!client || !preview) return;
    const sh: Shoot = {
      id: uid(),
      title: `Grabación ${client.name}${plan ? ` · plan de ${planMonth(plan.month)}` : ''}`,
      clientId: client.id,
      date,
      time: time || undefined,
      until: until || undefined,
      location: location.trim() || undefined,
      responsible: who,
      planId: plan?.id,
      contents: pieces.length ? pieces.map((p) => `${p.ref} · ${p.title}`).join('\n') : undefined,
      shots: [],
      gear: [],
      prep: [],
      onSet: [],
    };
    api.startShoot(sh, chosen, pieces.map((p) => p.task?.id).filter(Boolean) as string[]);
    const n = chosen.length;
    toast(n ? `Grabación creada · ${n} ${n === 1 ? 'tarea movida' : 'tareas movidas'}` : 'Grabación creada', () => api.deleteShoot(sh.id));
    onClose();
  };

  const dayChips: { v: ISODate; l: string }[] = [
    { v: today, l: 'Hoy' },
    { v: addDays(today, 1), l: 'Mañana' },
  ];
  const isChip = dayChips.some((d) => d.v === date);

  return (
    <Modal
      wide
      title={date === today ? 'Hoy toca grabación' : date === addDays(today, 1) ? 'Mañana toca grabación' : 'Día de grabación'}
      sub="Os dejo el día libre: lo que teníais ese día pasa a otros días con menos trabajo, sin pasarse de cuándo se publica."
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn primary" disabled={!client} onClick={confirm}><Camera />Organizar el día</button>
        </>
      }
    >
      <div className="gd-grid">
        <div className="form">
          <Field label="Marca">
            <div className="gd-brands">
              {clients.map((c) => (
                <button key={c.id} type="button" className={`chip sw-${c.swatch}${c.id === clientId ? ' on' : ''}`} aria-pressed={c.id === clientId} onClick={() => pickClient(c.id)}>
                  {c.name}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Día">
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <Seg value={isChip ? date : 'otro'} onChange={(v) => v !== 'otro' && setDate(v)} options={[...dayChips, { v: 'otro', l: 'Otro día' }]} label="Día" />
              {!isChip && <input className="input" type="date" style={{ width: 'auto' }} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />}
            </div>
          </Field>
          <div className="row2">
            <Field label="Desde"><input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} /></Field>
            <Field label="Hasta (más o menos)"><input className="input" type="time" value={until} onChange={(e) => setUntil(e.target.value)} /></Field>
          </div>
          <Field label="Dónde"><input className="input" value={location} placeholder={client ? `Local de ${client.name}` : 'Local del cliente'} onChange={(e) => setLocation(e.target.value)} /></Field>
          <Field label="Quién graba">
            <Seg value={who} onChange={setWho} options={WHO_OPTS} label="Quién graba" />
          </Field>
          {single && <p className="muted gd-hint">{client!.name} es solo de {client!.owner === 'jenni' ? 'Jenni' : 'Sergio'}: las tareas de {client!.owner === 'jenni' ? 'Sergio' : 'Jenni'} se quedan como están.</p>}
          {client && plans.length > 0 && (
            <Field label={plans.length === 1 ? `¿Es la grabación del plan de ${planMonth(plans[0].month)}?` : '¿De qué plan es la grabación?'}>
              <div className="gd-plans">
                {plans.map((p) => {
                  const n = planFilmPieces(state, p).length;
                  return (
                    <button key={p.id} type="button" className={`gd-plan${p.id === planId ? ' on' : ''}`} aria-pressed={p.id === planId} onClick={() => { setPlanId(p.id); setPlanTouched(true); }}>
                      <b>{plans.length === 1 ? 'Sí' : `Plan de ${planMonth(p.month)}`}</b>
                      <span>{n} {n === 1 ? 'pieza' : 'piezas'} por grabar{p.status !== 'aprobado' ? ' · plan sin aprobar' : ''}</span>
                    </button>
                  );
                })}
                <button type="button" className={`gd-plan${!planId ? ' on' : ''}`} aria-pressed={!planId} onClick={() => { setPlanId(''); setPlanTouched(true); }}>
                  <b>No</b>
                  <span>Es otra cosa</span>
                </button>
              </div>
            </Field>
          )}
        </div>

        <div className="gd-preview">
          {!client ? (
            <div className="empty">Elegid la marca y os enseño cómo queda el día.</div>
          ) : (
            <>
              <h3 className="gd-h">Así queda</h3>
              {weekend && <div className="callout">Ese día no es laborable: no hay tareas que mover.</div>}
              <div className="gd-sum">
                <div><b>{fmtShort(date)}</b>{time ? ` · ${time}${until ? `–${until}` : ''}` : ''}</div>
                <div className="muted">Graban {shootersLabel(whoList)}{plan ? ` · ${pieces.length} piezas del plan` : ''}</div>
              </div>
              {preview && !preview.moves.length && !preview.stuck.length && <div className="empty" style={{ padding: '8px 2px' }}>Ese día no tenéis nada que mover. 🎬</div>}
              {preview && (
                <>
                  {preview.moves.length > 0 && <p className="muted gd-hint">Desmarcad lo que prefiráis dejar donde está.</p>}
                  <MoveList plan={preview} kind="dia" off={off} onToggle={toggle} title={`Para dejar el día libre (${preview.moves.filter((m) => m.why === 'dia').length})`} />
                  <MoveList plan={preview} kind="atrasada" off={off} onToggle={toggle} title={`Atrasadas que también os tocaban hoy (${preview.moves.filter((m) => m.why === 'atrasada').length})`} />
                  <MoveList plan={preview} kind="plan" off={off} onToggle={toggle} title={`Producción del plan: después de grabar (${preview.moves.filter((m) => m.why === 'plan').length})`} />
                  <Rest items={preview.stuck} title="No caben en otro día: se quedan como están" />
                  <Rest items={preview.kept} title="Se quedan ese día" />
                </>
              )}
              <p className="muted gd-hint">Si algo no os cuadra, después lo podéis mover a mano o deshacerlo desde el aviso.</p>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}

/** Tarjeta de Inicio: después de grabar, marcar qué se grabó. */
export function FilmedCards() {
  const { state, today } = useStore();
  const open = state.shoots.filter((s) => s.planId && s.status !== 'cerrada' && s.date <= today);
  return (
    <>
      {open.map((s) => (
        <FilmedCard key={s.id} shoot={s} />
      ))}
    </>
  );
}

function FilmedCard({ shoot }: { shoot: Shoot }) {
  const { state, api, today } = useStore();
  const plan = state.plans.find((p) => p.id === shoot.planId);
  const pieces = plan ? planFilmPieces(state, plan) : [];
  const [done, setDone] = useState<Set<string>>(() => new Set(pieces.map((p) => p.ref)));
  const client = state.clients.find((c) => c.id === shoot.clientId);
  const hhmm = new Date().toTimeString().slice(0, 5);
  const during = shoot.date === today && !!shoot.until && hhmm < shoot.until;
  const [open, setOpen] = useState(!during);
  if (!plan) return null;
  if (!open)
    return (
      <section className={`card gd-filmed${client ? ` sw-${client.swatch}` : ''}`}>
        <div className="card-h"><h3>Hoy se graba</h3><span className="sub">{shoot.time ? `${shoot.time}–` : 'hasta '}{shoot.until}</span></div>
        <p style={{ margin: '0 0 10px', fontSize: 14 }}>{shoot.title}{shoot.location ? ` · ${shoot.location}` : ''}. Al acabar, marcad qué piezas se han grabado.</p>
        <button className="btn sm" onClick={() => setOpen(true)}><Check />Marcar ahora</button>
      </section>
    );
  const left = pieces.filter((p) => !done.has(p.ref));
  const save = (another: boolean) => {
    api.closeShoot(shoot.id, [...done], pieces.map((p) => ({ ref: p.ref, taskId: p.task?.id })));
    if (left.length) {
      toast(`Guardado: ${left.length} ${left.length === 1 ? 'pieza queda' : 'piezas quedan'} pendiente${left.length === 1 ? '' : 's'} de grabación`);
      if (another) openShootDay({ clientId: shoot.clientId, planId: plan.id, date: addDays(today, 1), location: shoot.location });
    } else toast('¡Todo grabado! Las piezas pasan a «En producción»');
  };
  return (
    <section className={`card gd-filmed${client ? ` sw-${client.swatch}` : ''}`}>
      <div className="card-h">
        <h3>{shoot.date === today ? 'Al acabar: ¿qué se ha grabado?' : '¿Qué se grabó?'}</h3>
        <span className="sub">{shoot.title} · {fmtShort(shoot.date)}</span>
      </div>
      <div className="list">
        {pieces.map((p) => (
          <label className="trow gd-check" key={p.ref}>
            <input type="checkbox" checked={done.has(p.ref)} onChange={(e) => { const n = new Set(done); e.target.checked ? n.add(p.ref) : n.delete(p.ref); setDone(n); }} />
            <div className="body"><div className="title" style={{ fontWeight: 500 }}>{p.title}</div></div>
            <span className="tag">{p.ref}</span>
          </label>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10, alignItems: 'center' }}>
        <button className="btn primary sm" onClick={() => save(false)}><Check />{left.length ? `Guardar (${left.length} sin grabar)` : 'Se grabó todo'}</button>
        {left.length > 0 && <button className="btn sm" onClick={() => save(true)}><Camera />Guardar y buscar otro día</button>}
      </div>
      {left.length > 0 && <p className="muted" style={{ fontSize: 12.5, margin: '8px 0 0' }}>Lo que no se grabó se queda «pendiente de grabación».</p>}
      <div>
      </div>
    </section>
  );
}

/** «Repartir lo atrasado»: cada tarea al día menos cargado, sin pasarse de cuándo se publica. */
export function SpreadLateSheet({ late, onClose }: { late: Task[]; onClose: () => void }) {
  const { state, api, today } = useStore();
  const plan = useMemo(() => spreadOverdue(state, late, today), [state, late, today]);
  const go = () => {
    const before = api.moveTasks(plan.moves);
    toast(`${plan.moves.length} ${plan.moves.length === 1 ? 'tarea repartida' : 'tareas repartidas'}`, () => api.restoreTasks(before));
    onClose();
  };
  return (
    <Modal
      title="Repartir lo atrasado"
      sub="Cada tarea va al día con menos trabajo, antes de que se publique lo que prepara. Lo que ya va justo se queda para hoy."
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn primary" disabled={!plan.moves.length} onClick={go}><Shuffle />Repartir</button>
        </>
      }
    >
      {!plan.moves.length && <div className="empty">No hay nada que se pueda repartir.</div>}
      <MoveList plan={plan} />
      <Rest items={plan.kept} title="Se quedan como están" />
    </Modal>
  );
}

/* ---------------- Lista para el cliente antes de grabar ---------------- */
let listFn: ((shootId: string) => void) | null = null;
/** Abre el mensaje «esto es lo que necesitamos que tengáis listo» de una grabación. */
export const openShootList = (shootId: string) => listFn?.(shootId);

export function ShootListHost() {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    listFn = setId;
    return () => {
      listFn = null;
    };
  }, []);
  return id ? <ShootListSheet shootId={id} onClose={() => setId(null)} /> : null;
}

/** Grupos de lo que hay que tener listo: del guion (si lo hay) o de la lista del plan. */
export function readyGroups(state: ReturnType<typeof useStore>['state'], shoot: Shoot): { group: string; items: string[] }[] {
  const plan = state.plans.find((p) => p.id === shoot.planId);
  if (plan?.script?.ready?.length) return plan.script.ready.filter((g) => g.items.length);
  const list = (plan?.shootingList ?? []).map((x) => x.trim()).filter(Boolean);
  if (list.length) return [{ group: 'Para la grabación', items: list }];
  const shots = (shoot.prep ?? []).map((x) => x.text).filter(Boolean);
  return shots.length ? [{ group: 'Para la grabación', items: shots }] : [];
}

const isOurs = (g: string) => /material|equipo|c[aá]mara|nosotros|agencia|luces/i.test(g);

export function shootMessage(state: ReturnType<typeof useStore>['state'], shoot: Shoot, groups: { group: string; items: string[] }[]): string {
  const client = state.clients.find((c) => c.id === shoot.clientId);
  const fecha = fmtLongDate(shoot.date);
  const hora = shoot.time ? ` de ${shoot.time}${shoot.until ? ` a ${shoot.until}` : ''}` : '';
  const lines = [
    `¡Hola${client ? `, equipo de ${client.name}` : ''}! 👋`,
    `Os confirmamos la grabación del ${fecha}${hora}${shoot.location ? ` en ${shoot.location}` : ''}.`,
    '',
    'Para que salga todo genial, ¿nos podéis tener preparado esto?',
  ];
  for (const g of groups) {
    lines.push('', `*${g.group}*`, ...g.items.map((x) => `• ${x}`));
  }
  lines.push('', '¡Mil gracias! Cualquier duda nos decís. ☀️');
  return lines.join('\n');
}

function fmtLongDate(d: ISODate) {
  const s = new Date(d + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  return s;
}

function ShootListSheet({ shootId, onClose }: { shootId: string; onClose: () => void }) {
  const { state, api } = useStore();
  const shoot = state.shoots.find((s) => s.id === shootId);
  const groups = shoot ? readyGroups(state, shoot) : [];
  const [on, setOn] = useState<Set<string>>(() => new Set(groups.filter((g) => !isOurs(g.group)).map((g) => g.group)));
  const auto = shoot ? shootMessage(state, shoot, groups.filter((g) => on.has(g.group))) : '';
  const [text, setText] = useState<string | null>(null);
  if (!shoot) return null;
  const msg = text ?? auto;
  const taskId = `lista:${shoot.id}`;
  const sent = () => {
    if (state.tasks[taskId]) api.setStatus(taskId, 'hecha');
    toast('Hecho: lista enviada');
    onClose();
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(msg);
      toast('Mensaje copiado');
    } catch {
      toast('No se ha podido copiar');
    }
  };
  return (
    <Modal
      wide
      title="Lo que tiene que tener listo el cliente"
      sub={`${shoot.title} · ${fmtShort(shoot.date)}. Sale del guion de rodaje; podéis quitar grupos o retocar el texto.`}
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost left" onClick={sent}><Check />Ya lo he enviado</button>
          <button className="btn" onClick={copy}>Copiar</button>
          <a className="btn primary" href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener noreferrer">Abrir en WhatsApp</a>
        </>
      }
    >
      {groups.length === 0 ? (
        <div className="callout">Esta grabación no tiene guion ni lista del plan. Generad el guion de rodaje (paso 4 del plan) o escribid el mensaje a mano.</div>
      ) : (
        <div className="sl-groups">
          {groups.map((g) => (
            <label key={g.group} className={`chip-btn${on.has(g.group) ? '' : ' off'}`} aria-pressed={on.has(g.group)}>
              <input type="checkbox" hidden checked={on.has(g.group)} onChange={(e) => { const n = new Set(on); e.target.checked ? n.add(g.group) : n.delete(g.group); setOn(n); setText(null); }} />
              {g.group} · {g.items.length}
            </label>
          ))}
        </div>
      )}
      <textarea className="textarea sl-text" value={msg} onChange={(e) => setText(e.target.value)} />
      {text !== null && <button className="btn sm ghost" onClick={() => setText(null)}>Volver al texto automático</button>}
    </Modal>
  );
}
