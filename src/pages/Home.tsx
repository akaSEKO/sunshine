import { useState } from 'react';
import { AlertTriangle, ArrowRight, Plus, Shuffle } from 'lucide-react';
import { go } from '../router';
import { useStore } from '../store/store';
import {
  advantage, isDone, isPiece, madeNotScheduled, missedStories, overdue, pieceState, byPublish,
} from '../domain/selectors';
import { type ISODate, addDays, capitalize, diffDays, fmtDayMonth, fmtLong, fmtRelative, fmtShort, weekday } from '../domain/dates';
import type { Task } from '../domain/types';
import { PieceRow, TaskRow, openTask } from '../components/tasks';
import { CardRow } from '../components/CardRow';
import { unreadNotes, taskLabel, advantageTodo } from '../domain/selectors';
import { Modal } from '../components/ui';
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

/** Círculo de lo hecho hoy (6/14). */
function Ring({ done, total }: { done: number; total: number }) {
  const c = 2 * Math.PI * 26;
  const p = total ? done / total : 1;
  return (
    <svg className="hm-ring" viewBox="0 0 64 64" aria-label={`${done} de ${total} hechas`}>
      <circle cx="32" cy="32" r="26" fill="none" stroke="var(--line-2)" strokeWidth="7" />
      <circle cx="32" cy="32" r="26" fill="none" stroke="#f5b300" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${c * p} ${c}`} transform="rotate(-90 32 32)" />
      <text x="32" y="37" textAnchor="middle">{done}/{total}</text>
    </svg>
  );
}

export default function Home() {
  const { state, today } = useStore();
  const [spread, setSpread] = useState(false);
  const [bankFor, setBankFor] = useState<Task | null>(null);
  const [advFor, setAdvFor] = useState<string | null>(null);
  // Filtro por marca: al entrar en Inicio siempre empieza en «Todas»
  const [brand, setBrand] = useState<string>('all');
  const me = state.currentUser;
  const allClients = state.clients.filter((c) => !c.archived);
  const clients = brand === 'all' ? allClients : allClients.filter((c) => c.id === brand);
  const inBrand = (t: Task) => brand === 'all' || t.clientId === brand;
  const all = Object.values(state.tasks).filter(inBrand);

  const todayPieces = all.filter((t) => isPiece(t) && t.date === today);
  const nPosts = todayPieces.filter((t) => t.kind === 'post' && t.status !== 'omitida').length;
  const nStories = todayPieces.filter((t) => t.kind === 'story' && t.status !== 'omitida').length;
  const unscheduled = madeNotScheduled(state, today).filter(inBrand);
  const late = overdue(state, today).filter(inBrand);
  const missed = missedStories(state, today).filter(inBrand);
  const [warnList, setWarnList] = useState<'sin-programar' | 'no-subidas' | null>(null);
  const scrollTo = (id: string) => setWarnList(id === 'no-subidas' ? 'no-subidas' : 'sin-programar');

  // Una sola lista: lo que hay que hacer y lo que se sube, ordenado por el día en que se sube.
  // Si una pieza aún tiene su tarea de «crear» pendiente, sale solo la de crear (para no repetirla).
  const lateWork = late.filter((t) => !isPiece(t));
  const movableLate = lateWork.filter((t) => isMovable(state, t));
  const covered = new Set(Object.values(state.tasks).filter((t) => t.action === 'crear' && t.status === 'pendiente' && !isPiece(t)).flatMap((t) => t.items ?? []));
  const tomorrow = addDays(today, 1);
  const weekEnd = addDays(today, 6);
  const listFor = (from: ISODate, to: ISODate, withLate: boolean): Task[] => {
    const work = all.filter((t) => !isPiece(t) && t.date >= from && t.date <= to);
    const pcs = all.filter((t) => isPiece(t) && t.date >= from && t.date <= to && t.status !== 'omitida' && !covered.has(t.id));
    return [...(withLate ? lateWork : []), ...work, ...pcs].sort(byPublish(state));
  };
  const [tab, setTab] = useState<'hoy' | 'manana' | 'semana'>('hoy');
  const todayList = listFor(today, today, true);
  const list = tab === 'hoy' ? todayList : tab === 'manana' ? listFor(tomorrow, tomorrow, false) : listFor(today, weekEnd, true);
  const doneOf = (t: Task) => isDone(state, t) || (isPiece(t) && ['subida', 'programada'].includes(pieceState(t)));
  const todayDone = todayList.filter(doneOf).length;
  const todayOpen = todayList.length - todayDone;
  const advs = clients.map((c) => ({ c, days: advantage(state, today, c.id).days }));
  const minA = advs.length ? Math.min(...advs.map((x) => x.days)) : 0;
  const maxA = advs.length ? Math.max(...advs.map((x) => x.days)) : 0;
  const tightest = [...advs].sort((x, y) => x.days - y.days)[0]?.c.id;
  const emptyStory = todayPieces.find((t) => clients.find((c) => c.id === t.clientId)?.storyBank?.length && isEmptyStory(state, t));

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
      <div className="adv-brands home-brands" role="group" aria-label="Ver por marca">
        <button type="button" aria-pressed={brand === 'all'} onClick={() => setBrand('all')}>Todas</button>
        {allClients.map((c) => (
          <button key={c.id} type="button" className={`sw-${c.swatch}`} aria-pressed={brand === c.id} onClick={() => setBrand(c.id)}>{c.name}</button>
        ))}
      </div>

      {advFor && <AdvantageSheet clientId={advFor} onClose={() => setAdvFor(null)} />}

      <div className="home">
        <div>
          <section className="hm-hero">
            <Ring done={todayDone} total={todayList.length} />
            <div className="hm-hero-t">
              <b>{todayOpen === 0 ? (todayList.length ? 'Todo hecho por hoy' : 'Hoy no hay nada') : `${todayOpen} ${todayOpen === 1 ? 'cosa' : 'cosas'} por hacer hoy`}</b>
              <span className="muted">{nStories || nPosts ? `${[nStories ? `${nStories} ${nStories === 1 ? 'story' : 'stories'}` : '', nPosts ? `${nPosts} ${nPosts === 1 ? 'post' : 'posts'}` : ''].filter(Boolean).join(' y ')} ${nStories + nPosts === 1 ? 'se sube' : 'se suben'} hoy` : 'Hoy no se sube nada'}</span>
              {unscheduled.length > 0 && <button type="button" className="hm-warn" onClick={() => setWarnList('sin-programar')}><AlertTriangle />{unscheduled.length} {unscheduled.length === 1 ? 'hecha' : 'hechas'} sin programar ›</button>}
              {missed.length > 0 && <button type="button" className="hm-warn" onClick={() => setWarnList('no-subidas')}><AlertTriangle />{missed.length} {missed.length === 1 ? 'story' : 'stories'} sin marcar esta semana ›</button>}
            </div>
          </section>

          <button type="button" className="hm-adv" onClick={() => tightest && setAdvFor(tightest)}>
            <span className="hm-bars" aria-hidden="true">{advs.map(({ c, days }) => <i key={c.id} className={`sw-${c.swatch}`} style={{ height: 6 + Math.min(days, 7) * 3.4 }} />)}</span>
            <span className="hm-adv-t"><b>Días de ventaja</b><span className="muted">{advs.length === 1 ? (minA === 0 ? 'Al día' : `${minA} ${minA === 1 ? 'día' : 'días'} hechos por delante`) : minA === maxA ? `${minA} ${minA === 1 ? 'día' : 'días'} en todas` : `De ${minA} a ${maxA} días por marca`}</span></span>
            <span className="hm-go">Adelantar<ArrowRight /></span>
          </button>

          <div className="seg hm-seg" role="tablist">
            {([['hoy', 'Hoy'], ['manana', 'Mañana'], ['semana', 'Semana']] as const).map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
            ))}
          </div>

          {tab === 'hoy' && movableLate.length >= 2 && (
            <div className="gd-late">
              <span>{movableLate.length} tareas atrasadas. Mejor repartirlas que hacerlas todas hoy.</span>
              <button className="btn sm" onClick={() => setSpread(true)}><Shuffle />Repartir lo atrasado</button>
            </div>
          )}
          {tab === 'hoy' && emptyStory && (
            <button type="button" className="hm-bank" onClick={() => setBankFor(emptyStory)}>💡 Hay una story vacía hoy: usar una story de reserva</button>
          )}
          {list.length === 0 ? (
            <div className="empty">{tab === 'hoy' ? 'Nada para hoy.' : tab === 'manana' ? 'Nada para mañana.' : 'Nada esta semana.'}</div>
          ) : (
            <div className="list tc-list">{list.map((t) => <CardRow key={t.id} t={t} />)}</div>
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
      {spread && <SpreadLateSheet late={movableLate} onClose={() => setSpread(false)} />}
      {bankFor && <StoryBankPicker task={bankFor} onClose={() => setBankFor(null)} />}
      {warnList && (
        <Modal title={warnList === 'sin-programar' ? 'Hechas sin programar' : 'Stories sin marcar'} onClose={() => setWarnList(null)}>
          <p className="muted" style={{ marginTop: 0 }}>{warnList === 'sin-programar' ? 'Están terminadas pero falta programarlas en Metricool y marcarlas.' : 'Ni ✓ ni ✕: puede que se os olvidara subirlas o marcarlas.'}</p>
          <div className="list">{(warnList === 'sin-programar' ? unscheduled : missed).map((t) => <PieceRow key={t.id} t={t} showDate />)}</div>
        </Modal>
      )}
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
