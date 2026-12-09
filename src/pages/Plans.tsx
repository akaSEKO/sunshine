import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown, ArrowUp, Maximize2, CalendarCheck, CalendarDays, ChevronDown, ChevronRight, Clapperboard, Download, ExternalLink, FileText, Film, Instagram, Library, Lightbulb, Link2, Loader2, PenLine, Plus, RefreshCw, Replace, Sparkles, Trash2, Type, Undo2, X,
} from 'lucide-react';
import { uid, useStore } from '../store/store';
import type { Client, ContentIdea, ContentPlan, PieceRef, PlanItem, StoryPack, StoryPiece } from '../domain/types';
import { shotOf } from '../domain/script';
import { ideasForPlan } from '../domain/ideas';
import { dayLabel, draftAsPlan, itemColor, monthUpper, packColor, packSummary, planAssignment, planImgRefs, planMain, planPalette, planSlotsAll, planStart, transferDraft, withDays } from '../domain/plans';
import { addMonths, capitalize, fmtShort } from '../domain/dates';
import { quickPlan, shootingScript } from '../lib/assistant';
import { exportScriptPdf, planSig, ScriptEditor, ScriptViewer } from '../components/ScriptDoc';
import type { ShootScript } from '../domain/types';
import { cloudEnabled } from '../lib/supabase';
import { missingTables } from '../store/cloud';
import { PlanCopies, PlanMedia } from '../components/PlanTools';
import { exportPlanPdf, PlanDocEditor, PlanPreview, type DocEdit } from '../components/PlanDoc';
import { ClientChip, Field, Modal, Seg, toast, BackLink } from '../components/ui';
import { go, href, replaceRoute } from '../router';
import { LibraryPicker, fromLibrary, kindIcon, openIdea } from '../components/Library';
import { DictTextarea, MicButton } from '../components/Mic';
import { ScriptBoard } from '../components/ScriptBoard';
import { useMedia } from '../lib/media';
import { ideaTitle } from '../domain/ideas';

const FORMATS: PlanItem['format'][] = ['Reel', 'Carrusel', 'Carrusel mixto', 'Estático'];
const KINDS: StoryPiece['kind'][] = ['Vídeo', 'Foto', 'Texto', 'Encuesta'];
const STORY_OPTS = [{ v: '0', l: 'Sin historias' }, { v: '8', l: '8' }, { v: '12', l: '12' }, { v: '16', l: '16' }];
const blankPack = (): StoryPack => ({ concept: '', pillar: '', description: '', pieces: [{ kind: 'Vídeo', desc: '' }, { kind: 'Foto', desc: '' }], how: '' });
const AUTO_KEY = 'sunshine.plan.auto';
type PlanTab = 'plan' | 'refs' | 'guion' | 'copys' | 'montajes' | 'calendario';
const TABS: { v: PlanTab; l: string; icon: typeof FileText; c: string }[] = [
  { v: 'plan', l: 'Plan', icon: FileText, c: '#ff8a5b' },
  { v: 'refs', l: 'Referencias', icon: Instagram, c: '#e2559b' },
  { v: 'guion', l: 'Guion técnico', icon: Clapperboard, c: '#5b7cff' },
  { v: 'copys', l: 'Copys', icon: Type, c: '#2fae8f' },
  { v: 'montajes', l: 'Montajes', icon: Film, c: '#9a6bff' },
  { v: 'calendario', l: 'Calendario', icon: CalendarCheck, c: '#f0a52a' },
];
const isTab = (t?: string): t is PlanTab => TABS.some((x) => x.v === t);

const monthLabel = (m: string) => `${capitalize(monthUpper(m).toLowerCase())} ${m.slice(0, 4)}`;
const blankItems = (n: number): PlanItem[] => Array.from({ length: n }, (_, i) => ({ format: i % 2 ? 'Carrusel' : 'Reel', concept: '', pillar: '', description: '' }));
const stamp = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`;
};
const cleanList = (p: ContentPlan): ContentPlan => ({ ...p, shootingList: (p.shootingList ?? []).filter((x) => x.trim()) });

/** En qué punto está un plan (para la lista y la cabecera). */
function stage(p: ContentPlan): { label: string; tone: 'ok' | 'warn' | '' } {
  if (p.status === 'aprobado') return { label: '✓ En el calendario', tone: 'ok' };
  if (p.items.some((i) => i.concept)) return { label: 'Plan listo para exportar', tone: 'warn' };
  if (p.draft) return { label: 'PDF generado', tone: '' };
  return { label: 'Vacío', tone: '' };
}

function SetupNotice() {
  if (!missingTables.has('plans')) return null;
  return (
    <p className="note warn">
      Los planes se guardan de momento solo en este dispositivo. Para compartirlos entre los dos, ejecutad <code>0006_planes_de_contenido.sql</code> en Supabase.
    </p>
  );
}

export default function Plans() {
  const { state } = useStore();
  const [creating, setCreating] = useState(false);
  const [brand, setBrand] = useState<string>('todas');
  const clients = state.clients.filter((c) => !c.archived);
  const plans = state.plans.filter((p) => brand === 'todas' || p.clientId === brand).sort((a, b) => b.month.localeCompare(a.month) || a.clientId.localeCompare(b.clientId));
  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">Banano genera el PDF, lo traspasáis al plan y lo exportáis al calendario</p>
          <h1>Planes de contenido</h1>
        </div>
        <button className="btn primary" onClick={() => setCreating(true)}><Plus />Nuevo plan</button>
      </div>
      <SetupNotice />
      <div className="chips-row" style={{ marginBottom: 14 }}>
        <button className="chip-btn" aria-pressed={brand === 'todas'} onClick={() => setBrand('todas')}>Todas</button>
        {clients.map((c) => <button key={c.id} className="chip-btn" aria-pressed={brand === c.id} onClick={() => setBrand(c.id)}>{c.name}</button>)}
      </div>
      {plans.length === 0 && <section className="card"><p style={{ margin: 0 }}>Todavía no hay planes. Pulsa «Nuevo plan» o pídeselo a Banano: «plan de febrero de BIG».</p></section>}
      <div className="plan-grid">
        {plans.map((p) => {
          const c = state.clients.find((x) => x.id === p.clientId);
          if (!c) return null;
          const items = p.items.length ? p.items : p.draft?.items ?? [];
          return (
            <a key={p.id} className="plan-card" href={href({ name: 'plan', id: p.id })} style={{ background: planMain(c) }}>
              <small>{c.name.toUpperCase()}</small>
              <b>PLAN {monthUpper(p.month)}</b>
              <span className="plan-dots">{items.map((it, i) => <i key={i} style={{ background: itemColor(c, it, i + 1, items.length) }} />)}</span>
              <em>{stage(p).label}{items.length ? ` · ${items.length} posts` : ''}</em>
            </a>
          );
        })}
      </div>
      {creating && <NewPlan onClose={() => setCreating(false)} />}
    </>
  );
}

function NewPlan({ onClose, clientId }: { onClose: () => void; clientId?: string }) {
  const { state, api, today } = useStore();
  const clients = state.clients.filter((c) => !c.archived);
  const [cid, setCid] = useState(clientId ?? clients[0]?.id ?? '');
  const [month, setMonth] = useState(addMonths(`${today.slice(0, 7)}-01`, 1).slice(0, 7));
  const [count, setCount] = useState('9');
  const lastStories = (id: string) => [...state.plans].filter((p) => p.clientId === id).sort((a, b) => b.month.localeCompare(a.month))[0]?.storyCount ?? 0;
  const [sCount, setSCount] = useState(String(lastStories(clientId ?? clients[0]?.id ?? '') || '0'));
  const [hints, setHints] = useState('');
  const [start, setStart] = useState('');
  const startDefault = month === today.slice(0, 7) ? today : `${month}-01`;
  const exists = state.plans.find((p) => p.clientId === cid && p.month === month);
  const create = (auto: boolean) => {
    if (exists) return go({ name: 'plan', id: exists.id });
    const plan: ContentPlan = {
      id: `${cid}:${month}:${uid().slice(0, 4)}`, clientId: cid, month, status: 'borrador', items: [], count: Number(count), storyCount: Number(sCount) || undefined, hints: hints.trim() || undefined,
      shootingIntro: '', shootingList: [], createdAt: new Date().toISOString(), createdBy: state.currentUser,
      startFrom: start || startDefault,
    };
    api.upsertPlan(plan);
    if (auto) sessionStorage.setItem(AUTO_KEY, plan.id);
    onClose();
    go({ name: 'plan', id: plan.id });
  };
  return (
    <Modal
      title="Nuevo plan de contenido"
      onClose={onClose}
      footer={
        exists ? (
          <button className="btn primary" onClick={() => create(false)}>Abrir el plan que ya existe</button>
        ) : (
          <>
            <button className="btn" onClick={() => create(false)}>Crear sin generar</button>
            <button className="btn primary" disabled={!cloudEnabled} onClick={() => create(true)}><Sparkles />Generar el PDF con Banano</button>
          </>
        )
      }
    >
      <div className="form">
        <div className="row2">
          <Field label="Marca">
            <select className="select" value={cid} onChange={(e) => { setCid(e.target.value); setSCount(String(lastStories(e.target.value) || '0')); }}>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Mes"><input className="input" type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></Field>
        </div>
        <Field label="Publicaciones del feed"><Seg value={count} onChange={setCount} options={[{ v: '6', l: '6' }, { v: '9', l: '9' }, { v: '12', l: '12' }]} /></Field>
        <Field label="Feed de historias (packs elaborados)">
          <Seg value={sCount} onChange={setSCount} options={STORY_OPTS} />
        </Field>
        <p className="muted" style={{ fontSize: 12.5, margin: 0 }}>12 packs son 3 a la semana. Para historias sencillas de cada día (como las de Sabor a Colombia), «Sin historias».</p>
        <Field label="Pistas para Banano (opcional)">
          <textarea className="textarea" value={hints} onChange={(e) => setHints(e.target.value)} placeholder="Ej.: nos han pedido un reel de Navidad con gorro; queremos dar protagonismo a los desayunos…" />
        </Field>
        <Field label="Se exportará a partir del día">
          <input className="input" type="date" value={start || startDefault} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <p className="muted" style={{ fontSize: 12.5, margin: 0 }}>Por ejemplo, el día después de grabar. Se puede cambiar al final, antes de exportar.</p>
        {exists && <p className="note warn" style={{ margin: 0 }}>Ya hay un plan de {monthLabel(month)} para esta marca.</p>}
        {!cloudEnabled && <p className="muted" style={{ fontSize: 12.5, margin: 0 }}>En la vista previa Banano no puede generar: créalo sin generar y escríbelo a mano.</p>}
      </div>
    </Modal>
  );
}

function ColorDot({ client, item, n, total, onPick }: { client: Client; item: PlanItem; n: number; total: number; onPick: (c?: string) => void }) {
  const pal = planPalette(client);
  const cur = itemColor(client, item, n, total);
  const next = () => {
    const i = pal.indexOf(cur);
    onPick(pal[(i + 1) % pal.length]);
  };
  return <button className="plan-sq" style={{ background: cur }} onClick={next} title="Cambiar color" aria-label={`Color de la pieza ${n}`}>{n}</button>;
}

/** Cuántas ideas de la caja puede usar Banano en este plan. */
function IdeasHint({ plan, client }: { plan: ContentPlan; client: Client }) {
  const { state } = useStore();
  const n = ideasForPlan(state, plan.clientId, plan.month).length;
  const used = state.ideas.filter((i) => i.usedInPlan === plan.id).length;
  return (
    <a className="plan-ideas" href={href({ name: 'caja', id: client.id })}>
      <Lightbulb />
      <span>
        <b>Caja de ideas de {client.name}</b>
        <small>{n ? `Banano usará las ${n} ideas que encajan en ${monthLabel(plan.month).toLowerCase()}` : 'Sin ideas para este mes: añadid referencias y Banano las usará'}{used ? ` · ${used} ya en este plan` : ''}</small>
      </span>
      <ChevronRight />
    </a>
  );
}

function StepHead({ n, title, sub, done }: { n: number; title: string; sub?: string; done?: boolean }) {
  return (
    <div className="plan-step-h">
      <span className={`plan-step-n${done ? ' done' : ''}`}>{n}</span>
      <div>
        <h2>{title}</h2>
        {sub && <p>{sub}</p>}
      </div>
    </div>
  );
}

export function PlanEditor({ id, tab: tabIn }: { id: string; tab?: string }) {
  const { state, api, today } = useStore();
  const plan = state.plans.find((p) => p.id === id);
  const client = plan && state.clients.find((c) => c.id === plan.clientId);
  const [busy, setBusy] = useState<'' | 'gen' | 'change' | 'pdf-doc' | 'pdf-plan'>('');
  const [change, setChange] = useState('');
  const [count, setCount] = useState('');
  const [sCount, setSCount] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [editing, setEditing] = useState<'' | 'doc' | 'plan'>('');
  const history = useRef<ContentPlan[]>([]);
  const [undoN, setUndoN] = useState(0);
  const started = useRef(false);
  const planRef = useRef<HTMLElement>(null);
  const tab: PlanTab = isTab(tabIn) ? tabIn : 'plan';
  const setTab = (t: PlanTab) => replaceRoute({ name: 'plan', id, tab: t === 'plan' ? undefined : t });
  const [picking, setPicking] = useState<number | null>(null);

  /** Genera el documento (nuevo, o el actual con un cambio). */
  const generate = async (withChange?: string) => {
    if (!plan || !client) return;
    setBusy(withChange ? 'change' : 'gen');
    try {
      const d = plan.draft;
      const n = Number(count) || d?.items.length || plan.count || plan.items.length || 9;
      const sn = sCount !== '' ? Number(sCount) : withChange && d ? d.stories?.length ?? 0 : plan.storyCount ?? plan.stories?.length ?? 0;
      const r = await quickPlan(state, today, {
        clientId: plan.clientId, month: plan.month, count: n, stories: sn, hints: plan.hints,
        current: withChange && d ? { items: d.items, stories: d.stories, shootingIntro: d.shootingIntro, shootingList: d.shootingList } : undefined,
        change: withChange,
      });
      const keep = withChange && d;
      api.patchPlan(plan.id, (p) => ({
        ...p, count: n, storyCount: sn || undefined,
        draft: {
          items: keep ? r.items.map((it, i) => ({ ...it, color: it.color ?? d.items[i]?.color })) : r.items,
          stories: keep && r.stories ? r.stories.map((x, i) => ({ ...x, color: x.color ?? d.stories?.[i]?.color })) : r.stories,
          shootingIntro: r.shootingIntro, shootingList: r.shootingList, at: new Date().toISOString(),
        },
      }));
      // Ideas de la caja que ha usado (y las que ya no)
      const used = new Set([...r.items, ...(r.stories ?? [])].map((x) => x.ideaId).filter((x): x is string => !!x));
      const marks: Record<string, Partial<ContentIdea>> = {};
      for (const i of state.ideas) {
        if (used.has(i.id) && i.usedInPlan !== plan.id) marks[i.id] = { usedInPlan: plan.id };
        else if (!used.has(i.id) && i.usedInPlan === plan.id) marks[i.id] = { usedInPlan: undefined };
      }
      if (Object.keys(marks).length) api.patchIdeas(marks);
      setChange('');
      toast(withChange ? 'Banano: ¡hecho! Revisad el PDF otra vez.' : `Banano: ¡PDF generado!${used.size ? ` Ha usado ${used.size} ${used.size === 1 ? 'idea' : 'ideas'} de la caja.` : ''} ¿Qué os parece?`);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy('');
    }
  };

  useEffect(() => {
    if (started.current || !plan) return;
    if (sessionStorage.getItem(AUTO_KEY) === plan.id) {
      started.current = true;
      sessionStorage.removeItem(AUTO_KEY);
      void generate();
    }
  }); // eslint-disable-line react-hooks/exhaustive-deps

  if (!plan || !client) return <section className="card"><p>Este plan no existe. <a href="#planes">Volver a los planes</a></p></section>;

  const up = (p: Partial<ContentPlan>) => api.upsertPlan({ ...plan, ...p });
  /** Guarda el estado anterior para poder deshacer los cambios hechos en el documento. */
  const remember = () => {
    history.current = [...history.current.slice(-59), plan];
    setUndoN(history.current.length);
  };
  const undo = () => {
    const prev = history.current.pop();
    setUndoN(history.current.length);
    if (prev) api.upsertPlan(prev);
  };
  /** Editar el documento de Banano (los textos fijos y el color principal se guardan en el plan). */
  const upDoc: DocEdit['up'] = (fn) => {
    remember();
    api.patchPlan(plan.id, (p) => {
      if (!p.draft) return p;
      const nx = fn(cleanList(draftAsPlan(p)));
      return { ...p, look: nx.look, draft: { ...p.draft, items: nx.items, stories: nx.stories?.length ? nx.stories : undefined, shootingIntro: nx.shootingIntro ?? '', shootingList: nx.shootingList ?? [] } };
    });
  };
  /** Editar el plan de contenido (lo que va al calendario) sobre su documento. */
  const upPlan: DocEdit['up'] = (fn) => {
    remember();
    api.patchPlan(plan.id, (p) => {
      const nx = fn(cleanList(p));
      return { ...p, look: nx.look, items: nx.items, stories: nx.stories?.length ? nx.stories : undefined, shootingIntro: nx.shootingIntro, shootingList: nx.shootingList };
    });
  };
  const setItem = (i: number, p: Partial<PlanItem>) => up({ items: plan.items.map((it, k) => (k === i ? { ...it, ...p } : it)) });
  /** «Cambiar por uno de la biblioteca»: nombre, idea, planos, enlace (y el estilo del copy sale de su texto). */
  const swapFromLibrary = (i: number, idea: ContentIdea) => {
    const f = fromLibrary(idea);
    remember();
    const prevId = plan.items[i]?.ideaId;
    setItem(i, { concept: f.concept, description: f.description || plan.items[i].description, how: f.how ?? plan.items[i].how, ideaId: f.ideaId, refUrl: f.refUrl, ...(f.format ? { format: f.format } : {}) });
    const marks: Record<string, Partial<ContentIdea>> = { [idea.id]: { usedInPlan: plan.id } };
    if (prevId && prevId !== idea.id && !plan.items.some((x, k) => k !== i && x.ideaId === prevId)) marks[prevId] = { usedInPlan: undefined };
    api.patchIdeas(marks);
    setPicking(null);
    toast(`La ${i + 1} es ahora «${f.concept}». El copy seguirá el estilo de la referencia.`, undo);
  };
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= plan.items.length) return;
    const items = [...plan.items];
    [items[i], items[j]] = [items[j], items[i]];
    up({ items });
  };
  const download = async (which: 'doc' | 'plan') => {
    setBusy(which === 'doc' ? 'pdf-doc' : 'pdf-plan');
    try {
      await exportPlanPdf(cleanList(withDays(state, which === 'doc' ? draftAsPlan(plan) : plan)), client);
    } catch (e) {
      toast('No se ha podido generar el PDF: ' + (e as Error).message);
    } finally {
      setBusy('');
    }
  };
  const discard = () => {
    const before = plan;
    api.patchPlan(plan.id, (p) => ({ ...p, draft: undefined }));
    toast('PDF descartado.', () => api.upsertPlan(before));
  };
  const transfer = () => {
    const before = plan;
    const had = plan.items.some((i) => i.concept);
    api.patchPlan(plan.id, (p) => transferDraft(p));
    toast(
      plan.status === 'aprobado' ? 'Traspasado: el calendario ya muestra el plan nuevo.' : had ? 'Traspasado: el plan de abajo se ha sustituido por el del PDF.' : 'Traspasado al plan de contenido.',
      () => api.upsertPlan(before),
    );
    if (tab !== 'plan') setTab('plan');
    setTimeout(() => planRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  };
  const exportCal = () => {
    const r = api.approvePlan(plan.id);
    const st = plan.stories?.length ? ` y ${r.storiesPlaced} historias su pack` : '';
    const pend = r.unplaced + r.storiesUnplaced;
    toast(`Exportado: ${r.placed} posts de ${client.name} ya tienen su pieza${st}${pend ? `; ${pend} sin hueco todavía (se colocarán solas cuando el calendario llegue)` : ''}.`, () => api.unapprovePlan(plan.id));
  };

  const draft = plan.draft;
  const hasPlan = plan.items.some((i) => i.concept);
  const transferred = !!draft?.transferredAt;
  const slots = planSlotsAll(state, plan).filter((t) => !state.posts[t.id]?.fromPlan || state.posts[t.id]!.fromPlan!.planId === plan.id);
  const assign = planAssignment(state, plan);
  const dates = assign.filter(Boolean).map((t) => t!.date).sort();
  const sSlots = planSlotsAll(state, plan, 'story').filter((t) => !state.posts[t.id]?.fromPlan || state.posts[t.id]!.fromPlan!.planId === plan.id);
  const sAssign = planAssignment(state, plan, 'story');
  const sDates = sAssign.filter(Boolean).map((t) => t!.date).sort();
  const unplaced = assign.filter((t) => !t).length + sAssign.filter((t) => !t).length;
  const packs = plan.stories ?? [];
  const setPack = (i: number, p: Partial<StoryPack>) => up({ stories: packs.map((x, k) => (k === i ? { ...x, ...p } : x)) });
  const movePack = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= packs.length) return;
    const st = [...packs];
    [st[i], st[j]] = [st[j], st[i]];
    up({ stories: st });
  };
  const withRef = plan.items.filter((x) => x.ideaId || x.refUrl).length;
  const shotsAll = (plan.script?.days ?? []).flatMap((d) => d.blocks.flatMap((b) => b.shots)).length;
  const shotsDone = Object.keys(plan.script?.done ?? {}).length;
  const tabStatus = (t: PlanTab): string => {
    if (t === 'plan') return hasPlan ? `${plan.items.length} piezas` : draft ? 'PDF generado' : 'Por generar';
    if (t === 'refs') return plan.items.length ? `${withRef}/${plan.items.length} con referencia` : '';
    if (t === 'guion') return plan.script ? (shotsAll ? `${Math.min(shotsDone, shotsAll)}/${shotsAll} planos` : 'Listo') : 'Por hacer';
    if (t === 'calendario') return plan.status === 'aprobado' ? 'Exportado' : 'Sin exportar';
    return '';
  };
  const noTemplate = !planImgRefs(client).logo || !planImgRefs(client).parrilla;
  const st = stage(plan);
  const aiOff = !!busy || !cloudEnabled;

  return (
    <>
      <BackLink to={{ name: 'planes' }}>Planes de contenido</BackLink>
      <header className="pe-hero" style={{ ['--c' as string]: planMain(client) }}>
        <div className="pe-hero-t">
          <small>{client.name.toUpperCase()} · {plan.items.length || draft?.items.length || plan.count || 9} publicaciones{packs.length ? ` · ${packs.length} packs de historias` : ''}</small>
          <h1>Plan de {monthLabel(plan.month).toLowerCase()}</h1>
          <span className="pe-hero-dots">{(plan.items.length ? plan.items : draft?.items ?? []).map((it, i, a) => <i key={i} style={{ background: itemColor(client, it, i + 1, a.length) }} />)}</span>
        </div>
        <div className="pe-hero-r">
          <span className={`pill ${st.tone}`}>{st.label}</span>
          <button className="icon-btn ghost" aria-label="Eliminar el plan" onClick={() => { if (confirm('¿Eliminar este plan? Si está en el calendario, se quita también de allí.')) { api.removePlan(plan.id); go({ name: 'planes' }); } }}><Trash2 /></button>
        </div>
      </header>
      <nav className="pe-nav" aria-label="Apartados del plan">
        {TABS.map((t) => {
          const Icon = t.icon;
          const sub = tabStatus(t.v);
          return (
            <button key={t.v} type="button" className={`pe-tile${tab === t.v ? ' on' : ''}`} style={{ ['--tc' as string]: t.c }} aria-pressed={tab === t.v} onClick={() => setTab(t.v)}>
              <span className="pe-tile-ic"><Icon /></span>
              <b>{t.l}</b>
              {sub && <small>{sub}</small>}
            </button>
          );
        })}
      </nav>
      <SetupNotice />
      {noTemplate && (
        <p className="note warn">
          Falta el logo o las fotos fijas de {client.name}: súbelos en Ajustes → Clientes: plantillas y enlaces → {client.name} → Plan de contenido.
        </p>
      )}

      {tab === 'plan' && (<>
      {/* 1 · Documento */}
      <section className="card plan-step">
        <StepHead n={1} title="Documento" sub="Banano genera el PDF. Con «Editar» cambiáis cualquier texto, color o página tocándolo; para cambios grandes, se lo pedís a Banano." done={transferred} />
        {!draft && busy !== 'gen' && (
          <div className="form">
            <div className="row2">
              <div className="form" style={{ gap: 10 }}>
                <Field label="Publicaciones">
                  <Seg value={count || String(plan.count ?? (plan.items.length || 9))} onChange={setCount} options={[{ v: '6', l: '6' }, { v: '9', l: '9' }, { v: '12', l: '12' }]} />
                </Field>
                <Field label="Feed de historias">
                  <Seg value={sCount || String(plan.storyCount ?? 0)} onChange={setSCount} options={STORY_OPTS} />
                </Field>
              </div>
              <Field label="Pistas para Banano (opcional)">
                <DictTextarea minHeight={44} value={plan.hints ?? ''} onChange={(v) => up({ hints: v || undefined })} placeholder="Navidad, desayunos, una chica que pose…" />
              </Field>
            </div>
            <IdeasHint plan={plan} client={client} />
            <div className="chips-row">
              <button className="btn primary" disabled={aiOff} onClick={() => generate()}><Sparkles />Generar PDF</button>
              {!cloudEnabled && <span className="muted" style={{ fontSize: 12.5 }}>En la vista previa Banano no puede generar.</span>}
            </div>
          </div>
        )}
        {busy === 'gen' && <p className="note" style={{ margin: 0 }}><Loader2 className="spin" /> Banano está preparando el PDF… (unos segundos)</p>}
        {draft && busy !== 'gen' && (
          <>
            <div className="plan-doc-bar">
              <FileText />
              <div className="grow">
                <b>PDF generado</b>
                <small>{stamp(draft.at)}{transferred ? ` · traspasado al plan el ${stamp(draft.transferredAt!)}` : ''}</small>
              </div>
              <button className={`btn sm${editing === 'doc' ? ' primary' : ''}`} disabled={!!busy} onClick={() => setEditing((v) => (v === 'doc' ? '' : 'doc'))}><PenLine />{editing === 'doc' ? 'Editando' : 'Editar'}</button>
              <button className="btn sm" disabled={!!busy} onClick={() => download('doc')}>{busy === 'pdf-doc' ? <Loader2 className="spin" /> : <Download />}Descargar</button>
              <button className="icon-btn ghost" aria-label="Descartar este PDF" title="Descartar" disabled={!!busy} onClick={discard}><X /></button>
            </div>
            {editing === 'doc' ? (
              <PlanDocEditor plan={cleanList(withDays(state, draftAsPlan(plan)))} client={client} up={upDoc} onUndo={undo} canUndo={undoN > 0} onDone={() => setEditing('')} />
            ) : (
              <PlanPreview plan={cleanList(withDays(state, draftAsPlan(plan)))} client={client} />
            )}
            <ol className="plan-doc-list">
              {draft.items.map((it, i) => <li key={i}><b>{it.format}</b> · {it.concept}<small>{it.pillar}</small></li>)}
            </ol>
            {!!draft.stories?.length && (
              <>
                <p className="plan-doc-sub">Feed de historias</p>
                <ol className="plan-doc-list">
                  {draft.stories.map((p, i) => <li key={i}><b>Pack {i + 1}</b> · {p.concept}<small>{packSummary(p.pieces)}</small></li>)}
                </ol>
              </>
            )}
            <IdeasHint plan={plan} client={client} />
            <form className="plan-change" onSubmit={(e) => { e.preventDefault(); if (change.trim()) void generate(change.trim()); }}>
              <input className="input" value={change} onChange={(e) => setChange(e.target.value)} placeholder="Pide un cambio: «cámbiame la 1 por una que diga exactamente…»" disabled={aiOff} />
              {!aiOff && <MicButton value={change} onText={setChange} label="Dictar el cambio" />}
              <button className="btn" disabled={aiOff || !change.trim()}>{busy === 'change' ? <Loader2 className="spin" /> : <Sparkles />}Cambiar</button>
            </form>
            {busy === 'change' && <p className="note" style={{ margin: '8px 0 0' }}>Banano está aplicando el cambio…</p>}
            <div className="plan-step-foot">
              <button className="btn ghost sm" disabled={aiOff} onClick={() => { if (confirm('¿Descartar este PDF y generar otro desde cero?')) void generate(); }}><RefreshCw />Generar otro</button>
              <button className="btn primary" disabled={!!busy} onClick={transfer}><ChevronDown />{transferred ? 'Volver a traspasar' : 'Traspasar al plan de contenido'}</button>
            </div>
          </>
        )}
      </section>

      {/* 2 · Plan de contenido */}
      <section className="card plan-step" ref={planRef}>
        <StepHead n={2} title="Plan de contenido" sub="Lo que se exporta al calendario. Aquí lo podéis retocar a mano: cambiar un reel por un carrusel, un texto, el orden…" done={plan.status === 'aprobado'} />
        {!hasPlan && plan.items.length === 0 ? (
          <div className="plan-empty">
            <p>{draft ? 'Cuando os guste el PDF, pulsad «Traspasar al plan de contenido» y aparecerá aquí.' : 'Genera el PDF arriba y traspásalo, o escribe el plan a mano.'}</p>
            <button className="btn sm" onClick={() => up({ items: blankItems(Number(count) || plan.count || 9) })}><PenLine />Escribirlo a mano</button>
          </div>
        ) : (
          <>
            <div className="plan-layout">
              <div>
                <div className="plan-items">
                  {plan.items.map((it, i) => (
                    <div className="plan-item" key={i}>
                      <div className="plan-item-h">
                        <ColorDot client={client} item={it} n={i + 1} total={plan.items.length} onPick={(color) => setItem(i, { color })} />
                        <select className="select" value={it.format} onChange={(e) => setItem(i, { format: e.target.value as PlanItem['format'] })}>
                          {FORMATS.map((f) => <option key={f}>{f}</option>)}
                        </select>
                        <select className={`select plan-when${assign[i] ? '' : ' none'}`} value={it.slot ?? ''} onChange={(e) => setItem(i, { slot: e.target.value || undefined })} aria-label="Fecha del post">
                          <option value="">{assign[i] && !it.slot ? `Auto · ${fmtShort(assign[i]!.date)}` : 'Auto · sin post'}</option>
                          {slots.map((t) => {
                            const other = assign.findIndex((x, k) => k !== i && x?.id === t.id);
                            return <option key={t.id} value={t.id}>{fmtShort(t.date)}{other >= 0 ? ` (ahora es la ${other + 1})` : ''}</option>;
                          })}
                        </select>
                        <span style={{ flex: 1 }} />
                        <button className="icon-btn ghost sm" aria-label="Subir" onClick={() => move(i, -1)}><ArrowUp /></button>
                        <button className="icon-btn ghost sm" aria-label="Bajar" onClick={() => move(i, 1)}><ArrowDown /></button>
                        <button className="icon-btn ghost sm" aria-label="Quitar pieza" onClick={() => up({ items: plan.items.filter((_, k) => k !== i) })}><Trash2 /></button>
                      </div>
                      <input className="input" value={it.concept} onChange={(e) => setItem(i, { concept: e.target.value })} placeholder="Concepto (título)" />
                      <input className="input" value={it.pillar} onChange={(e) => setItem(i, { pillar: e.target.value })} placeholder="Pilar de contenido" />
                      <textarea className="textarea" style={{ minHeight: 64 }} value={it.description} onChange={(e) => setItem(i, { description: e.target.value })} placeholder="La idea: qué se graba y cómo" />
                      <textarea className="textarea" style={{ minHeight: 80 }} value={it.how ?? ''} onChange={(e) => setItem(i, { how: e.target.value })} placeholder="Cómo lo haremos: un paso o plano por línea" />
                      <RefLine item={it} onPick={() => setPicking(i)} onSet={(p) => setItem(i, p)} />
                    </div>
                  ))}
                </div>
                <button className="btn sm" style={{ marginTop: 10 }} onClick={() => up({ items: [...plan.items, { format: 'Reel', concept: '', pillar: '', description: '' }] })}><Plus />Añadir pieza</button>

                <h3 className="plan-sub-h">Feed de historias</h3>
                {packs.length === 0 ? (
                  <div className="plan-empty">
                    <p>Sin feed de historias. Para marcas con historias elaboradas (p. ej. 3 packs a la semana).</p>
                    <button className="btn sm" onClick={() => up({ stories: Array.from({ length: 12 }, blankPack) })}><Plus />Añadir 12 packs</button>
                  </div>
                ) : (
                  <>
                    <div className="plan-items">
                      {packs.map((pk, i) => (
                        <div className="plan-item" key={i}>
                          <div className="plan-item-h">
                            <button className="plan-sq" style={{ background: packColor(client, pk, i + 1) }} title="Cambiar color" aria-label={`Color del pack ${i + 1}`}
                              onClick={() => { const pal = planPalette(client); const cur = packColor(client, pk, i + 1); setPack(i, { color: pal[(pal.indexOf(cur) + 1) % pal.length] }); }}>{i + 1}</button>
                            <span className="plan-pack-sum">{packSummary(pk.pieces) || 'Pack vacío'}</span>
                            <select className={`select plan-when${sAssign[i] ? '' : ' none'}`} value={pk.slot ?? ''} onChange={(e) => setPack(i, { slot: e.target.value || undefined })} aria-label="Día de la historia">
                              <option value="">{sAssign[i] && !pk.slot ? `Auto · ${dayLabel(sAssign[i]!.date)}` : 'Auto · sin historia'}</option>
                              {sSlots.map((t) => {
                                const other = sAssign.findIndex((x, k) => k !== i && x?.id === t.id);
                                return <option key={t.id} value={t.id}>{dayLabel(t.date)} {fmtShort(t.date).replace(/^\S+\s/, '')}{other >= 0 ? ` (ahora es el ${other + 1})` : ''}</option>;
                              })}
                            </select>
                            <span style={{ flex: 1 }} />
                            <button className="icon-btn ghost sm" aria-label="Subir" onClick={() => movePack(i, -1)}><ArrowUp /></button>
                            <button className="icon-btn ghost sm" aria-label="Bajar" onClick={() => movePack(i, 1)}><ArrowDown /></button>
                            <button className="icon-btn ghost sm" aria-label="Quitar pack" onClick={() => up({ stories: packs.filter((_, k) => k !== i) })}><Trash2 /></button>
                          </div>
                          <input className="input" value={pk.concept} onChange={(e) => setPack(i, { concept: e.target.value })} placeholder="Título del pack" />
                          <input className="input" value={pk.pillar} onChange={(e) => setPack(i, { pillar: e.target.value })} placeholder="Pilar de contenido" />
                          <input className="input" value={pk.description} onChange={(e) => setPack(i, { description: e.target.value })} placeholder="Resumen del pack" />
                          <div className="plan-pieces">
                            {pk.pieces.map((x, j) => (
                              <div className="plan-piece" key={j}>
                                <span className="n">{j + 1}</span>
                                <select className="select" value={x.kind} onChange={(e) => setPack(i, { pieces: pk.pieces.map((y, q) => (q === j ? { ...y, kind: e.target.value as StoryPiece['kind'] } : y)) })}>
                                  {KINDS.map((k) => <option key={k}>{k}</option>)}
                                </select>
                                <input className="input" value={x.desc} onChange={(e) => setPack(i, { pieces: pk.pieces.map((y, q) => (q === j ? { ...y, desc: e.target.value } : y)) })} placeholder="Qué se ve en esta historia" />
                                <button className="icon-btn ghost sm" aria-label="Quitar historia" onClick={() => setPack(i, { pieces: pk.pieces.filter((_, q) => q !== j) })}><X /></button>
                              </div>
                            ))}
                            {pk.pieces.length < 5 && <button className="btn sm ghost" onClick={() => setPack(i, { pieces: [...pk.pieces, { kind: 'Vídeo', desc: '' }] })}><Plus />Añadir historia</button>}
                          </div>
                          <textarea className="textarea" style={{ minHeight: 60 }} value={pk.how ?? ''} onChange={(e) => setPack(i, { how: e.target.value })} placeholder="Cómo lo haremos: una indicación por línea" />
                        </div>
                      ))}
                    </div>
                    <div className="chips-row" style={{ marginTop: 10 }}>
                      <button className="btn sm" onClick={() => up({ stories: [...packs, blankPack()] })}><Plus />Añadir pack</button>
                      <button className="btn sm ghost" onClick={() => { const before = plan; up({ stories: undefined }); toast('Feed de historias quitado del plan.', () => api.upsertPlan(before)); }}><Trash2 />Quitar el feed de historias</button>
                    </div>
                  </>
                )}
              </div>
              <div className="form">
                <Field label="Necesidades de rodaje (texto para el cliente)">
                  <textarea className="textarea" style={{ minHeight: 120 }} value={plan.shootingIntro ?? ''} onChange={(e) => up({ shootingIntro: e.target.value })} />
                </Field>
                <Field label="Lista (una cosa por línea)">
                  <textarea className="textarea" style={{ minHeight: 140 }} value={(plan.shootingList ?? []).join('\n')} onChange={(e) => up({ shootingList: e.target.value.split('\n') })} />
                </Field>
              </div>
            </div>
            <div className="plan-step-foot">
              <button className="btn ghost sm" onClick={() => { setShowPreview((v) => !v); setEditing(''); }}><FileText />{showPreview && editing !== 'plan' ? 'Ocultar cómo queda' : 'Ver cómo queda'}</button>
              <button className={`btn sm${editing === 'plan' ? ' primary' : ''}`} onClick={() => { setEditing((v) => (v === 'plan' ? '' : 'plan')); setShowPreview(false); }}><PenLine />{editing === 'plan' ? 'Editando el documento' : 'Editar en el documento'}</button>
              <button className="btn sm" disabled={!!busy || !hasPlan} onClick={() => download('plan')}>{busy === 'pdf-plan' ? <Loader2 className="spin" /> : <Download />}PDF del plan</button>
            </div>
            {showPreview && editing !== 'plan' && <div style={{ marginTop: 12 }}><PlanPreview plan={cleanList(withDays(state, plan))} client={client} /></div>}
            {editing === 'plan' && (
              <div style={{ marginTop: 12 }}>
                <PlanDocEditor plan={cleanList(withDays(state, plan))} client={client} up={upPlan} onUndo={undo} canUndo={undoN > 0} onDone={() => setEditing('')} />
              </div>
            )}
          </>
        )}
      </section>

      </>)}

      {tab === 'refs' && <PlanRefs plan={plan} client={client} onPick={setPicking} onSet={(i, p) => setItem(i, p)} onGoPlan={() => setTab('plan')} />}

      {/* 3 · Calendario */}
      {tab === 'calendario' && <section className="card plan-step">
        <StepHead n={3} title="Exportar al calendario" sub={`Cada pieza va al siguiente post de ${client.name} desde ese día; en el calendario se verá «Reel · concepto» con todo dentro.`} done={plan.status === 'aprobado'} />
        <div className="plan-dates-row">
          <CalendarDays />
          <span>A partir del día</span>
          <input className="input" type="date" style={{ width: 'auto' }} value={planStart(plan)} onChange={(e) => e.target.value && up({ startFrom: e.target.value })} />
          {plan.status === 'aprobado' ? (
            <button className="btn" onClick={() => { api.unapprovePlan(plan.id); toast('Quitado del calendario: los posts vuelven a como estaban.', () => api.approvePlan(plan.id)); }}><Undo2 />Quitar del calendario</button>
          ) : (
            <button className="btn primary" disabled={!hasPlan} onClick={exportCal}><CalendarCheck />Exportar a partir del {fmtShort(planStart(plan))}</button>
          )}
        </div>
        <p className="muted" style={{ fontSize: 12.5, margin: '8px 0 0' }}>
          {plan.status === 'aprobado'
            ? `En el calendario${dates.length ? ` del ${fmtShort(dates[0])} al ${fmtShort(dates[dates.length - 1])}` : ''}. Lo que cambiéis en el plan (o un nuevo traspaso) se aplica al momento; «Quitar del calendario» lo deshace todo.`
            : !hasPlan
              ? 'Primero traspasad el PDF al plan de contenido (paso 2).'
              : dates.length
                ? `Irá del ${fmtShort(dates[0])} al ${fmtShort(dates[dates.length - 1])}.${sDates.length ? ` Las historias, del ${fmtShort(sDates[0])} al ${fmtShort(sDates[sDates.length - 1])}.` : ''}`
                : 'Todavía no hay posts de la marca desde ese día.'}
          {hasPlan && unplaced > 0 && ` ${unplaced} ${unplaced === 1 ? 'pieza no tiene' : 'piezas no tienen'} hueco todavía (el calendario se genera unas semanas por delante; se colocarán solas cuando existan).`}
          {packs.length > 0 && sSlots.length === 0 && ` ${client.name} no tiene historias en el calendario: añádelas en Clientes → ${client.name} → Automatizaciones → «Regla de stories» (p. ej. lunes, miércoles y viernes) para que cada pack tenga su día.`}
        </p>
      </section>}

      {/* 4 · Guion de rodaje */}
      {tab === 'guion' && <ScriptStep plan={plan} client={client} />}

      {/* 5 · Copys · 6 · Montajes */}
      {tab === 'copys' && <PlanCopies plan={plan} client={client} />}
      {tab === 'montajes' && <PlanMedia plan={plan} client={client} />}
      {picking !== null && plan.items[picking] && (
        <LibraryPicker client={client} kind={plan.items[picking].format === 'Reel' ? 'Reel' : 'Carrusel'} onPick={(idea) => swapFromLibrary(picking, idea)} onClose={() => setPicking(null)} />
      )}
    </>
  );
}

/** Guion del día de grabación: Banano ordena el rodaje del plan y sale un PDF vertical para el móvil. */
function ScriptStep({ plan, client }: { plan: ContentPlan; client: Client }) {
  const { state, api, today } = useStore();
  const [days, setDays] = useState('1');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState<'' | 'gen' | 'pdf'>('');
  const [show, setShow] = useState(false);
  const [redo, setRedo] = useState(false);
  const [editing, setEditing] = useState(false);
  const hist = useRef<ShootScript[]>([]);
  const [undoN, setUndoN] = useState(0);
  /** Cambios hechos a mano en el guion (con deshacer). */
  const su = (fn: (s: ShootScript) => ShootScript) => {
    if (!plan.script) return;
    hist.current = [...hist.current.slice(-59), plan.script];
    setUndoN(hist.current.length);
    api.patchPlan(plan.id, (p) => (p.script ? { ...p, script: { ...fn(p.script), edited: new Date().toISOString() } } : p));
  };
  const undo = () => {
    const prev = hist.current.pop();
    setUndoN(hist.current.length);
    if (prev) api.patchPlan(plan.id, (p) => ({ ...p, script: prev }));
  };
  const hasPlan = plan.items.some((i) => i.concept);
  const source = hasPlan ? cleanList(plan) : plan.draft ? cleanList(draftAsPlan(plan)) : undefined;
  const script = plan.script;
  /** Cambia una publicación en el plan y en el documento (el PDF), para que todo diga lo mismo. */
  const patchItem = (n: number, fn: (it: PlanItem) => PlanItem) =>
    api.patchPlan(plan.id, (p) => ({
      ...p,
      items: p.items.map((it, k) => (k === n ? fn(it) : it)),
      draft: p.draft ? { ...p.draft, items: p.draft.items.map((it, k) => (k === n ? fn(it) : it)) } : p.draft,
    }));
  const toggleShot = (key: string) =>
    api.patchPlan(plan.id, (p) => {
      if (!p.script) return p;
      const done = { ...(p.script.done ?? {}) };
      if (done[key]) delete done[key];
      else done[key] = { by: state.currentUser, at: new Date().toISOString() };
      return { ...p, script: { ...p.script, done } };
    });
  const shotText = (d: number, b: number, i: number, text: string) => {
    const sc = plan.script;
    if (!sc) return;
    const old = shotOf(sc.days[d]?.blocks[b]?.shots[i] ?? '');
    su((x) => ({ ...x, days: x.days.map((dd, di) => (di !== d ? dd : { ...dd, blocks: dd.blocks.map((bb, bi) => (bi !== b ? bb : { ...bb, shots: bb.shots.map((sh, si) => (si !== i ? sh : { ...shotOf(sh), text })) })) })) }));
    // El mismo plano en «Cómo lo haremos» de su publicación (plano fijo → picado…)
    for (const r of old.refs ?? []) {
      if (r[0] !== 'P') continue;
      const n = Number(r.slice(1).split('.')[0]) - 1;
      patchItem(n, (it) => (it.how ? { ...it, how: swapLine(it.how, old.text, text) } : it));
    }
    toast('Plano cambiado en el guion y en el plan.');
  };
  const blockTitle = (d: number, b: number, title: string) =>
    su((x) => ({ ...x, days: x.days.map((dd, di) => (di !== d ? dd : { ...dd, blocks: dd.blocks.map((bb, bi) => (bi !== b ? bb : { ...bb, title })) })) }));
  const pieceName = (r: PieceRef, name: string) => {
    const n = Number(r.slice(1).split('.')[0]) - 1;
    const concept = name.replace(/^(Reel|Carrusel mixto|Carrusel|Estático)\s+\d+\s*·\s*/i, '').trim();
    if (!concept) return;
    patchItem(n, (it) => ({ ...it, concept }));
    toast(`Ahora es «${concept}» en el guion, el plan${plan.status === 'aprobado' ? ' y el calendario' : ''}.`);
  };
  const stale = !!script && !!source && !!script.sig && script.sig !== planSig(source);
  const make = async () => {
    if (!source) return;
    setBusy('gen');
    try {
      const sc = await shootingScript(state, today, source, { days: Number(days), notes: notes.trim() || undefined });
      api.patchPlan(plan.id, (p) => ({ ...p, script: { ...sc, sig: planSig(source) } }));
      setShow(true);
      setRedo(false);
      toast(sc.added ? `Guion listo. Banano se había dejado ${sc.added} ${sc.added === 1 ? 'pieza' : 'piezas'}: Sunshine las ha añadido (bloque «Faltaba por colocar»).` : 'Guion de rodaje listo: están todas las piezas del plan. Descargadlo para tenerlo en el móvil.');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy('');
    }
  };
  const download = async () => {
    if (!script || !source) return;
    setBusy('pdf');
    try {
      await exportScriptPdf(script, source, client);
    } catch (e) {
      toast('No se ha podido generar el PDF: ' + (e as Error).message);
    } finally {
      setBusy('');
    }
  };
  const form = (
    <div className="form" style={{ marginTop: 4 }}>
      <div className="row2">
        <Field label="Días de grabación"><Seg value={days} onChange={setDays} options={[{ v: '1', l: '1 día' }, { v: '2', l: '2 días' }, { v: '3', l: '3 días' }]} /></Field>
        <Field label="Notas para el guion (opcional)">
          <textarea className="textarea" style={{ minHeight: 44 }} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="La modelo viene a las 11; el local abre a las 13…" />
        </Field>
      </div>
      <div className="chips-row">
        <button className="btn primary" disabled={!source || !!busy || !cloudEnabled} onClick={make}>{busy === 'gen' ? <Loader2 className="spin" /> : <Clapperboard />}{script ? 'Volver a hacer el guion' : 'Preparar el guion de rodaje'}</button>
        {redo && <button className="btn ghost" onClick={() => setRedo(false)}>Cancelar</button>}
        {!cloudEnabled && <span className="muted" style={{ fontSize: 12.5 }}>En la vista previa Banano no puede prepararlo.</span>}
      </div>
      {busy === 'gen' && <p className="note" style={{ margin: 0 }}><Loader2 className="spin" /> Banano está ordenando el rodaje… (unos segundos)</p>}
    </div>
  );
  return (
    <section className="card plan-step">
      <StepHead n={4} title="Guion técnico" sub="Para el día de grabación: qué se graba primero y cómo, con ideas de planos. Id tachando los planos (lo veis los dos); doble clic en un texto para cambiarlo. «Ver» lo abre a pantalla completa y también se descarga en PDF." done={!!script} />
      {!source ? (
        <p className="muted" style={{ margin: 0 }}>Primero generad el PDF del plan (paso 1).</p>
      ) : !script || redo ? (
        form
      ) : (
        <>
          <div className="plan-doc-bar">
            <Clapperboard />
            <div className="grow">
              <b>Guion de rodaje</b>
              <small>{stamp(script.at)} · {script.days.length === 1 ? '1 día' : `${script.days.length} días`} · {script.days.reduce((s, d) => s + d.blocks.length, 0)} bloques{script.added ? ` · ${script.added} añadidas por Sunshine` : ' · todas las piezas colocadas'}</small>
            </div>
            <button className="btn sm" onClick={() => { setShow(true); setEditing(false); }}><Maximize2 />Ver</button>
            <button className={`btn sm${editing ? ' primary' : ''}`} onClick={() => { setEditing((v) => !v); setShow(false); }}><PenLine />{editing ? 'Editando' : 'Editar'}</button>
            <button className="btn sm primary" disabled={!!busy} onClick={download}>{busy === 'pdf' ? <Loader2 className="spin" /> : <Download />}Descargar guion</button>
          </div>
          {stale && <p className="note warn" style={{ margin: '0 0 10px' }}>El plan ha cambiado desde que se hizo el guion. Si los cambios afectan al rodaje, volved a hacerlo.</p>}
          {show && <ScriptViewer script={script} plan={source} client={client} onClose={() => setShow(false)} onDownload={download} />}
          {editing ? (
            <ScriptEditor script={script} plan={source} client={client} su={su} onUndo={undo} canUndo={undoN > 0} onDone={() => setEditing(false)} />
          ) : (
            <ScriptBoard script={script} plan={source} client={client} onToggle={toggleShot} onShotText={shotText} onBlockTitle={blockTitle} onPieceName={pieceName} />
          )}
          <div className="plan-step-foot">
            <button className="btn ghost sm" onClick={() => { if (!script.edited || confirm('Habéis retocado este guion a mano. Si Banano lo vuelve a hacer, esos cambios se pierden. ¿Seguir?')) setRedo(true); }}><RefreshCw />Volver a hacer el guion</button>
          </div>
        </>
      )}
    </section>
  );
}

export { NewPlan };

/** Debajo de cada publicación: su referencia de Instagram (de la biblioteca o un enlace) y «Cambiar por uno de la biblioteca». */
function RefLine({ item, onPick, onSet }: { item: PlanItem; onPick: () => void; onSet: (p: Partial<PlanItem>) => void }) {
  const { state } = useStore();
  const idea = item.ideaId ? state.ideas.find((x) => x.id === item.ideaId) : undefined;
  const [edit, setEdit] = useState(false);
  return (
    <div className="pe-refline">
      {idea ? (
        <button type="button" className="pe-refchip" onClick={() => openIdea(idea.id)}>{kindIcon(idea.kind)}{ideaTitle(idea)}</button>
      ) : item.refUrl && !edit ? (
        <a className="pe-refchip" href={item.refUrl} target="_blank" rel="noreferrer"><Instagram />Referencia</a>
      ) : null}
      {idea?.link && <a className="icon-btn ghost sm" href={idea.link} target="_blank" rel="noreferrer" aria-label="Ver en Instagram"><ExternalLink /></a>}
      {edit ? (
        <input className="input" autoFocus defaultValue={item.refUrl ?? ''} placeholder="Pega el enlace de Instagram" onBlur={(e) => { onSet({ refUrl: e.target.value.trim() || undefined }); setEdit(false); }} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
      ) : (
        !idea && <button type="button" className="btn sm ghost" onClick={() => setEdit(true)}><Link2 />{item.refUrl ? 'Cambiar enlace' : 'Enlace de referencia'}</button>
      )}
      <span style={{ flex: 1 }} />
      <button type="button" className="btn sm" onClick={onPick}><Replace />Cambiar por uno de la biblioteca</button>
    </div>
  );
}

/** Apartado «Referencias»: cada publicación con su post de Instagram de referencia. */
function PlanRefs({ plan, client, onPick, onSet, onGoPlan }: { plan: ContentPlan; client: Client; onPick: (i: number) => void; onSet: (i: number, p: Partial<PlanItem>) => void; onGoPlan: () => void }) {
  if (!plan.items.length)
    return (
      <section className="card plan-empty">
        <p>Primero traspasad el PDF al plan (apartado «Plan»); luego aquí cada publicación tendrá su referencia.</p>
        <button className="btn sm" onClick={onGoPlan}><FileText />Ir al plan</button>
      </section>
    );
  return (
    <section className="card plan-step">
      <div className="plan-step-h">
        <span className="plan-step-n"><Instagram style={{ width: 16, height: 16 }} /></span>
        <div>
          <h2>Referencias de Instagram</h2>
          <p>Cada publicación con el post que la inspira. «Cambiar por uno de la biblioteca» rellena el nombre, la idea, los planos y el estilo del copy.</p>
        </div>
      </div>
      <div className="pe-refs">
        {plan.items.map((it, i) => <RefCard key={i} n={i + 1} item={it} plan={plan} client={client} onPick={() => onPick(i)} onSet={(p) => onSet(i, p)} />)}
      </div>
      <IdeasHint plan={plan} client={client} />
    </section>
  );
}

function RefCard({ n, item, plan, client, onPick, onSet }: { n: number; item: PlanItem; plan: ContentPlan; client: Client; onPick: () => void; onSet: (p: Partial<PlanItem>) => void }) {
  const { state } = useStore();
  const idea = item.ideaId ? state.ideas.find((x) => x.id === item.ideaId) : undefined;
  const img = useMedia(idea?.thumb ?? idea?.shot);
  const link = idea?.link ?? item.refUrl;
  return (
    <article className="pe-ref">
      <button type="button" className="pe-ref-img" style={{ background: itemColor(client, item, n, plan.items.length) }} onClick={() => (idea ? openIdea(idea.id) : onPick())} aria-label={idea ? 'Ver la referencia' : 'Elegir de la biblioteca'}>
        {img ? <img src={img} alt="" /> : <span className="pe-ref-n">{n}</span>}
        <span className="pe-ref-k">{item.format}</span>
      </button>
      <div className="pe-ref-b">
        <small>Publicación {n}</small>
        <b>{item.concept || 'Sin título'}</b>
        {idea ? <span className="pe-ref-from"><Library />{ideaTitle(idea)}</span> : item.refUrl ? <span className="pe-ref-from"><Link2 />Enlace guardado</span> : <span className="pe-ref-from none">Sin referencia</span>}
        <div className="pe-ref-acts">
          <button type="button" className="btn sm" onClick={onPick}><Replace />De la biblioteca</button>
          {link && <a className="btn sm ghost" href={link} target="_blank" rel="noreferrer"><Instagram />Ver en Instagram</a>}
          {!idea && (
            <input
              className="input pe-ref-url"
              defaultValue={item.refUrl ?? ''}
              placeholder="o pega un enlace"
              onBlur={(e) => { const v = e.target.value.trim(); if (v !== (item.refUrl ?? '')) onSet({ refUrl: v || undefined }); }}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            />
          )}
          {(idea || item.refUrl) && <button type="button" className="icon-btn ghost sm" aria-label="Quitar la referencia" onClick={() => onSet({ ideaId: undefined, refUrl: undefined })}><X /></button>}
        </div>
      </div>
    </article>
  );
}

/** Cambia una línea de «Cómo lo haremos» (sin tocar su número o viñeta). */
function swapLine(how: string, old: string, text: string): string {
  const norm = (x: string) => x.replace(/^\s*(\d+[.)]|[-•])\s*/, '').trim().toLowerCase();
  const o = old.trim().toLowerCase();
  let hit = false;
  const lines = how.split('\n').map((l) => {
    if (hit || norm(l) !== o) return l;
    hit = true;
    return (/^\s*(\d+[.)]|[-•])\s*/.exec(l)?.[0] ?? '') + text;
  });
  return hit ? lines.join('\n') : how;
}
