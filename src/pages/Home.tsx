import { useState } from 'react';
import { ArrowUpRight, Camera, ImageUp, Plus, Shuffle } from 'lucide-react';
import { go } from '../router';
import { useStore } from '../store/store';
import { TileRow } from '../components/ui';
import {
  advantage, isDone, isPiece, madeNotScheduled, missedStories, overdue, pieceState, byKind,
} from '../domain/selectors';
import { addDays, capitalize, diffDays, fmtDayMonth, fmtLong, fmtRelative, fmtShort, weekday } from '../domain/dates';
import type { Task, UserId } from '../domain/types';
import { PieceRow, TaskRow, openTask } from '../components/tasks';
import { NewTaskSheet } from '../components/TaskSheet';
import { unreadNotes, taskLabel, advantageTodo } from '../domain/selectors';
import { Modal } from '../components/ui';
import { Fold, openFold } from '../components/Fold';
import { Linkified } from '../components/Notes';
import { Avatar } from '../components/ui';
import { isHoliday } from '../domain/engine';
import { FilmedCards, SpreadLateSheet, openShootDay } from '../components/ShootDay';
import { StoryBankPicker, isEmptyStory } from '../components/StoryBank';
import { isMovable } from '../domain/shootDay';

function greeting() {
  const h = new Date().getHours();
  return h < 13 ? 'Buenos días' : h < 20 ? 'Buenas tardes' : 'Buenas noches';
}

function Stat({ swatch, title, n, sub, onClick }: { swatch: string; title: string; n: number; sub: string; onClick?: () => void }) {
  return (
    <button className={`stat sw-${swatch}${n === 0 ? ' done' : ''}`} onClick={onClick}>
      <span className="t">
        {title}
        <span className="go"><ArrowUpRight /></span>
      </span>
      <span className="n">{n}</span>
      <span className="s">{sub}</span>
    </button>
  );
}

export default function Home() {
  const { state, today } = useStore();
  const [newTask, setNewTask] = useState(false);
  const [spread, setSpread] = useState(false);
  const [bankFor, setBankFor] = useState<Task | null>(null);
  const [advFor, setAdvFor] = useState<string | null>(null);
  const me = state.currentUser;
  const clients = state.clients.filter((c) => !c.archived);
  const all = Object.values(state.tasks);

  const todayPieces = all.filter((t) => isPiece(t) && t.date === today);
  const stat = (kind: 'story' | 'post') => {
    const list = todayPieces.filter((t) => t.kind === kind && t.status !== 'omitida');
    const open = list.filter((t) => ['sin-crear', 'sin-programar'].includes(pieceState(t))).length;
    const prog = list.filter((t) => pieceState(t) === 'programada').length;
    return { total: list.length, open, prog };
  };
  const st = stat('story');
  const po = stat('post');
  const unscheduled = madeNotScheduled(state, today);
  const late = overdue(state, today);
  const missed = missedStories(state, today);

  const scrollTo = (id: string) => openFold(id);

  // Bloques de trabajo de hoy
  const lateWork = late.filter((t) => !isPiece(t));
  const movableLate = lateWork.filter((t) => isMovable(state, t));
  const block = (who: UserId | 'ambos'): Task[] => {
    const pick = (t: Task) => t.assignee === who;
    const todays = all.filter((t) => !isPiece(t) && t.date === today && pick(t)).sort(byKind);
    return [...lateWork.filter(pick), ...todays];
  };
  const blocks: { who: UserId | 'ambos'; label: string }[] = [
    { who: 'ambos', label: 'Los dos' },
    { who: me, label: me === 'jenni' ? 'Jenni' : 'Sergio' },
    { who: me === 'jenni' ? 'sergio' : 'jenni', label: me === 'jenni' ? 'Sergio' : 'Jenni' },
  ];
  const todayWorkOpen = blocks.reduce((n, b) => n + block(b.who).filter((t) => !isDone(state, t)).length, 0);

  // Avisos
  const notices: { text: string; tone: 'warn' | 'bad' | 'ok' | 'mute'; act?: () => void }[] = [];
  if (unscheduled.length) notices.push({ text: `${unscheduled.length} ${unscheduled.length === 1 ? 'pieza hecha' : 'piezas hechas'} sin programar en Metricool`, tone: 'warn', act: () => scrollTo('sin-programar') });
  if (missed.length) notices.push({ text: `${missed.length} ${missed.length === 1 ? 'story no subida' : 'stories no subidas'} esta semana (sin ✓ ni ✕)`, tone: 'bad', act: () => scrollTo('no-subidas') });
  const nextHol = state.holidays.find((h) => h.to >= today && diffDays(h.from, today) <= 30);
  if (nextHol) {
    const pieces = all.filter((t) => isPiece(t) && t.date >= nextHol.from && t.date <= nextHol.to && t.status !== 'omitida');
    const ready = pieces.filter((t) => t.prep === 'programada' || t.status === 'hecha').length;
    notices.push({
      text: `${nextHol.label} (${fmtDayMonth(nextHol.from)}–${fmtDayMonth(nextHol.to)}): ${ready} de ${pieces.length} piezas de esos días ya programadas.`,
      tone: ready === pieces.length ? 'ok' : 'mute',
    });
  }
  const tomorrow = addDays(today, 1);
  const prio = all.filter((t) => isPiece(t) && t.date === tomorrow && t.priority && t.status !== 'omitida');
  for (const c of clients) {
    if (prio.some((t) => t.clientId === c.id)) notices.push({ text: `Mañana es día prioritario para ${c.name}.`, tone: 'mute' });
  }
  const patriTomorrow = all.find((t) => t.date === tomorrow && t.block);
  if (patriTomorrow) notices.push({ text: 'Mañana viernes: proyecto Patri por la mañana.', tone: 'mute' });
  const soon = all.filter((t) => (t.kind === 'rodaje' || t.kind === 'reunion') && t.date >= today && diffDays(t.date, today) <= 3);
  for (const t of soon) notices.push({ text: `${t.kind === 'rodaje' ? 'Rodaje' : 'Reunión'} ${fmtRelative(t.date, today)}: ${t.title}`, tone: 'mute', act: () => openTask(t.id) });

  const upcoming = all.filter((t) => (t.kind === 'rodaje' || t.kind === 'reunion') && t.date >= today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5);
  const hol = isHoliday(today, state.holidays);
  const unread = unreadNotes(state, me);

  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">{capitalize(fmtLong(today))}{hol ? ` · ${hol.label}` : weekday(today) === 5 ? ' · mañana de Patri' : ''}</p>
          <h1>{greeting()}, {me === 'jenni' ? 'Jenni' : 'Sergio'}</h1>
        </div>
      </div>
      <TileRow
        label="Accesos rápidos"
        tiles={[
          { key: 'tarea', label: 'Nueva tarea', sub: 'Para hoy u otro día', icon: Plus, c: '#ff7a45', onClick: () => setNewTask(true) },
          { key: 'grabar', label: 'Hoy toca grabación', sub: 'Os dejo el día libre', icon: Camera, c: '#5b7cff', onClick: () => openShootDay({}) },
          { key: 'subir', label: 'Metricool', sub: 'Subir y programar', icon: ImageUp, c: '#f2a516', onClick: () => go({ name: 'metricool' }) },
        ]}
      />

      <div className="grid g4" style={{ marginBottom: 16 }}>
        <Stat swatch="mint" title="Stories de hoy" n={st.open} sub={st.total ? `por subir · ${st.prog} de ${st.total} programadas` : 'Hoy no hay stories'} onClick={() => scrollTo('hoy')} />
        <Stat swatch="pink" title="Posts de hoy" n={po.open} sub={po.total ? `por subir · ${po.prog} de ${po.total} programados` : 'Hoy no se sube ningún post'} onClick={() => scrollTo('hoy')} />
        <Stat swatch="butter" title="Sin programar" n={unscheduled.length} sub="hechas, falta Metricool" onClick={() => scrollTo('sin-programar')} />
        <Stat swatch="lilac" title="Atrasadas" n={late.length} sub={late.length ? 'de días anteriores' : 'Nada pendiente de atrás'} onClick={() => scrollTo('trabajo')} />
      </div>

      <Fold id="ventaja" className="adv" title="Días de ventaja" sub="Cuántos días tenéis ya hechos por delante · tocad una marca para adelantar">
        <div className="adv-list">
          {clients.map((c) => {
            const a = advantage(state, today, c.id);
            const p = Math.min(100, Math.round((a.days / 30) * 100));
            return (
              <button key={c.id} type="button" className={`adv-row sw-${c.swatch}`} onClick={() => setAdvFor(c.id)}>
                <b>{c.name}</b>
                <span className="adv-bar"><i style={{ width: `${Math.max(3, p)}%` }} /></span>
                <span className="adv-n">{a.days === 0 ? 'Al día' : `${a.days} ${a.days === 1 ? 'día' : 'días'}`}</span>
                {a.nextGap && <small>Lo siguiente por hacer: {fmtShort(a.nextGap)}</small>}
              </button>
            );
          })}
        </div>
      </Fold>

      {advFor && <AdvantageSheet clientId={advFor} onClose={() => setAdvFor(null)} />}

      <div className="home">
        <div>
          <Fold id="hoy" title="Hoy se sube" count={todayPieces.filter((t) => ['sin-crear', 'sin-programar'].includes(pieceState(t))).length} hot sub="✓ subida · programada · ✕ hoy no">
            {todayPieces.length === 0 && <div className="empty">Hoy no hay nada que subir.</div>}
            {clients.map((c) => {
              const list = todayPieces.filter((t) => t.clientId === c.id).sort((a, b) => (a.kind === b.kind ? (a.time ?? '99').localeCompare(b.time ?? '99') : a.kind === 'post' ? -1 : 1));
              if (!list.length) return null;
              const left = list.filter((t) => ['sin-crear', 'sin-programar'].includes(pieceState(t))).length;
              const empty = c.storyBank?.length ? list.find((t) => isEmptyStory(state, t)) : undefined;
              return (
                <div className={`group sw-${c.swatch}`} key={c.id}>
                  <div className="group-h">
                    <a href={`#cliente-${c.id}`} style={{ textDecoration: 'none' }}><b>{c.name}</b></a>
                    <span style={{ fontSize: 12.5, display: 'flex', gap: 8, alignItems: 'center' }}>
                      {empty && <button className="btn sm" onClick={() => setBankFor(empty)}>💡 Story de reserva</button>}
                      {left ? `${left} por cubrir` : 'Todo listo'}
                    </span>
                  </div>
                  {list.map((t) => (
                    <PieceRow key={t.id} t={t} showClient={false} />
                  ))}
                </div>
              );
            })}
          </Fold>

          <Fold id="trabajo" title="Tareas de hoy" count={todayWorkOpen} defaultOpen={todayWorkOpen > 0} sub={<a href={`#tareas-${me}`}>Ver todas las mías</a>}>
            {movableLate.length >= 2 && (
              <div className="gd-late">
                <span>{movableLate.length} tareas atrasadas. Mejor repartirlas que hacerlas todas hoy.</span>
                <button className="btn sm" onClick={() => setSpread(true)}><Shuffle />Repartir lo atrasado</button>
              </div>
            )}
            {blocks.map((b) => {
              const list = block(b.who);
              return (
                <div key={b.who} style={{ marginBottom: 14 }}>
                  <div className="label" style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>{b.label}</span>
                    <span>{list.filter((t) => isDone(state, t)).length}/{list.length}</span>
                  </div>
                  {list.length === 0 ? (
                    <div className="empty" style={{ padding: '6px 2px' }}>Nada para hoy.</div>
                  ) : (
                    <div className="list">{list.map((t) => <TaskRow key={t.id} t={t} />)}</div>
                  )}
                </div>
              );
            })}
          </Fold>

          {unscheduled.length > 0 && (
            <Fold id="sin-programar" title="Hechas sin programar" count={unscheduled.length} hot sub="Programadlas en Metricool y marcad el calendario">
              <div className="list">{unscheduled.map((t) => <PieceRow key={t.id} t={t} showDate />)}</div>
            </Fold>
          )}

          {missed.length > 0 && (
            <Fold id="no-subidas" title="No subidas" count={missed.length} hot sub="Ni ✓ ni ✕: posible olvido">
              <div className="list">{missed.map((t) => <PieceRow key={t.id} t={t} showDate />)}</div>
            </Fold>
          )}
        </div>

        <div>
          <FilmedCards />
          {unread.length > 0 && (
            <section className="card sw-pink" style={{ boxShadow: 'none' }}>
              <div className="card-h"><h3>Notas nuevas</h3><span className="sub">{unread.length}</span></div>
              <div className="list">
                {unread.slice(0, 6).map((n) => {
                  const tid = n.taskId ?? Object.values(state.tasks).find((t) => n.slot && `${t.ruleId}|${new Date(t.date + 'T12:00').getDay()}` === n.slot && t.date >= today)?.id;
                  const t = tid ? state.tasks[tid] : undefined;
                  return (
                    <div className="trow" key={n.id} style={{ cursor: t ? 'pointer' : undefined, alignItems: 'flex-start' }} onClick={() => t && openTask(t.id)}>
                      <Avatar who={n.author} size="xs" />
                      <div className="body">
                        <div className="title" style={{ fontWeight: 500 }}><Linkified text={n.text} /></div>
                        <div className="meta"><span className="tag">{n.kind === 'permanente' ? 'Nota permanente · ' : ''}{t ? taskLabel(state, t) : 'Tarea'}</span></div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
          <section className="card">
            <div className="card-h"><h3>Avisos</h3></div>
            {notices.length === 0 ? (
              <div className="empty">Todo en orden.</div>
            ) : (
              <div className="list">
                {notices.map((n, i) => (
                  <div className="trow" key={i} style={{ cursor: n.act ? 'pointer' : undefined }} onClick={n.act}>
                    <span className={`dot`} style={{ background: n.tone === 'bad' ? 'var(--bad)' : n.tone === 'warn' ? 'var(--warn)' : n.tone === 'ok' ? 'var(--ok)' : 'var(--line-2)' }} />
                    <div className="body"><div className="title" style={{ fontWeight: 500 }}>{n.text}</div></div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="card">
            <div className="card-h">
              <h3>Rodajes y reuniones</h3>
              <a className="sub" href="#calendario">Ver todo</a>
            </div>
            {upcoming.length === 0 ? (
              <div className="empty">
                No hay ninguno previsto.
                <a className="btn sm" href="#calendario"><Plus />Planificar</a>
              </div>
            ) : (
              <div className="list">
                {upcoming.map((t) => (
                  <div className="trow" key={t.id} onClick={() => openTask(t.id)} style={{ cursor: 'pointer' }}>
                    <div className="body">
                      <div className="title">{t.title}</div>
                      <div className="meta"><span className="tag">{t.kind === 'rodaje' ? 'Rodaje' : 'Reunión'} · {fmtShort(t.date)}{t.time ? ` · ${t.time}` : ''}</span></div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>


        </div>
      </div>
      {newTask && <NewTaskSheet onClose={() => setNewTask(false)} />}
      {spread && <SpreadLateSheet late={movableLate} onClose={() => setSpread(false)} />}
      {bankFor && <StoryBankPicker task={bankFor} onClose={() => setBankFor(null)} />}
    </>
  );
}

/** Tareas para ganar ventaja: se elige la marca (primero las que van más justas) y salen sus próximas piezas sin hacer. */
function AdvantageSheet({ clientId, onClose }: { clientId: string; onClose: () => void }) {
  const { state, today } = useStore();
  const [cid, setCid] = useState(clientId);
  const brands = state.clients
    .filter((c) => !c.archived)
    .map((c) => ({ c, days: advantage(state, today, c.id).days }))
    .sort((x, y) => x.days - y.days || x.c.name.localeCompare(y.c.name));
  const c = state.clients.find((x) => x.id === cid);
  const a = advantage(state, today, cid);
  const todo = advantageTodo(state, today, cid, 12);
  if (!c) return null;
  const days = (n: number) => `${n} ${n === 1 ? 'día' : 'días'}`;
  const end = todo.length ? todo[todo.length - 1].daysAfter : a.days;
  const WD3 = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  return (
    <Modal title="Ganar ventaja" onClose={onClose} cls="adv-sheet">
      <div className="adv-brands" role="group" aria-label="Marca">
        {brands.map(({ c: b, days: d }) => (
          <button key={b.id} type="button" aria-pressed={b.id === cid} className={`sw-${b.swatch}`} onClick={() => setCid(b.id)}>
            {b.name}<small>{d === 0 ? 'al día' : days(d)}</small>
          </button>
        ))}
      </div>
      <div className="adv-sum">
        <span className="adv-big">{a.days}</span>
        <span className="adv-arrow">→</span>
        <span className="adv-big to">{end}</span>
        <span className="adv-sum-t"><b>días de ventaja</b><small>{todo.length ? `si hacéis ${todo.length === 1 ? 'esta' : `estas ${todo.length}`}` : 'todo hecho'}</small></span>
      </div>
      {todo.length === 0 ? (
        <div className="empty">Todo lo que hay en el calendario de {c.name} está hecho. Para ganar más ventaja, pasad el plan del mes que viene al calendario.</div>
      ) : (
        <div className="adv-todo">
          {todo.map(({ piece, crear, daysAfter }, i) => {
            const before = i === 0 ? a.days : todo[i - 1].daysAfter;
            const gain = daysAfter - before;
            return (
              <div key={piece.id} className="adv-step">
                <div className="adv-step-h">
                  <span className="adv-date"><small>{WD3[weekday(piece.date)]}</small><b>{Number(piece.date.slice(8))}</b></span>
                  <b>{piece.kind === 'story' ? 'Story' : 'Post'}</b>
                  <span className="adv-gain">{gain > 0 ? `+${days(gain)}` : '+0'}</span>
                </div>
                <div className="list">
                  {crear && <TaskRow t={crear} showClient={false} />}
                  <PieceRow t={piece} showClient={false} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
