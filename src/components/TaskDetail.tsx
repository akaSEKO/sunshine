// Ficha de una tarea o pieza (post, story, rodaje…): lo de dentro primero, bonito y con botones.
// Cabecera de color, estado con botones y tres pestañas: Contenido, Notas y Detalles.
import { Suspense, lazy, useMemo, useState, type ReactNode } from 'react';
import type { Client, ContentPlan } from '../domain/types';

/** La hoja del plan (el editor del PDF pesa: se carga solo al abrirla) */
const PlanSheet = lazy(() =>
  import('./PlanDoc').then((m) => ({
    default: ({ plan, client, idx, story }: { plan: ContentPlan; client: Client; idx: number; story?: boolean }) => (
      <m.PlanSheetPage plan={plan} client={client} page={m.planPageIndex(plan, idx, story)} />
    ),
  })),
);
import {
  CalendarCheck, Check, Clapperboard, ExternalLink, FileText, Film, Image as ImageIcon, Images,
  LayoutGrid, Megaphone, MessageCircle, Pencil, Send, Smartphone, Sparkles, Star, Trash2, Upload, Users, X,
  Type, GraduationCap, Copy, Plus, WandSparkles, Hand, Loader2, RotateCcw, Undo2, Eraser,
} from 'lucide-react';
import { useMedia } from '../lib/media';
import { DayBox } from './CardRow';
import { useStore } from '../store/store';
import type { PostCard, Task } from '../domain/types';
import { claimOf, customTitle, isBatch, isPiece, itemsOf, kindLabel, notesOf, pieceState, taskLabel, actionOf, publishDate, ACT_LABEL, pieceType } from '../domain/selectors';
import { addDays, capitalize, fmtLong, monthName } from '../domain/dates';
import { planAssignment, withDays } from '../domain/plans';
import { marksOf, notifyDone, toggleMark, type Mark } from '../lib/marks';
import { openCopys } from './CopySheet';
import { notifyPartner } from '../lib/notify';
import { openPublisher } from './Publisher';
import { NotesPanel } from './Notes';
import { AssigneeSeg, Field, Modal, toast } from './ui';
import { ActTag, BatchRow, timeLabel } from './tasks';
import { Box, DayPick, TimePick, WhoPick } from './Picks';
import { go } from '../router';
import { openShootList } from './ShootDay';
import { StoryBankPicker, isEmptyStory } from './StoryBank';
import { defaultFormat, detectTopic, MAX_COUNT } from '../domain/proTexts';
import { proTexts } from '../lib/assistant';
import { PieceChat } from './PieceChat';
import { PieceStudio } from './PieceStudio';
import { cloudEnabled } from '../lib/supabase';
import { thumbB64 } from '../lib/storyRender';
import { resolveMedia } from '../lib/media';
import { ui } from '../lib/uisound';

const WHO: Record<string, string> = { jenni: 'Jenni', sergio: 'Sergio', ambos: 'Los dos' };

/**
 * Plan de una pieza: si su ficha ya viene del plan (exportado), ese. Si no, busca entre los planes de la marca
 * sin exportar cuál la ocuparía (así la story enseña su pack: vídeo, foto, encuesta… aunque falte exportar).
 */
function planLinkOf(state: ReturnType<typeof useStore>['state'], piece?: Task, card?: PostCard): { plan: ContentPlan; idx: number; story: boolean; pending: boolean } | undefined {
  if (!piece) return undefined;
  if (card?.fromPlan) {
    const plan = state.plans.find((p) => p.id === card.fromPlan!.planId);
    return plan ? { plan, idx: card.fromPlan.idx, story: !!card.fromPlan.story, pending: false } : undefined;
  }
  if (piece.kind !== 'story' && piece.kind !== 'post') return undefined;
  const story = piece.kind === 'story';
  for (const plan of state.plans) {
    if (plan.clientId !== piece.clientId || plan.status === 'aprobado') continue;
    if (story ? !plan.stories?.length : !plan.items.length) continue;
    const idx = planAssignment(state, plan, story ? 'story' : 'post').findIndex((t) => t?.id === piece.id);
    if (idx >= 0) return { plan, idx, story, pending: true };
  }
  return undefined;
}

/** La pieza que hay «dentro»: la propia (si es post/story) o la que prepara una tarea de crear. */
function innerPiece(state: ReturnType<typeof useStore>['state'], t: Task): Task | undefined {
  if (isPiece(t)) return t;
  if (t.action === 'crear') return itemsOf(state, t)[0];
  return undefined;
}

function formatIcon(t: Task, card?: PostCard) {
  if (t.kind === 'rodaje') return Clapperboard;
  if (t.kind === 'reunion') return Users;
  if (t.kind === 'meta_ad') return Megaphone;
  if (t.kind === 'planificar') return LayoutGrid;
  if (t.kind === 'story') return Smartphone;
  const f = card?.format ?? '';
  if (f === 'Reel') return Film;
  if (f.startsWith('Carrusel')) return Images;
  if (t.kind === 'post') return ImageIcon;
  return Sparkles;
}

/** Todo lo que necesita cualquiera de las tres versiones. */
function useDetail(id: string, onClose: () => void) {
  const { state, api, today } = useStore();
  const t = state.tasks[id];
  const [draft, setDraft] = useState<Task | undefined>(t);
  const client = t ? state.clients.find((c) => c.id === t.clientId) : undefined;
  const piece = t ? innerPiece(state, t) : undefined;
  const card = piece ? state.posts[piece.id] : undefined;
  // El plan que toca a esta pieza: el que ya está en el calendario o, si aún no se ha exportado, el que le tocaría
  const link = useMemo(() => planLinkOf(state, piece, card), [state, piece, card]);
  const plan = link?.plan;
  const planItem = plan && link && !link.story ? plan.items[link.idx] : undefined;
  const planPack = plan && link?.story ? plan.stories?.[link.idx] : undefined;
  const color = planItem?.color || planPack?.color || (client ? `var(--dot-${client.swatch})` : '#7a6a55');
  const dirty = !!t && !!draft && ['title', 'date', 'time', 'assignee', 'note', 'priority'].some((k) => (draft as any)[k] !== (t as any)[k]);
  const save = () => {
    if (!t || !draft) return onClose();
    if (draft.assignee !== t.assignee && draft.assignee !== state.currentUser)
      notifyPartner({ type: 'asignada', taskId: id, taskTitle: taskLabel(state, { ...t, ...draft }), to: draft.assignee });
    if (dirty)
      api.updateTask(id, {
        title: draft.title, date: draft.date, time: draft.time || undefined, assignee: draft.assignee, note: draft.note, priority: draft.priority,
        timeMode: draft.time ? draft.timeMode ?? 'a las' : undefined,
      });
    onClose();
  };
  const del = () => {
    if (!t) return;
    const snapshot = t;
    api.deleteTask(id);
    toast('Tarea eliminada', () => api.addTask({ ...snapshot }));
    onClose();
  };
  return { state, api, today, t, draft, setDraft, client, piece, card, plan, link, planItem, planPack, color, dirty, save, del };
}
type D = ReturnType<typeof useDetail>;

/* ---------------- Piezas compartidas ---------------- */

/** Estado de la pieza con botones grandes: Terminado → Programado → Subido (y «no se sube» en stories). */
function StatusSteps({ d, big }: { d: D; big?: boolean }) {
  const { t, api, state, piece } = d;
  if (!t) return null;
  // «Crear post»: los pasos se marcan en su publicación (la de «Subir post»), así se ve igual en los dos sitios
  if (!isPiece(t) && piece && t.action === 'crear') {
    const m = marksOf(piece);
    const steps: { k: Mark; l: string; icon: ReactNode }[] = [
      { k: 'terminado', l: 'Terminado', icon: <Check /> },
      { k: 'programado', l: 'Programado', icon: <CalendarCheck /> },
      { k: 'subido', l: 'Subido', icon: <Upload /> },
    ];
    return (
      <div className={`td-steps${big ? ' big' : ''}`}>
        {steps.map((s) => (
          <button key={s.k} className={`td-step${m[s.k] ? ' on' : ''}`} data-k={s.k} aria-pressed={m[s.k]} onClick={() => {
            const on = toggleMark(api, state, piece, s.k);
            // La tarea de crear queda hecha en cuanto la publicación está terminada (o más)
            if (on && t.status !== 'hecha') api.setStatus(t.id, 'hecha');
            if (!on && s.k === 'terminado') api.setStatus(t.id, 'pendiente');
          }}>
            <span className="ic">{s.icon}</span>
            <b>{s.l}</b>
          </button>
        ))}
      </div>
    );
  }
  if (!isPiece(t)) {
    const done = t.status === 'hecha';
    return (
      <div className={`td-steps${big ? ' big' : ''}`}>
        <button className={`td-step${done ? ' on' : ''}`} data-k="terminado" onClick={() => { api.setStatus(t.id, done ? 'pendiente' : 'hecha'); if (!done) notifyDone(state, t); }}>
          <span className="ic"><Check /></span>
          <b>{done ? 'Hecha' : 'Marcar como hecha'}</b>
        </button>
      </div>
    );
  }
  const m = marksOf(t);
  const omit = pieceState(t) === 'omitida';
  const steps: { k: Mark; l: string; icon: ReactNode }[] = [
    { k: 'terminado', l: 'Terminado', icon: <Check /> },
    { k: 'programado', l: 'Programado', icon: <CalendarCheck /> },
    { k: 'subido', l: 'Subido', icon: <Upload /> },
  ];
  return (
    <div className={`td-steps${big ? ' big' : ''}`}>
      {steps.map((s) => (
        <button key={s.k} className={`td-step${m[s.k] ? ' on' : ''}`} data-k={s.k} aria-pressed={m[s.k]} onClick={() => toggleMark(api, state, t, s.k)}>
          <span className="ic">{s.icon}</span>
          <b>{s.l}</b>
        </button>
      ))}
      {t.kind === 'story' && (
        <button className={`td-step x${omit ? ' on' : ''}`} aria-pressed={omit} onClick={() => api.setStatus(t.id, omit ? 'pendiente' : 'omitida')}>
          <span className="ic"><X /></span>
          <b>{omit ? 'Quitada' : 'No se sube'}</b>
        </button>
      )}
    </div>
  );
}

/** Lo que hay dentro del post: título, formato, pilar, idea, copy… y la hoja del plan. */
function Inside({ d, onClose, flat }: { d: D; onClose: () => void; flat?: boolean }) {
  const { card, plan, link, planItem, planPack, client, state, t, piece } = d;
  const [sheet, setSheet] = useState(false);
  const [bank, setBank] = useState(false);
  if (!t) return null;
  const idea = planItem?.description || planPack?.description || card?.idea;
  const how = planItem?.how || planPack?.how;
  const pieces = planPack?.pieces;
  // Sin exportar, la ficha aún no tiene el título del plan: se enseña aquí
  const planTitle = link?.pending ? planItem?.concept || planPack?.concept : undefined;
  const empty = !card?.title && !idea && !pieces?.length && !card?.copy && !card?.script && !t.note;
  return (
    <div className={`td-inside${flat ? ' flat' : ''}`}>
      {plan && link && (
        <div className={`td-from${link.pending ? ' pending' : ''}`}>
          <FileText />
          {plan.name || `Plan de ${monthName(Number(plan.month.slice(5, 7)) - 1)}`} · {link.story ? `pack ${link.idx + 1}` : `publicación ${link.idx + 1}`}
          {link.pending && <small>Aún no está en el calendario: exportad el plan para que se quede en este día.</small>}
        </div>
      )}
      {(card?.format || card?.pillar) && (
        <div className="td-tags">
          {card?.format && <span className="td-tag strong">{card.format}</span>}
          {card?.pillar && <span className="td-tag">{card.pillar}</span>}
          {card?.state && card.state !== 'Idea' && <span className="td-tag soft">{card.state}</span>}
        </div>
      )}
      {planTitle && <p className="td-ptitle">{planItem?.format ? `${planItem.format} · ` : ''}{planTitle}</p>}
      {idea && <p className="td-idea">{idea}</p>}
      {how && (
        <ol className="td-how">
          {how.split(/\n+/).map((x) => x.replace(/^\s*(\d+[.)]|[-•])\s*/, '').trim()).filter(Boolean).slice(0, 6).map((x, i) => <li key={i}>{x}</li>)}
        </ol>
      )}
      {pieces && pieces.length > 0 && (
        <div className="td-pack">
          {pieces.map((p, i) => (
            <div className="td-packp" key={i}>
              <span>{i + 1}</span>
              <div><b>{(p.kind as string) === 'Texto' ? 'Foto' : p.kind}</b>{p.desc ? ` · ${p.desc}` : ''}</div>
            </div>
          ))}
        </div>
      )}
      {card?.copy && (
        <div className="td-quote"><small>Copy</small>{card.copy}</div>
      )}
      {card?.script && (
        <div className="td-quote"><small>Guion</small>{card.script}</div>
      )}
      {t.note && <div className="td-quote"><small>Descripción</small>{t.note}</div>}
      {empty && (
        <p className="td-empty">
          {piece ? 'Todavía no tiene contenido. Cuando el plan de contenido le asigne una idea, aparecerá aquí.' : 'Sin descripción.'}
        </p>
      )}
      {piece?.kind === 'story' && isEmptyStory(state, piece) && (
        <div className="td-row">
          <button className="btn sm" onClick={() => setBank(true)}><Sparkles />Usar una story de reserva</button>
        </div>
      )}
      {bank && piece && <StoryBankPicker task={piece} onClose={() => setBank(false)} />}
      {plan && link && client && (
        <div className="td-row">
          <button className="btn sm" onClick={() => setSheet((v) => !v)}><FileText />{sheet ? 'Ocultar la hoja' : 'Ver la hoja del plan'}</button>
          <button className="btn sm ghost" onClick={() => { onClose(); go({ name: 'plan', id: plan.id }); }}>Abrir el plan</button>
        </div>
      )}
      {sheet && plan && link && client && (
        <div style={{ marginTop: 12 }}>
          <Suspense fallback={<p className="muted">Cargando la hoja…</p>}>
            <PlanSheet plan={withDays(state, plan)} client={client} idx={link.idx} story={link.story} />
          </Suspense>
        </div>
      )}
    </div>
  );
}

/** Botones de acción grandes con icono. */
/** Receta de edición de la marca, a la vista al crear. */
function RecipeBox({ r }: { r: NonNullable<Client['recipe']> }) {
  const rows: [string, string | undefined][] = [['Color', r.color], ['Tipografías', r.fonts], ['Exportar', r.export], ['Música', r.music], ['Siempre / nunca', r.notes]];
  return (
    <div className="recipe-box">
      <b>Receta de edición</b>
      {rows.filter(([, v]) => v).map(([k, v]) => <p key={k}><span>{k}</span>{v}</p>)}
    </div>
  );
}

function ActionTiles({ d, onClose }: { d: D; onClose: () => void }) {
  const { state, api } = useStore();
  const { t, piece, client } = d;
  if (!t) return null;
  const canva = client && (piece?.kind === 'story' ? client.canvaStories : client.canvaFeed);
  const tiles: { l: string; s?: string; icon: ReactNode; on: () => void; tone?: string }[] = [];
  // «Lo cojo yo»: para no hacer los dos la misma pieza
  if (piece && piece.status === 'pendiente' && piece.prep !== 'programada') {
    const cl = claimOf(state, piece.id);
    const me = state.currentUser;
    const who = (u: string) => (u === 'jenni' ? 'Jenni' : 'Sergio');
    tiles.push(
      !cl
        ? { l: 'Lo cojo yo', s: 'para que no la haga el otro', icon: <Hand />, on: () => { api.patchPost(piece.id, { claim: { by: me, at: new Date().toISOString() } }); toast(`${who(me === 'jenni' ? 'sergio' : 'jenni')} verá que la tienes tú.`); }, tone: 'mc' }
        : cl.by === me
          ? { l: 'La tengo yo', s: 'tocar para soltarla', icon: <Hand />, on: () => api.patchPost(piece.id, { claim: undefined }), tone: 'claim' }
          : { l: `La tiene ${who(cl.by)}`, s: 'mejor otra', icon: <Hand />, on: () => { if (confirm(`${who(cl.by)} está con esta. ¿Cogerla tú igualmente?`)) api.patchPost(piece.id, { claim: { by: me, at: new Date().toISOString() } }); }, tone: 'claim' },
    );
  }
  if (piece && piece.status !== 'hecha' && piece.status !== 'omitida')
    tiles.push({ l: 'Programar', s: 'en Metricool', icon: <Send />, on: () => openPublisher({ taskId: piece.id }), tone: 'mc' });
  if (canva) tiles.push({ l: 'Abrir Canva', s: piece?.kind === 'story' ? 'historias' : 'feed', icon: <ExternalLink />, on: () => window.open(canva, '_blank', 'noopener'), tone: 'canva' });
  // Edición de foto (antes era una sección aparte): la conversación de ChatGPT de la marca, desde la propia publicación
  if (piece?.kind === 'post' && client && t.action === 'crear')
    tiles.push({
      l: 'Editar foto', s: client.chatgptPhotoUrl ? 'con ChatGPT' : 'falta el enlace', icon: <WandSparkles />,
      on: () => (client.chatgptPhotoUrl ? window.open(client.chatgptPhotoUrl, '_blank', 'noopener') : toast(`Falta la conversación de ChatGPT de ${client.name}: pegadla en Ajustes → Marcas.`)),
    });
  if (piece?.kind === 'post' && client) tiles.push({ l: 'Ficha del feed', s: client.name, icon: <LayoutGrid />, on: () => { onClose(); go({ name: 'cliente', id: client.id }); } });
  if (piece?.kind === 'post' && client) {
    const c = d.state.posts[piece.id];
    tiles.push({ l: 'Copys y textos', s: c?.copy?.trim() ? (c.copyBy === 'banano' ? 'de Claude, sin revisar' : '✓ hecho') : 'escribirlo con Claude', icon: <Type />, on: () => openCopys(piece.id), tone: c?.copy?.trim() ? undefined : 'mc' });
  }
  if (t.id.startsWith('lista:') && t.shootId) tiles.push({ l: 'Preparar el mensaje', s: 'lo que tiene que tener listo', icon: <MessageCircle />, on: () => { onClose(); openShootList(t.shootId!); }, tone: 'mc' });
  if (t.shootId) tiles.push({ l: 'Rodaje', s: 'ver la ficha', icon: <Clapperboard />, on: () => { onClose(); go({ name: 'rodajes' }); } });
  if (!tiles.length) return null;
  return (
    <div className="td-tiles">
      {tiles.map((x) => (
        <button key={x.l} className={`td-tile${x.tone ? ` ${x.tone}` : ''}`} onClick={x.on}>
          <span className="ic">{x.icon}</span>
          <b>{x.l}</b>
          {x.s && <small>{x.s}</small>}
        </button>
      ))}
    </div>
  );
}

/** Editar los datos de la tarea. */
function EditFields({ d }: { d: D }) {
  const { draft, setDraft, t } = d;
  const { today } = useStore();
  const [desc, setDesc] = useState(false);
  if (!draft || !t) return null;
  const set = (p: Partial<Task>) => setDraft({ ...draft, ...p });
  return (
    <div className="pk-form">
      <Box title="Título">
        <input className="pk-title" value={draft.title} onChange={(e) => set({ title: e.target.value })} />
      </Box>
      <Box title="Cuándo">
        <DayPick value={draft.date} onChange={(v) => set({ date: v })} today={today} />
        <div className="pk-chips">
          <button type="button" onClick={() => set({ date: addDays(draft.date, 7) })}>+1 semana</button>
        </div>
        <TimePick value={draft.time ?? ''} onChange={(v) => set({ time: v || undefined })} />
      </Box>
      <Box title="Quién" sub={draft.assignee === 'ambos' ? 'Una sola tarea para los dos: la hace quien la coja.' : undefined}>
        <WhoPick value={draft.assignee} onChange={(a) => set({ assignee: a })} />
      </Box>
      {desc || draft.note ? (
        <Box title="Descripción">
          <textarea className="textarea pk-note" value={draft.note ?? ''} autoFocus={desc && !draft.note} onChange={(e) => set({ note: e.target.value })} />
        </Box>
      ) : (
        <button type="button" className="pk-add" onClick={() => setDesc(true)}>+ Añadir descripción</button>
      )}
      <button type="button" className={`td-prio${draft.priority ? ' on' : ''}`} onClick={() => set({ priority: !draft.priority })}>
        <Star />{draft.priority ? 'Es prioridad' : 'Marcar como prioridad'}
      </button>
      {t.ruleId && <p className="note">La genera una automatización: lo que cambies aquí solo afecta a este día.</p>}
    </div>
  );
}

function Footer({ d, onClose }: { d: D; onClose: () => void }) {
  const [confirm, setConfirm] = useState(false);
  return confirm ? (
    <>
      <div className="left" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <span style={{ fontSize: 13 }}>¿Eliminar?</span>
        <button className="btn sm danger" onClick={d.del}>Sí</button>
        <button className="btn sm ghost" onClick={() => setConfirm(false)}>No</button>
      </div>
    </>
  ) : (
    <>
      <button className="btn ghost danger left" onClick={() => setConfirm(true)}><Trash2 />Eliminar</button>
      {d.dirty ? (
        <>
          <button className="btn" onClick={onClose}>Descartar</button>
          <button className="btn primary" onClick={d.save}>Guardar cambios</button>
        </>
      ) : (
        <button className="btn primary" onClick={onClose}>Listo</button>
      )}
    </>
  );
}

/** Cabecera de color con el icono del formato. */
function Hero({ d, compact }: { d: D; compact?: boolean }) {
  const { t, client, card, color } = d;
  if (!t) return null;
  const Icon = formatIcon(t, card);
  const title = customTitle(t) || card?.title || (isPiece(t) ? '' : t.title);
  const kind = isPiece(t) ? (t.kind === 'story' ? 'Story' : card?.format || 'Post') : kindLabel(t);
  const act = actionOf(t);
  return (
    <div className={`td-hero td-card${compact ? ' compact' : ''}${client ? ` sw-${client.swatch}` : ''}`} style={{ ['--hc' as any]: color }}>
      <DayBox d={publishDate(d.state, t)} today={d.today} />
      <div className="td-hero-t">
        <b className="td-brand">{client?.name ?? kind}</b>
        <span className="td-line"><Icon />{pieceType(d.state, d.piece ?? t) ?? kind}{act ? <em className={`a-${act}`}> · {ACT_LABEL[act]}</em> : null}{t.priority && <span className="td-star"><Star />Prioridad</span>}</span>
        <h3>{title || <em>{isPiece(t) ? `${kind} sin título todavía` : 'Sin título'}</em>}</h3>
        <p>{capitalize(fmtLong(t.date))}{timeLabel(t) ? ` · ${timeLabel(t)}` : ''} · {WHO[t.assignee]}</p>
      </div>
    </div>
  );
}

function notesCount(d: D) {
  if (!d.t) return 0;
  const n = notesOf(d.state, d.t);
  return n.temporal.length + (n.permanent ? 1 : 0);
}

/* ---------------- Ficha con pestañas: Contenido · Notas · Detalles ---------------- */
function Tabs({ d, onClose }: { d: D; onClose: () => void }) {
  const [tab, setTab] = useState<'dentro' | 'notas' | 'datos' | 'pro'>('dentro');
  const n = notesCount(d);
  const pro = !!d.client && !!d.piece;
  return (
    <div className="td td-b">
      <Hero d={d} compact />
      <StatusSteps d={d} />
      <div className="td-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'dentro'} onClick={() => setTab('dentro')}><Sparkles />Contenido</button>
        <button role="tab" aria-selected={tab === 'notas'} onClick={() => setTab('notas')}><MessageCircle />Notas{n ? <span className="td-n">{n}</span> : null}</button>
        {pro && <button role="tab" aria-selected={tab === 'pro'} onClick={() => setTab('pro')}><Type />Copys y textos{d.card?.pro?.request ? <span className="td-n">!</span> : null}</button>}
        <button role="tab" aria-selected={tab === 'datos'} onClick={() => setTab('datos')}><Pencil />Detalles</button>
      </div>
      {tab === 'dentro' && (
        <>
          {d.t && isBatch(d.t) && d.t.scope && (
            <div className="td-block" style={{ padding: '6px 14px' }}><BatchRow t={d.t} showClient={false} defaultOpen /></div>
          )}
          <div className="td-block"><Inside d={d} onClose={onClose} /></div>
          <ActionTiles d={d} onClose={onClose} />
          {d.client?.recipe && d.t?.action === 'crear' && <RecipeBox r={d.client.recipe} />}
        </>
      )}
      {tab === 'notas' && <div className="td-block"><NotesPanel task={d.t!} /></div>}
      {tab === 'datos' && <div className="td-block"><EditFields d={d} /></div>}
      {tab === 'pro' && pro && (
        <div className="td-block">
          {d.card?.pro?.request && <ProRequest d={d} />}
          <PieceStudio pieceId={d.piece!.id} />
        </div>
      )}
    </div>
  );
}

/** Cambio pedido por el otro en los textos (de antes): se ve hasta marcarlo como hecho. */
function ProRequest({ d }: { d: D }) {
  const { api, state } = useStore();
  const pro = d.card?.pro;
  const req = pro?.request;
  if (!req || !d.piece) return null;
  return (
    <div className="note warn pro-req" style={{ marginBottom: 10 }}>
      <span><b>Cambio pedido{req.by !== state.currentUser ? ` por ${req.by === 'jenni' ? 'Jenni' : 'Sergio'}` : ''}:</b> {req.text}</span>
      <button className="btn sm" onClick={() => api.patchPost(d.piece!.id, { pro: { ...pro, request: undefined } })}><Check />Hecho</button>
    </div>
  );
}

/* ---------------- Profesional: texto técnico dentro de cada foto (para Canva) ---------------- */
function ProThumb({ src, n }: { src?: string; n: number }) {
  const url = useMedia(src);
  const vid = !!src && /\.(mp4|mov|webm)(\?|$)|^data:video/i.test(url ?? src);
  return (
    <span className="pro-th">
      {url && !vid && <img src={url} alt="" />}
      {url && vid && <video src={url} muted playsInline preload="metadata" />}
      <i>{n}</i>
    </span>
  );
}

function ProPanel({ d }: { d: D }) {
  const { api, state, today } = useStore();
  const piece = d.piece!;
  const card = d.card;
  const pro = card?.pro ?? {};
  const media = card?.media ?? [];
  const auto = detectTopic(d.t, card, d.planItem, piece);
  const topic = pro.topic ?? auto;
  const format = pro.format ?? defaultFormat(d.t, card);
  const max = MAX_COUNT[format];
  const count = Math.min(max, pro.count ?? (media.length || (format === 'story' ? 1 : 3)));
  const texts = Array.from({ length: count }, (_, i) => pro.texts?.[i] ?? '');
  const has = texts.some((x) => x.trim());
  const [editTopic, setEditTopic] = useState(false);
  const [topicDraft, setTopicDraft] = useState(topic);
  const [change, setChange] = useState('');
  const [busy, setBusy] = useState<'' | 'gen' | 'change' | number>('');
  const [ask, setAsk] = useState('');
  const [asking, setAsking] = useState(false);
  const save = (p: Partial<NonNullable<PostCard['pro']>>) => {
    const next = { ...pro, ...p };
    for (const k of Object.keys(next) as (keyof typeof next)[]) if (next[k] === undefined) delete next[k];
    api.patchPost(piece.id, { pro: Object.keys(next).length ? next : undefined });
  };
  const setText = (i: number, v: string) => {
    // Sobre todos los guardados (si bajáis el número y lo volvéis a subir, no se pierden)
    const arr = Array.from({ length: Math.max(count, pro.texts?.length ?? 0) }, (_, k) => pro.texts?.[k] ?? '');
    arr[i] = v;
    save({ texts: arr.some((x) => x.trim()) ? arr : undefined, by: undefined });
  };
  const copy = async (v: string, what = 'Copiado: pégalo en Canva.') => {
    try { await navigator.clipboard.writeText(v); toast(what); } catch { toast('No se ha podido copiar.'); }
  };
  const thumbs = async () => {
    const out: string[] = [];
    for (const m of media.slice(0, count)) {
      if (/\.(mp4|mov|m4v|webm)(\?|$)/i.test(m)) continue;
      try { const u = await resolveMedia(m); if (u) out.push(await thumbB64(u, 480)); } catch { /* sin foto */ }
    }
    return out;
  };
  const run = async (kind: 'gen' | 'change' | number, changeTxt?: string) => {
    if (!cloudEnabled) return toast('En la vista previa Banano no puede escribir.');
    if (!d.client) return;
    setBusy(kind);
    try {
      const r = await proTexts(state, today, d.client.id, {
        topic, format, count, idea: card?.idea || card?.script || d.planItem?.description,
        current: kind === 'gen' ? undefined : texts,
        change: kind === 'gen' ? undefined : changeTxt || (typeof kind === 'number' ? 'escríbelo de otra manera' : undefined),
        only: typeof kind === 'number' ? kind + 1 : undefined,
        thumbs: await thumbs(),
      });
      const next = typeof kind === 'number' ? texts.map((x, i) => (i === kind ? r.texts[i] ?? x : x)) : r.texts;
      if (typeof kind === 'number' && (pro.texts?.length ?? 0) > count) next.push(...pro.texts!.slice(count));
      save({ texts: next, prev: has ? texts : undefined, by: 'banano', topic: !topic && r.topic ? r.topic : pro.topic });
      if (kind === 'change') setChange('');
      ui('pick');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy('');
    }
  };
  const req = pro.request;
  const sendAsk = () => {
    const text = ask.trim();
    if (!text) return;
    save({ request: { text, by: state.currentUser, at: new Date().toISOString() } });
    api.addNote(piece, `Cambio en los textos de Profesional: ${text}`);
    setAsk('');
    setAsking(false);
    toast('Cambio pedido: le llega como nota.');
  };
  const n = format === 'story' ? 'historia' : 'foto';
  return (
    <div className="pro-panel">
      <p className="muted" style={{ fontSize: 12.5, margin: 0 }}>El texto técnico que va <b>dentro</b> de cada {format === 'story' ? 'historia' : 'foto'} (en Canva). El copy de debajo sigue siendo cercano y va en «Copys».</p>
      {req && (
        <div className="note warn pro-req">
          <span><b>Cambio pedido{req.by !== state.currentUser ? ` por ${req.by === 'jenni' ? 'Jenni' : 'Sergio'}` : ''}:</b> {req.text}</span>
          <button className="btn sm" onClick={() => save({ request: undefined })}><Check />Hecho</button>
        </div>
      )}

      <div className="pro-topic">
        <span className="pro-l">De qué va</span>
        {editTopic ? (
          <div className="pro-topic-ed">
            <input className="input" autoFocus value={topicDraft} onChange={(e) => setTopicDraft(e.target.value)} placeholder="p. ej. dolor de pies en pacientes de más de 70 años"
              onKeyDown={(e) => { if (e.key === 'Enter') { save({ topic: topicDraft.trim() || undefined }); setEditTopic(false); } if (e.key === 'Escape') setEditTopic(false); }} />
            <button className="btn sm primary" onClick={() => { save({ topic: topicDraft.trim() || undefined }); setEditTopic(false); }}><Check />Vale</button>
          </div>
        ) : (
          <button type="button" className={`pro-topic-v${topic ? '' : ' empty'}`} onClick={() => { setTopicDraft(topic); setEditTopic(true); }} title="Tocar para cambiarlo">
            {topic || 'Sin tema: toca para decir de qué va (o Banano elige uno)'}
            <Pencil />
          </button>
        )}
        {pro.topic && auto && pro.topic !== auto && !editTopic && <button type="button" className="linklike pro-auto" onClick={() => save({ topic: undefined })}>Volver a «{auto}»</button>}
      </div>

      <div className="pro-opts">
        <div className="seg" role="group" aria-label="Formato">
          {(['story', 'carrusel'] as const).map((f) => (
            <button key={f} type="button" aria-pressed={format === f} onClick={() => { ui('tap'); save({ format: f, count: Math.min(MAX_COUNT[f], count) }); }}>{f === 'story' ? 'Historias' : 'Carrusel'}</button>
          ))}
        </div>
        <div className="pro-count" role="group" aria-label={`Cuántas ${n}s`}>
          <span>{format === 'story' ? 'Historias' : 'Fotos'}</span>
          {Array.from({ length: max }, (_, i) => i + 1).map((k) => (
            <button key={k} type="button" aria-pressed={count === k} onClick={() => { ui('tap'); save({ count: k }); }}>{k}</button>
          ))}
        </div>
      </div>

      {d.client && (
        <PieceChat id={piece.id} clientId={d.client.id} mode="pro_chat"
          piece={{ kind: format, format, count, topic, idea: card?.idea || card?.script || d.planItem?.description }}
          getPiece={async () => ({ current: texts, thumbs: await thumbs() })}
          onTexts={(t) => {
            const k = Math.max(1, Math.min(max, t.length));
            save({ texts: t.slice(0, k), count: k, prev: has ? texts : undefined, by: 'banano' });
          }} />
      )}

      <div className="pro-gen">
        <button className="btn primary" disabled={!!busy || !cloudEnabled} onClick={() => { if (has && !confirm('¿Escribirlos todos de nuevo? Los de ahora se pueden recuperar con «Deshacer».')) return; void run('gen'); }}>
          {busy === 'gen' ? <Loader2 className="spin" /> : <Sparkles />}{has ? 'Generar de nuevo' : `Generar ${count} texto${count === 1 ? '' : 's'}`}
        </button>
        {has && <button className="btn sm ghost" onClick={() => copy(texts.map((x, i) => `${i + 1}. ${x}`).join('\n\n'), 'Copiados todos, numerados.')}><Copy />Copiar todos</button>}
        {pro.prev && <button className="btn sm ghost" onClick={() => save({ texts: pro.prev, prev: texts })}><Undo2 />Deshacer</button>}
        {has && <button className="btn sm ghost danger" onClick={() => { if (confirm('¿Borrar todos los textos?')) save({ texts: undefined, prev: texts, by: undefined }); }}><Trash2 />Borrar todo</button>}
      </div>
      {!cloudEnabled && <p className="note warn" style={{ margin: 0 }}>En la vista previa Banano no escribe: aquí solo se pueden escribir a mano.</p>}

      {texts.map((v, i) => (
        <div className="pro-row" key={i}>
          <ProThumb src={media[i]} n={i + 1} />
          <div className="pro-txt">
            <textarea className="textarea" value={v} onChange={(e) => setText(i, e.target.value)}
              placeholder={busy === 'gen' ? 'Banano está escribiendo…' : `Texto de la ${n} ${i + 1}${format === 'carrusel' && count > 1 ? (i === 0 ? ' (portada)' : i === count - 1 ? ' (cierre)' : '') : ''}`} />
            <div className="pro-acts">
              <button className="btn sm" disabled={!v.trim()} onClick={() => copy(v)}><Copy />Copiar</button>
              <button className="btn sm ghost" disabled={!!busy || !cloudEnabled} onClick={() => void run(i)} title="Que Banano escriba solo esta de otra manera">{busy === i ? <Loader2 className="spin" /> : <RotateCcw />}Otra versión</button>
              <button className="btn sm ghost" disabled={!v} onClick={() => setText(i, '')} title="Vaciar este texto"><Eraser />Borrar</button>
            </div>
          </div>
        </div>
      ))}

      <div className="pro-change">
        <span className="pro-l">¿Qué quieres que cambie?</span>
        <div className="pro-change-in">
          <input className="input" value={change} onChange={(e) => setChange(e.target.value)} placeholder="p. ej. más cercano · la 2 más corta · añade el dato de la plantilla"
            onKeyDown={(e) => e.key === 'Enter' && change.trim() && has && void run('change', change.trim())} />
          <button className="btn" disabled={!change.trim() || !has || !!busy || !cloudEnabled} onClick={() => void run('change', change.trim())}>
            {busy === 'change' ? <Loader2 className="spin" /> : <WandSparkles />}Cambiar
          </button>
        </div>
        {!has && <small className="muted">Primero generad los textos (o escribidlos).</small>}
      </div>

      <div className="chips-row">
        <button className="btn sm ghost" onClick={() => setAsking((v) => !v)}><MessageCircle />Pedir un cambio a {state.currentUser === 'jenni' ? 'Sergio' : 'Jenni'}</button>
      </div>
      {asking && (
        <div className="pro-ask">
          <textarea className="textarea" autoFocus value={ask} onChange={(e) => setAsk(e.target.value)} placeholder="Qué hay que cambiar (p. ej. «en la foto 2 no es masaje, es drenaje linfático»)" />
          <button className="btn primary sm" disabled={!ask.trim()} onClick={sendAsk}><Send />Pedir</button>
        </div>
      )}
      <p className="muted" style={{ fontSize: 12, margin: 0 }}>
        {d.client?.pro?.docs?.length || d.client?.pro?.notes
          ? `Banano usa los datos técnicos${d.client?.pro?.docs?.length ? ` y los ${d.client.pro.docs.length} documento${d.client.pro.docs.length === 1 ? '' : 's'}` : ''} de ${d.client?.name}.`
          : `Si subís los documentos técnicos de ${d.client?.name} (Memoria de la marca → Profesional), Banano los usará para no equivocarse.`}
      </p>
    </div>
  );
}

export function TaskDetailView({ id, onClose }: { id: string; onClose: () => void }) {
  const d = useDetail(id, onClose);
  if (!d.t || !d.draft) return null;
  return (
    <Modal title="" onClose={onClose} footer={<Footer d={d} onClose={onClose} />}>
      <Tabs d={d} onClose={onClose} />
    </Modal>
  );
}
