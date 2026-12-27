import { RealFeed } from '../components/RealFeed';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { IdeaEditor } from './IdeaBox';
import {
  ArrowDown, ArrowUp, Check, Pencil, GalleryHorizontal, History, Image as ImageIcon, ImagePlus, Maximize2, Play, CalendarCheck, CalendarDays, ChevronDown, ChevronRight, Clapperboard, Download, ExternalLink, FileText, Film, Instagram, Library, Lightbulb, Link2, Loader2, Megaphone, PenLine, Plus, RefreshCw, Replace, Sparkles, Trash2, Type, Undo2, X,
} from 'lucide-react';
import { uid, useStore } from '../store/store';
import type { Client, ContentIdea, ContentPlan, PieceRef, PlanItem, ShootShot, StoryPack, StoryPiece, Task } from '../domain/types';
import { howLines } from '../domain/scriptSync';
import { shotOf } from '../domain/script';
import { ideasForPlan } from '../domain/ideas';
import { dayLabel, draftAsPlan, itemColor, monthUpper, packColor, packSummary, planAssignment, planImgRefs, planMain, planPalette, planSlotsAll, planStart, transferDraft, withDays } from '../domain/plans';
import { addDays, addMonths, capitalize, fmtShort } from '../domain/dates';
import { quickPlan, shootingScript } from '../lib/assistant';
import { exportScriptPdf, planSig, ScriptEditor, ScriptViewer } from '../components/ScriptDoc';
import type { ShootScript } from '../domain/types';
import { cloudEnabled } from '../lib/supabase';
import { missingTables } from '../store/cloud';
import { PlanCopies, PlanMedia } from '../components/PlanTools';
import { AdsFields, PlanSetup, planWeeks, SetupStep, setupOf, setupPatch, setupSummary, type SetupVal } from '../components/PlanSetup';
import { importedToPlan, parsePlanImport } from '../domain/planImport';
import { planBrief } from '../domain/planBrief';
import { ui } from '../lib/uisound';
import { exportPlanPdf, PlanDocEditor, PlanPreview, type DocEdit } from '../components/PlanDoc';
import { ClientChip, Field, Modal, Seg, toast, BackLink, TileRow } from '../components/ui';
import { go, href, replaceRoute } from '../router';
import { BrandChips } from '../components/BrandChips';
import { useBrandPick } from '../lib/brandPick';
import { LibraryPicker, fromLibrary, kindIcon, openIdea } from '../components/Library';
import { DictTextarea, MicButton } from '../components/Mic';
import { ScriptBoard } from '../components/ScriptBoard';
import { uploadMedia, useMedia } from '../lib/media';
import { ideaTitle } from '../domain/ideas';

const FORMATS: PlanItem['format'][] = ['Reel', 'Carrusel', 'Carrusel mixto', 'Estático'];
const KINDS: StoryPiece['kind'][] = ['Vídeo', 'Foto', 'Encuesta'];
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
/** Nombre del plan: el suyo o «Plan de diciembre 2026». */
const planTitle = (p: ContentPlan) => p.name || `Plan de ${monthLabel(p.month).toLowerCase()}`;
/** Nombre corto para el cuadrito del mes. */
const planShort = (p: ContentPlan) => p.name || (p.kind === 'ads' ? 'Meta Ads' : p.label === 'Campaña' ? 'Campaña' : 'Plan');
const MAX_PER_MONTH = 4;
const blankItems = (n: number): PlanItem[] => Array.from({ length: n }, (_, i) => ({ format: i % 2 ? 'Carrusel' : 'Reel', concept: '', pillar: '', description: '' }));
const stamp = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`;
};
const cleanList = (p: ContentPlan): ContentPlan => ({ ...p, shootingList: (p.shootingList ?? []).filter((x) => x.trim()) });

/** En qué punto está un plan (para la lista y la cabecera). */
function stage(p: ContentPlan): { label: string; tone: 'ok' | 'warn' | '' } {
  if (p.status === 'aprobado') return { label: '✓ En el calendario', tone: 'ok' };
  if (p.items.some((i) => i.concept) || p.stories?.some((x) => x.concept)) return { label: 'Plan listo para exportar', tone: 'warn' };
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

const MES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

/**
 * Arrastrar un plan a otro mes: mantener pulsado (también en el iPhone) y soltar encima del mes.
 * Un toque normal abre el plan.
 */
function usePlanDrag(onDrop: (id: string, month: string) => void) {
  const [id, setId] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const st = useRef<{ id: string; x: number; y: number; timer?: ReturnType<typeof setTimeout>; on: boolean; moved: boolean; pid: number } | null>(null);
  const wasDrag = useRef(false);
  // Mientras se arrastra, que la página no se desplace (si no, el iPhone cancela el arrastre)
  useEffect(() => {
    const block = (e: TouchEvent) => st.current?.on && e.preventDefault();
    document.addEventListener('touchmove', block, { passive: false });
    return () => document.removeEventListener('touchmove', block);
  }, []);
  const monthAt = (x: number, y: number) => (document.elementFromPoint(x, y)?.closest('[data-month]') as HTMLElement | null)?.dataset.month ?? null;
  const stop = () => {
    if (st.current?.timer) clearTimeout(st.current.timer);
    st.current = null;
    setId(null);
    setOver(null);
    document.documentElement.classList.remove('pl-dragging');
  };
  return {
    id,
    over,
    moved: () => {
      const w = wasDrag.current;
      wasDrag.current = false;
      return w;
    },
    start: (e: React.PointerEvent, pid: string) => {
      if (e.button !== 0) return;
      const s0 = { id: pid, x: e.clientX, y: e.clientY, on: false, moved: false, pid: e.pointerId } as NonNullable<typeof st.current>;
      s0.timer = setTimeout(() => {
        s0.on = true;
        setId(pid);
        ui('tap');
        navigator.vibrate?.(12);
        document.documentElement.classList.add('pl-dragging');
        try { (e.target as HTMLElement).releasePointerCapture?.(s0.pid); } catch { /* */ }
      }, 380);
      st.current = s0;
    },
    move: (e: React.PointerEvent) => {
      const s0 = st.current;
      if (!s0) return;
      if (!s0.on) {
        if (Math.hypot(e.clientX - s0.x, e.clientY - s0.y) > 10) stop(); // se está desplazando la página
        return;
      }
      e.preventDefault();
      s0.moved = true;
      setOver(monthAt(e.clientX, e.clientY));
    },
    end: (e: React.PointerEvent) => {
      const s0 = st.current;
      if (s0?.on) {
        wasDrag.current = true;
        setTimeout(() => (wasDrag.current = false), 250); // solo para el clic que sigue al soltar
        const m = monthAt(e.clientX, e.clientY);
        stop();
        if (m) onDrop(s0.id, m);
        return;
      }
      stop();
    },
    cancel: stop,
  };
}

/** Planes (1.26): marca → año → meses. Cada mes: ✓ aprobado, borrador o «+» para pedirlo. */
export default function Plans() {
  const { state, api, today } = useStore();
  const [creating, setCreating] = useState<{ clientId?: string; month?: string } | null>(null);
  const [brand, setBrand] = useBrandPick();
  const clients = state.clients.filter((c) => !c.archived);
  const shown = brand === 'all' ? clients : clients.filter((c) => c.id === brand);
  const thisYear = Number(today.slice(0, 4));
  const years = [...new Set([...state.plans.map((p) => Number(p.month.slice(0, 4))), thisYear, thisYear + (Number(today.slice(5, 7)) >= 10 ? 1 : 0)])].sort();
  const [year, setYear] = useState(thisYear);
  const nowM = today.slice(0, 7);
  const plansOf = (cid: string, m: string) => state.plans.filter((p) => p.clientId === cid && p.month === m);
  const openMonth = (cid: string, m: string) => {
    const ps = plansOf(cid, m);
    if (ps.length === 1) go({ name: 'plan', id: ps[0].id });
    else if (ps.length > 1) { setBrand(cid); setYear(Number(m.slice(0, 4))); }
    else setCreating({ clientId: cid, month: m });
  };
  const months = MES.map((_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
  const drag = usePlanDrag((id, m) => {
    const p = state.plans.find((x) => x.id === id);
    if (!p || p.month === m) return;
    const before = p;
    api.movePlan(id, m);
    ui('pick');
    toast(`${planTitle({ ...p, month: m })} → ${monthLabel(m)}. El calendario no cambia.`, () => api.upsertPlan(before));
  });
  return (
    <>
      <div className="page-head">
        <div><h1>Planes de contenido</h1></div>
        <button className="btn primary" onClick={() => setCreating({ clientId: brand === 'all' ? undefined : brand })}><Plus />Nuevo plan</button>
      </div>
      <SetupNotice />
      <BrandChips />
      <div className="pl-years" role="group" aria-label="Año">
        {years.map((y) => <button key={y} type="button" className="chip-btn" aria-pressed={year === y} onClick={() => setYear(y)}>{y}</button>)}
      </div>
      {brand === 'all' ? (
        <div className="pl-rows">
          {shown.map((c) => (
            <div key={c.id} className={`pl-row sw-${c.swatch}`}>
              <b>{c.name}</b>
              <div className="pl-ms">
                {months.map((m, i) => {
                  const ps = plansOf(c.id, m);
                  const st = ps.some((p) => p.status === 'aprobado') ? 'ok' : ps.length ? 'draft' : m < nowM ? 'past' : 'new';
                  return (
                    <button key={m} type="button" className={`pl-m ${st}${m === nowM ? ' now' : ''}`} onClick={() => openMonth(c.id, m)} title={`${MES[i]} ${year}: ${ps.length ? ps.map((p) => `${planShort(p)} (${stage(p).label})`).join(', ') : 'sin plan'}`}>
                      {MES[i][0]}{ps.length > 1 && <sup>{ps.length}</sup>}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <p className="pl-key muted"><i className="pl-m ok" />aprobado <i className="pl-m draft" />en marcha <i className="pl-m new" />sin plan · tocad una marca arriba para verla en grande</p>
        </div>
      ) : (
        shown.map((c) => (
          <div key={c.id} className="pl-grid" onPointerMove={drag.move} onPointerUp={drag.end} onPointerCancel={drag.cancel}>
            {months.map((m, i) => {
              const ps = plansOf(c.id, m);
              const st = ps.some((x) => x.status === 'aprobado') ? 'ok' : ps.length ? 'draft' : m < nowM ? 'past' : 'new';
              const target = drag.over === m && drag.id && state.plans.find((x) => x.id === drag.id)?.month !== m;
              return (
                <div key={m} data-month={m} className={`pl-card ${st}${m === nowM ? ' now' : ''}${target ? ' drop' : ''} sw-${c.swatch}`} onClick={() => !ps.length && setCreating({ clientId: c.id, month: m })}>
                  <b>{MES[i]}</b>
                  {ps.slice(0, MAX_PER_MONTH).map((p) => {
                    const items = p.items.length ? p.items : p.draft?.items ?? [];
                    const pst = p.status === 'aprobado' ? 'ok' : 'draft';
                    return (
                      <button key={p.id} type="button" className={`pl-pl ${pst}${drag.id === p.id ? ' lifting' : ''}`} title={`${planTitle(p)} · ${stage(p).label}. Mantened pulsado para moverlo a otro mes.`}
                        onPointerDown={(e) => drag.start(e, p.id)} onClick={(e) => { e.stopPropagation(); if (!drag.moved()) go({ name: 'plan', id: p.id }); }} onContextMenu={(e) => e.preventDefault()}>
                        <span className="pl-pl-t"><i className={`pl-dot ${pst}`} />{planShort(p)}</span>
                        {ps.length === 1 && <span className="plan-dots">{items.slice(0, 14).map((it, k) => <i key={k} style={{ background: itemColor(c, it, k + 1, items.length) }} />)}</span>}
                        {ps.length === 1 && <small>{stage(p).label}{items.length ? ` · ${items.length} ${p.kind === 'ads' ? 'anuncios' : 'posts'}` : ''}</small>}
                      </button>
                    );
                  })}
                  {ps.length === 0 ? (
                    <span className="pl-add">{m < nowM ? 'Sin plan' : <><Plus />Pedirlo</>}</span>
                  ) : ps.length < MAX_PER_MONTH ? (
                    <button type="button" className="pl-more" aria-label={`Otro plan en ${MES[i]}`} onClick={(e) => { e.stopPropagation(); setCreating({ clientId: c.id, month: m }); }}><Plus />Otro</button>
                  ) : null}
                </div>
              );
            })}
          </div>
        ))
      )}
      {shown.length === 1 && <p className="pl-key muted">Mantened pulsado un plan y arrastradlo a otro mes para moverlo. Lo que ya está en el calendario no cambia.</p>}
      {creating && <NewPlan onClose={() => setCreating(null)} clientId={creating.clientId} month={creating.month} />}
    </>
  );
}

/** Nombre, mes y año del plan. Moverlo de mes no cambia lo que ya está en el calendario. */
function RenamePlan({ plan, onClose }: { plan: ContentPlan; onClose: () => void }) {
  const { state, api, today } = useStore();
  const [name, setName] = useState(plan.name ?? '');
  const [y, setY] = useState(plan.month.slice(0, 4));
  const [m, setM] = useState(plan.month.slice(5, 7));
  const now = Number(today.slice(0, 4));
  const years = [...new Set([now - 1, now, now + 1, now + 2, Number(plan.month.slice(0, 4))])].sort();
  const month = `${y}-${m}`;
  const others = state.plans.filter((p) => p.clientId === plan.clientId && p.month === month && p.id !== plan.id).length;
  const save = () => {
    if (month !== plan.month && others >= MAX_PER_MONTH) return toast(`${monthLabel(month)} ya tiene ${MAX_PER_MONTH} planes de esta marca.`);
    const before = plan;
    api.movePlan(plan.id, month, name);
    ui('pick');
    onClose();
    toast(month !== plan.month ? `Movido a ${monthLabel(month).toLowerCase()}. El calendario no cambia.` : 'Guardado.', () => api.upsertPlan(before));
  };
  return (
    <Modal title="Nombre y mes del plan" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" onClick={save}><Check />Guardar</button></>}>
      <Field label="Nombre">
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={`Plan de ${monthLabel(month).toLowerCase()}`} />
      </Field>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <Field label="Mes">
          <select className="input" value={m} onChange={(e) => setM(e.target.value)}>
            {MES.map((x, i) => <option key={x} value={String(i + 1).padStart(2, '0')}>{capitalize(monthUpper(`2000-${String(i + 1).padStart(2, '0')}`).toLowerCase())}</option>)}
          </select>
        </Field>
        <Field label="Año">
          <select className="input" value={y} onChange={(e) => setY(e.target.value)}>
            {years.map((x) => <option key={x} value={String(x)}>{x}</option>)}
          </select>
        </Field>
      </div>
      <p className="note" style={{ marginBottom: 0 }}>
        {plan.status === 'aprobado'
          ? 'Ya está en el calendario: cambiar el mes solo cambia dónde sale el plan y su nombre. Las publicaciones e historias se quedan en los días donde están.'
          : 'Aún no está en el calendario: al moverlo, su «Empezar desde» pasa al mes nuevo.'}
        {others > 0 && ` En ${monthLabel(month).toLowerCase()} ya hay ${others === 1 ? 'otro plan' : `${others} planes`}: se quedarán los dos.`}
      </p>
    </Modal>
  );
}

function NewPlan({ onClose, clientId, month: month0 }: { onClose: () => void; clientId?: string; month?: string }) {
  const { state, api, today } = useStore();
  const clients = state.clients.filter((c) => !c.archived);
  const [cid, setCid] = useState(clientId ?? '');
  const [month, setMonth] = useState(month0 ?? addMonths(`${today.slice(0, 7)}-01`, 1).slice(0, 7));
  const lastSetup = (id: string): SetupVal => {
    const last = [...state.plans].filter((p) => p.clientId === id).sort((a, b) => b.month.localeCompare(a.month))[0];
    return last ? { ...setupOf(last), ads: undefined, ...(last.kind === 'ads' ? { posts: true, count: 9 } : {}) } : setupOf({});
  };
  const [setup, setSetup] = useState<SetupVal>(() => lastSetup(clientId ?? ''));
  const [hints, setHints] = useState('');
  const [start, setStart] = useState('');
  const [how, setHow] = useState<'banano' | 'pegar'>('banano');
  const [paste, setPaste] = useState('');
  // Con «Ya lo tengo hecho en Claude», los pasos 1 a 5 se apagan y no se pueden tocar (tampoco con el teclado).
  const lockRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = lockRef.current;
    if (!el) return;
    if (how === 'pegar') el.setAttribute('inert', ''); else el.removeAttribute('inert');
  }, [how]);
  const startDefault = month === today.slice(0, 7) ? today : `${month}-01`;
  const exists = cid ? state.plans.find((p) => p.clientId === cid && p.month === month) : undefined;
  const months = [0, 1, 2, 3].map((k) => addMonths(`${today.slice(0, 7)}-01`, k).slice(0, 7));
  const base = (): ContentPlan => ({
    id: `${cid}:${month}:${uid().slice(0, 4)}`, clientId: cid, month, status: 'borrador', items: [], ...setupPatch(setup, planWeeks(month, start || startDefault)), hints: hints.trim() || undefined,
    shootingIntro: '', shootingList: [], createdAt: new Date().toISOString(), createdBy: state.currentUser,
    startFrom: start || startDefault,
  });
  const sameMonth = cid ? state.plans.filter((p) => p.clientId === cid && p.month === month).length : 0;
  const [another, setAnother] = useState(false);
  const create = (auto: boolean) => {
    if (!cid) return toast('Elegid primero la marca (paso 1).');
    if (exists && !another) return go({ name: 'plan', id: exists.id });
    const plan = base();
    api.upsertPlan(plan);
    if (auto) sessionStorage.setItem(AUTO_KEY, plan.id);
    onClose();
    go({ name: 'plan', id: plan.id });
  };
  /** Plan hecho en una conversación con Claude: se pega y queda como propuesta para revisar y editar. */
  const importIt = () => {
    try {
      const im = parsePlanImport(paste, clients);
      // Con un plan de Claude todo sale del bloque pegado: los pasos 1 a 5 no cuentan.
      const c = im.clientId;
      const m = im.month;
      if (!c) return toast('El bloque no dice de qué marca es (o no coincide con ninguna). Pedidle a Claude que lo vuelva a dar.');
      if (!m) return toast('El bloque no dice el mes. Pedidle a Claude que lo vuelva a dar.');
      const dup = state.plans.find((p) => p.clientId === c && p.month === m);
      if (dup && !confirm(`Ya hay un plan de ${monthLabel(m)} de ${clients.find((x) => x.id === c)?.name}. ¿Crear otro igualmente?`)) return;
      const sd = im.startFrom ?? (m === today.slice(0, 7) ? today : `${m}-01`);
      const plan = importedToPlan(im, {
        id: `${c}:${m}:${uid().slice(0, 4)}`, clientId: c, month: m, status: 'borrador', items: [], shootingIntro: '', shootingList: [],
        createdAt: new Date().toISOString(), createdBy: state.currentUser, startFrom: sd, hints: im.prompt,
      });
      api.upsertPlan(plan);
      ui('pick');
      toast(`Plan importado: ${im.items.length} publicaciones${im.packs.length ? ` y ${im.packs.length} packs de historias` : ''}. Revisadlo y pulsad «Usar este plan».`);
      onClose();
      go({ name: 'plan', id: plan.id });
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const c = clients.find((x) => x.id === cid);
  return (
    <Modal
      title="Nuevo plan de contenido"
      sub="Paso a paso: marca, mes, tipo, qué incluye y el prompt para Banano."
      onClose={onClose}
      cls="np-modal"
      footer={
        how === 'pegar' ? (
          <button className="btn primary" disabled={!paste.trim()} onClick={importIt}><Check />Crear con este plan</button>
        ) : exists && !another ? (
          <>
            <button className="btn" onClick={() => create(false)}>Abrir el que ya existe</button>
            {sameMonth < MAX_PER_MONTH && <button className="btn primary" onClick={() => setAnother(true)}><Plus />Hacer otro este mes</button>}
          </>
        ) : (
          <>
            <button className="btn" disabled={!cid} onClick={() => create(false)}>Crear sin generar</button>
            <button className="btn primary" disabled={!cloudEnabled || !cid} onClick={() => create(true)}><Sparkles />Generar el plan con Banano</button>
          </>
        )
      }
    >
      <div className="np">
        {how === 'pegar' && (
          <p className="note np-locked-note">Con «Ya lo tengo hecho en Claude» solo cuenta el bloque que pegáis en el paso 6: la marca, el mes, el tipo de plan, qué incluye y cuántas vienen ahí. Los pasos 1 a 5 no se usan.</p>
        )}
        <div className={`np-steps${how === 'pegar' ? ' np-locked' : ''}`} ref={lockRef} aria-disabled={how === 'pegar' || undefined}>
        <SetupStep n={1} title="Marca">
          <div className="np-brands">
            {clients.map((x) => (
              <button key={x.id} type="button" className={`np-brand sw-${x.swatch}`} aria-pressed={cid === x.id} onClick={() => { ui('tap'); setCid(x.id); setSetup(lastSetup(x.id)); }} style={{ ['--bc' as string]: planMain(x) }}>
                <b>{x.name}</b>
              </button>
            ))}
          </div>
          {c && <CopyBrief clientId={c.id} month={month} />}
        </SetupStep>
        <SetupStep n={2} title="Para qué mes">
          <div className="np-months">
            {months.map((m) => (
              <button key={m} type="button" aria-pressed={month === m} onClick={() => { ui('tap'); setMonth(m); }}>{monthLabel(m)}</button>
            ))}
            <input className="input" type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} aria-label="Otro mes" />
          </div>
          <Field label="Se pasa al calendario a partir del día">
            <input className="input" type="date" value={start || startDefault} onChange={(e) => setStart(e.target.value)} style={{ maxWidth: 220 }} />
          </Field>
          <p className="muted psu-hint">Por ejemplo, el día después de grabar. Se puede cambiar al final, antes de exportar.</p>
          {exists && !another && <p className="note warn" style={{ margin: 0 }}>Ya hay {sameMonth === 1 ? 'un plan' : `${sameMonth} planes`} de {monthLabel(month)} para {c?.name}. Podéis abrirlo o hacer otro (hasta {MAX_PER_MONTH} por mes: una campaña, anuncios…).</p>}
          {exists && another && <p className="note" style={{ margin: 0 }}>Plan nuevo, junto al que ya hay en {monthLabel(month).toLowerCase()}. Después podéis ponerle nombre (p. ej. «Campaña Navidad»).</p>}
        </SetupStep>
        <PlanSetup value={setup} onChange={setSetup} weeks={planWeeks(month, start || startDefault)} numbered={3} />
        </div>
        <SetupStep n={6} title="El prompt para Banano" sub="Lo que queréis en este plan, con todo el detalle">
          <div className="np-how" role="group" aria-label="Cómo se hace el plan">
            <button type="button" aria-pressed={how === 'banano'} onClick={() => setHow('banano')}><Sparkles />Lo hace Banano con mi prompt</button>
            <button type="button" aria-pressed={how === 'pegar'} onClick={() => setHow('pegar')}><FileText />Ya lo tengo hecho en Claude</button>
          </div>
          {how === 'banano' ? (
            <>
              <DictTextarea minHeight={170} value={hints} onChange={setHints} placeholder={'Pegad aquí el prompt que os prepara vuestro creador de prompts, o dictadlo.\nEj.: «P1 exactamente: reel del menú de Navidad con Rodri…; P2-P9 libres sobre desayunos y producto. Historias: 3 por semana, encuestas los lunes…»'} />
              <p className="muted psu-hint">Banano ya sabe la marca (su memoria), el mes, lo elegido arriba, las ideas guardadas de la biblioteca y lo que se hizo el mes anterior: aquí va lo que queréis vosotros. Lo que pongáis entre comillas o con «exactamente», lo copia tal cual.</p>
            </>
          ) : (
            <>
              <textarea className="textarea np-paste" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'Pegad aquí el bloque del plan que os ha dado Claude (empieza por { "sunshinePlan" … ).\nSe crea como propuesta: la revisáis, la editáis y pulsáis «Usar este plan».'} />
              <p className="muted psu-hint">Todo sale de este bloque: la marca, el mes, el tipo de plan, qué incluye, cuántas y desde qué día. Lo de arriba no se usa.</p>
            </>
          )}
          {how === 'banano' && !cloudEnabled && <p className="muted psu-hint">En la vista previa Banano no puede generar: cread el plan sin generar y escribidlo a mano.</p>}
        </SetupStep>
      </div>
    </Modal>
  );
}

/** Copia la ficha de la marca (todo lo que sabe Sunshine) para pegarla en la conversación de Claude que hace el prompt o el plan. */
function CopyBrief({ clientId, month }: { clientId: string; month: string }) {
  const { state } = useStore();
  const name = state.clients.find((x) => x.id === clientId)?.name ?? '';
  return (
    <button type="button" className="btn sm ghost np-brief" onClick={async () => {
      const txt = planBrief(state, clientId, month);
      try { await navigator.clipboard.writeText(txt); toast(`Ficha de ${name} copiada: pegadla en vuestra conversación de Claude.`); } catch { toast('No se ha podido copiar.'); }
    }}>
      <Library />Copiar la ficha de {name} para Claude
    </button>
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
  const [rename, setRename] = useState(false);
  const { state, api, today } = useStore();
  const plan = state.plans.find((p) => p.id === id);
  const client = plan && state.clients.find((c) => c.id === plan.clientId);
  const [busy, setBusy] = useState<'' | 'gen' | 'change' | 'pdf-doc' | 'pdf-plan'>('');
  const [change, setChange] = useState('');
  const count = '' as string;
  const sCount = '' as string;
  const [showPreview, setShowPreview] = useState(false);
  const [editing, setEditing] = useState<'' | 'doc' | 'plan'>('');
  const history = useRef<ContentPlan[]>([]);
  const [undoN, setUndoN] = useState(0);
  const started = useRef(false);
  const planRef = useRef<HTMLElement>(null);
  const tab: PlanTab = isTab(tabIn) ? tabIn : 'plan';
  const setTab = (t: PlanTab) => replaceRoute({ name: 'plan', id, tab: t === 'plan' ? undefined : t });
  const [picking, setPicking] = useState<number | null>(null);
  const [versions, setVersions] = useState(false);
  const [openPost, setOpenPost] = useState<number | null>(null);

  /** Genera el documento (nuevo, o el actual con un cambio). */
  const generate = async (withChange?: string) => {
    if (!plan || !client) return;
    setBusy(withChange ? 'change' : 'gen');
    try {
      const d = plan.draft;
      const n = plan.kind === 'historias' ? 0 : Number(count) || d?.items.length || plan.count || plan.items.length || 9;
      const sn = sCount !== '' ? Number(sCount) : withChange && d ? d.stories?.length ?? 0 : plan.storyCount ?? plan.stories?.length ?? 0;
      const r = await quickPlan(state, today, {
        clientId: plan.clientId, month: plan.month, count: n, stories: plan.kind === 'ads' ? 0 : sn, perWeek: plan.storyPerWeek, hints: plan.hints,
        label: plan.label, kind: plan.kind, ads: plan.ads,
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
  /** Quitar la referencia de una publicación (la publicación se queda como está). */
  const unlinkRef = (i: number) => {
    const cur = plan.items[i];
    if (!cur) return;
    const id = cur.ideaId;
    const before = plan;
    const prev = cur.refStack?.[cur.refStack.length - 1];
    if (prev) {
      // Vuelve lo que había antes de esta referencia (otra referencia o la de Banano)
      setItem(i, { ...prev, refStack: cur.refStack!.slice(0, -1) });
      toast(`La ${i + 1} vuelve a ser «${prev.concept || 'la de antes'}».`, () => api.upsertPlan(before));
    } else {
      setItem(i, { ideaId: undefined, refUrl: undefined });
      toast(`Referencia quitada de la ${i + 1}.`, () => api.upsertPlan(before));
    }
    if (id && id !== prev?.ideaId && !plan.items.some((x, k) => k !== i && x.ideaId === id)) api.patchIdeas({ [id]: { usedInPlan: undefined } });
  };
  /** «Cambiar por uno de la biblioteca»: nombre, idea, planos, enlace (y el estilo del copy sale de su texto). */
  const swapFromLibrary = (i: number, idea: ContentIdea) => {
    const f = fromLibrary(idea);
    const before = plan;
    remember();
    const prevId = plan.items[i]?.ideaId;
    const cur = plan.items[i];
    // Se guarda cómo era (como el «atrás» de Photoshop); volver a aplicar la misma referencia no apila
    const snap = { concept: cur.concept, description: cur.description, how: cur.how, format: cur.format, ideaId: cur.ideaId, refUrl: cur.refUrl };
    // (si es la misma referencia ya puesta a mano, no se apila; si la puso Banano al hacer el plan, sí: así se puede volver a la suya)
    const same = cur.ideaId === idea.id && !!cur.refStack?.length;
    const refStack = same ? cur.refStack : [...(cur.refStack ?? []), snap].slice(-10);
    setItem(i, { concept: f.concept, description: f.description || cur.description, how: f.how ?? '', ideaId: f.ideaId, refUrl: f.refUrl, ...(f.format ? { format: f.format } : {}), refStack });
    const marks: Record<string, Partial<ContentIdea>> = { [idea.id]: { usedInPlan: plan.id } };
    if (prevId && prevId !== idea.id && !plan.items.some((x, k) => k !== i && x.ideaId === prevId)) marks[prevId] = { usedInPlan: undefined };
    api.patchIdeas(marks);
    setPicking(null);
    toast(`La ${i + 1} es ahora «${f.concept}». Plan, PDF${plan.script ? ', guion' : ''}${plan.status === 'aprobado' ? ' y calendario' : ''} al día.`, () => api.upsertPlan({ ...before, versions: state.plans.find((x) => x.id === before.id)?.versions ?? before.versions }));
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
    if (!confirm(hasPlan ? '¿Borrar la propuesta de Banano (el PDF original)? Vuestro plan de publicaciones no se toca.' : '¿Borrar este PDF? Se pierde lo que tiene (podréis deshacerlo justo después).')) return;
    const before = plan;
    api.patchPlan(plan.id, (p) => ({ ...p, draft: undefined }));
    toast('PDF descartado.', () => api.upsertPlan(before));
  };
  const transfer = () => {
    const before = plan;
    remember();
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
  const hasPlan = plan.items.some((i) => i.concept) || !!plan.stories?.some((x) => x.concept);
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

  const bananoDoc = (
      <section className="card plan-step">
        {!hasPlan && <StepHead n={1} title={draft ? 'Propuesta de Banano' : 'Generar el plan'} sub={draft ? 'Revisadla: con «Editar» cambiáis cualquier texto o color tocándolo; para cambios grandes, pedídselo a Banano abajo. Cuando os guste, «Usar este plan».' : 'Banano prepara el plan del mes (con las ideas de la biblioteca). También lo podéis escribir a mano.'} />}
        {!draft && busy !== 'gen' && (
          <div className="form">
            <div className="np-edit">
              <PlanSetup value={setupOf(plan)} onChange={(v) => up(setupPatch(v, planWeeks(plan.month, plan.startFrom)))} weeks={planWeeks(plan.month, plan.startFrom)} />
              <Field label="El prompt para Banano">
                <DictTextarea minHeight={120} value={plan.hints ?? ''} onChange={(v) => up({ hints: v || undefined })} placeholder="Pegad el prompt de vuestro creador de prompts, o dictad lo que queréis en este plan." />
              </Field>
            </div>
            <IdeasHint plan={plan} client={client} />
            <CopyBrief clientId={plan.clientId} month={plan.month} />
            <div className="chips-row">
              <button className="btn primary" disabled={aiOff} onClick={() => generate()}><Sparkles />Generar PDF</button>
              {!cloudEnabled && <span className="muted" style={{ fontSize: 12.5 }}>En la vista previa Banano no puede generar.</span>}
              <button className="btn ghost" onClick={() => up({ items: blankItems(Number(count) || plan.count || 9) })}><PenLine />Escribirlo a mano</button>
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
              <button className="icon-btn ghost danger" aria-label="Borrar este PDF" title="Borrar este PDF" disabled={!!busy} onClick={discard}><Trash2 /></button>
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
              <button className="btn primary" disabled={!!busy} onClick={transfer}><ChevronDown />{transferred ? 'Volver a usar esta propuesta (sustituye el plan)' : 'Usar este plan'}</button>
            </div>
          </>
        )}
      </section>
  );

  return (
    <>
      <BackLink to={{ name: 'planes' }}>Planes de contenido</BackLink>
      <header className="pe-hero" style={{ ['--c' as string]: planMain(client) }}>
        <div className="pe-hero-t">
          <small>{client.name.toUpperCase()} · {setupSummary(plan, plan.items.length || draft?.items.length || plan.count || 9, packs.length || plan.storyCount || 0)}</small>
          <h1>{planTitle(plan)}</h1>
          {plan.name && <small className="pe-hero-m">{monthLabel(plan.month)}</small>}
          <span className="pe-hero-dots">{(plan.items.length ? plan.items : draft?.items ?? []).map((it, i, a) => <i key={i} style={{ background: itemColor(client, it, i + 1, a.length) }} />)}</span>
        </div>
        <div className="pe-hero-r">
          <span className={`pill ${st.tone}`}>{st.label}</span>
          <button className="icon-btn ghost" aria-label="Cambiar nombre, mes o año" title="Cambiar nombre, mes o año" onClick={() => setRename(true)}><Pencil /></button>
          {!!plan.versions?.length && <button className="icon-btn ghost" aria-label="Versiones anteriores" title="Versiones anteriores" onClick={() => setVersions(true)}><History /></button>}
          <button className="icon-btn ghost" aria-label="Eliminar el plan" onClick={() => { if (confirm('¿Eliminar este plan? Si está en el calendario, se quita también de allí.')) { const before = plan; api.removePlan(plan.id); go({ name: 'planes' }); toast('Plan eliminado.', () => api.upsertPlan(before)); } }}><Trash2 /></button>
        </div>
      </header>
      {rename && <RenamePlan plan={plan} onClose={() => setRename(false)} />}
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
      {!hasPlan && bananoDoc}
      {/* El plan: publicaciones, historias y lo que se necesita para grabar */}
      {(hasPlan || plan.items.length > 0) && (
      <section className="card plan-step" ref={planRef}>
        <div className="pe-doc-t" style={{ marginBottom: 12 }}>
          <h2>Publicaciones</h2>
          <p>Así se verá el feed: la 1 es la de abajo a la derecha. Tocad una para editarla.</p>
        </div>
        <TileRow
          compact
          label="El PDF del plan"
          tiles={[
            { key: 'ver', label: showPreview && editing !== 'plan' ? 'Ocultar PDF' : 'Ver PDF', icon: FileText, c: '#ff7a45', on: showPreview && editing !== 'plan', onClick: () => { setShowPreview((v) => !v); setEditing(''); } },
            { key: 'editar', label: editing === 'plan' ? 'Editando PDF' : 'Editar PDF', icon: PenLine, c: '#5b7cff', on: editing === 'plan', onClick: () => { setEditing((v) => (v === 'plan' ? '' : 'plan')); setShowPreview(false); } },
            { key: 'bajar', label: busy === 'pdf-plan' ? 'Preparando…' : 'Descargar', icon: Download, c: '#2fae8f', onClick: () => { if (!busy && hasPlan) void download('plan'); } },
            { key: 'nueva', label: 'Añadir', icon: Plus, c: '#e2559b', onClick: () => { up({ items: [...plan.items, { format: 'Reel', concept: '', pillar: '', description: '' }] }); setOpenPost(plan.items.length); } },
          ]}
        />
        {showPreview && editing !== 'plan' && <div style={{ marginBottom: 14 }}><PlanPreview plan={cleanList(withDays(state, plan))} client={client} /></div>}
        {editing === 'plan' && (
          <div style={{ marginBottom: 14 }}>
            <PlanDocEditor plan={cleanList(withDays(state, plan))} client={client} up={upPlan} onUndo={undo} canUndo={undoN > 0} onDone={() => setEditing('')} />
          </div>
        )}
          <>
            <div className="plan-layout">
              <div>
                <FeedBoard plan={plan} client={client} dates={assign.map((t) => t?.date)} onOpen={setOpenPost} />
                <RealFeed client={client} />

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
                            <button className="icon-btn ghost sm" aria-label="Quitar pack" onClick={() => { if (!confirm(`¿Quitar el pack ${i + 1}?`)) return; const before = plan; up({ stories: packs.filter((_, k) => k !== i) }); toast(`Pack ${i + 1} quitado.`, () => api.upsertPlan(before)); }}><Trash2 /></button>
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
                      <button className="btn sm ghost" onClick={() => { if (!confirm('¿Quitar todos los packs de historias del plan?')) return; const before = plan; up({ stories: undefined }); toast('Feed de historias quitado del plan.', () => api.upsertPlan(before)); }}><Trash2 />Quitar el feed de historias</button>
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
          </>
      </section>
      )}
      {plan.ads && (hasPlan || !!draft || plan.items.length > 0) && (
        <details className="card pe-banano pe-ads">
          <summary><Megaphone /><span><b>Meta Ads</b><small>{[plan.ads.count ? `${plan.ads.count} anuncio${plan.ads.count > 1 ? 's' : ''}` : '', plan.ads.objective, plan.ads.budget, plan.ads.promote].filter(Boolean).join(' · ') || 'Campaña sin concretar: tocad para rellenarla'}</small></span><ChevronDown className="pe-banano-ch" /></summary>
          <AdsFields ads={plan.ads} items={plan.items.length ? plan.items : draft?.items} onChange={(a) => up({ ads: a })} />
          <p className="muted" style={{ fontSize: 12.5, margin: '10px 0 0' }}>
            {plan.kind !== 'ads' && state.rules.some((r) => r.type === 'meta_ads' && r.active && r.clientId === plan.clientId)
              ? `Las tareas salen de los Meta Ads de cada mes de ${client.name}; esto queda en el plan y en el PDF.`
              : 'Al exportar el plan salen las tareas: crear cada anuncio (los días antes), subirlos el día que empieza, revisarlos los miércoles y cerrar la campaña.'}
          </p>
          {plan.kind !== 'ads' && <button className="btn ghost" style={{ marginTop: 10 }} onClick={() => { if (confirm('¿Quitar la campaña de Meta Ads de este plan?')) up({ ads: undefined }); }}>Quitar Meta Ads del plan</button>}
        </details>
      )}
      {hasPlan && (
        <details className="card pe-banano">
          <summary><Sparkles /><span><b>{draft ? 'Propuesta de Banano' : 'Generar con Banano'}</b><small>{draft ? 'El PDF original que generó Banano: para verlo, pedirle cambios o volver a usarlo' : 'Para que Banano proponga el plan del mes'}</small></span><ChevronDown className="pe-banano-ch" /></summary>
          {bananoDoc}
        </details>
      )}
      </>)}

      {tab === 'refs' && <PlanRefs plan={plan} client={client} onPick={setPicking} onApply={swapFromLibrary} onUnlink={unlinkRef} onGoPlan={() => setTab('plan')} />}

      {/* 3 · Calendario */}
      {tab === 'calendario' && <section className="card plan-step">
        <div className="pe-doc-t" style={{ marginBottom: 12 }}>
          <h2>{plan.status === 'aprobado' ? 'En el calendario ✓' : 'Pasar el plan al calendario'}</h2>
          <p>
            {plan.status === 'aprobado'
              ? `Cada publicación ya está en su día. Lo que cambiéis en el plan se cambia también aquí al momento. «Quitar del calendario» lo deja todo como estaba.`
              : `Elegid desde qué día empieza (por ejemplo, el día después de grabar) y pulsad «Exportar». Cada publicación se coloca en el siguiente día de post de ${client.name}, por orden, con su título, idea y planos dentro.`}
          </p>
        </div>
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
        {plan.status !== 'aprobado' && planStart(plan) < today && (
          <div className="note warn" style={{ marginTop: 10, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ flex: 1, minWidth: 200 }}>Ese día ya ha pasado: los posts y las historias irían a días que ya están hechos. Mejor empezar desde mañana.</span>
            <button className="btn sm" onClick={() => up({ startFrom: addDays(today, 1) })}><CalendarDays />Desde mañana</button>
          </div>
        )}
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
              {hasPlan && (
          <ol className="pe-days">
            {plan.items.map((it, k) => (
              <li key={it.key ?? k}>
                <span className="plan-sq" style={{ background: itemColor(client, it, k + 1, plan.items.length) }}>{k + 1}</span>
                <span className="pe-days-t"><small>{it.format}</small>{it.concept || 'Sin título'}</span>
                <b className={assign[k] ? '' : 'none'}>{assign[k] ? capitalize(fmtShort(assign[k]!.date)) : 'Sin día todavía'}</b>
              </li>
            ))}
          </ol>
        )}
      </section>}

      {/* 4 · Guion de rodaje */}
      {tab === 'guion' && <ScriptStep plan={plan} client={client} />}

      {/* 5 · Copys · 6 · Montajes */}
      {tab === 'copys' && <PlanCopies plan={plan} client={client} />}
      {tab === 'montajes' && <PlanMedia plan={plan} client={client} />}
      {versions && <PlanVersions plan={plan} onClose={() => setVersions(false)} />}
      {openPost !== null && plan.items[openPost] && (
        <PostSheet
          n={openPost + 1}
          item={plan.items[openPost]}
          client={client}
          total={plan.items.length}
          date={assign[openPost]?.date}
          whenSelect={
            <select className={`select plan-when${assign[openPost] ? '' : ' none'}`} value={plan.items[openPost].slot ?? ''} onChange={(e) => setItem(openPost, { slot: e.target.value || undefined })} aria-label="Fecha del post">
              <option value="">{assign[openPost] && !plan.items[openPost].slot ? `Automático · ${fmtShort(assign[openPost]!.date)}` : 'Automático · sin post'}</option>
              {slots.map((t) => {
                const other = assign.findIndex((x, k) => k !== openPost && x?.id === t.id);
                return <option key={t.id} value={t.id}>{fmtShort(t.date)}{other >= 0 ? ` (ahora es la ${other + 1})` : ''}</option>;
              })}
            </select>
          }
          special={assign[openPost] ? <SpecialDay task={assign[openPost]!} onPin={() => !plan.items[openPost].slot && setItem(openPost, { slot: assign[openPost]!.id })} /> : null}
          onSet={(p) => setItem(openPost, p)}
          onMove={(d) => { const j = openPost + d; if (j < 0 || j >= plan.items.length) return; move(openPost, d); setOpenPost(j); }}
          onRemove={() => { const i = openPost; const before = plan; setOpenPost(null); up({ items: plan.items.filter((_, k) => k !== i) }); toast(`Publicación ${i + 1} quitada (también del guion).`, () => api.upsertPlan(before)); }}
          onLibrary={() => setPicking(openPost)}
          onApply={(idea) => swapFromLibrary(openPost, idea)}
          onUnlink={() => unlinkRef(openPost)}
          onClose={() => setOpenPost(null)}
        />
      )}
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
  const hasPlan = plan.items.some((i) => i.concept) || !!plan.stories?.some((x) => x.concept);
  const source = hasPlan ? cleanList(plan) : plan.draft ? cleanList(draftAsPlan(plan)) : undefined;
  const script = plan.script;
  /** Cambia una publicación en el plan y en el documento (el PDF), para que todo diga lo mismo. */
  const patchItem = (n: number, fn: (it: PlanItem) => PlanItem) =>
    api.patchPlan(plan.id, (p) => ({
      ...p,
      items: p.items.map((it, k) => (k === n ? fn(it) : it)),
      draft: p.draft ? { ...p.draft, items: p.draft.items.map((it, k) => (k === n ? fn(it) : it)) } : p.draft,
    }));
  /** Cambia un plano del guion (y, si es de una publicación, su línea en el plan) en un solo paso. */
  const editShot = (d: number, b: number, i: number, fn: (sh: ShootShot) => ShootShot | null, planFn?: (it: PlanItem, k: number) => PlanItem) => {
    if (!plan.script) return;
    hist.current = [...hist.current.slice(-59), plan.script];
    setUndoN(hist.current.length);
    api.patchPlan(plan.id, (p) => {
      if (!p.script) return p;
      const script = {
        ...p.script,
        edited: new Date().toISOString(),
        days: p.script.days.map((dd, di) => (di !== d ? dd : { ...dd, blocks: dd.blocks.map((bb, bi) => (bi !== b ? bb : { ...bb, shots: bb.shots.flatMap((sh, si) => { if (si !== i) return [sh]; const r = fn(shotOf(sh)); return r ? [r] : []; }) })) })),
      };
      if (!planFn) return { ...p, script };
      return {
        ...p, script,
        items: p.items.map((it, k) => planFn(it, k)),
        draft: p.draft ? { ...p.draft, items: p.draft.items.map((it, k) => planFn(it, k)) } : p.draft,
      };
    });
  };
  const toggleShot = (d: number, b: number, i: number) =>
    api.patchPlan(plan.id, (p) => {
      if (!p.script) return p;
      return {
        ...p,
        script: {
          ...p.script,
          days: p.script.days.map((dd, di) => (di !== d ? dd : { ...dd, blocks: dd.blocks.map((bb, bi) => (bi !== b ? bb : { ...bb, shots: bb.shots.map((x, si) => { if (si !== i) return x; const sh = shotOf(x); return sh.done ? { ...sh, done: undefined } : { ...sh, done: { by: state.currentUser, at: new Date().toISOString() }, fresh: undefined }; }) })) })),
        },
      };
    });
  /** Cambiar o borrar un plano: también en «Cómo lo haremos» de su publicación. */
  const shotText = (d: number, b: number, i: number, text: string) => {
    const sc = plan.script;
    if (!sc) return;
    const old = shotOf(sc.days[d]?.blocks[b]?.shots[i] ?? '');
    const pieces = new Set((old.refs ?? []).filter((r) => r[0] === 'P').map((r) => Number(r.slice(1).split('.')[0]) - 1));
    editShot(d, b, i, (sh) => (text ? { ...sh, text, fresh: undefined } : null), pieces.size ? (it, k) => (pieces.has(k) ? { ...it, how: text ? swapLine(it.how ?? howLines(it).join('\n'), old.text, text) : dropLine(it.how ?? howLines(it).join('\n'), old.text) } : it) : undefined);
    toast(text ? (pieces.size ? 'Plano cambiado en el guion y en el plan.' : 'Plano cambiado.') : pieces.size ? 'Plano quitado del guion y del plan.' : 'Plano quitado.');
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
  /** El nombre de la referencia en el guion: cambiarlo cambia el título; borrarlo quita la referencia. */
  const refTitle = (r: PieceRef, title: string) => {
    const n = Number(r.slice(1).split('.')[0]) - 1;
    if (!title) {
      const it0 = plan.items[n];
      const id = it0?.ideaId;
      const prev = it0?.refStack?.[it0.refStack.length - 1];
      patchItem(n, (it) => (prev ? { ...it, ...prev, refStack: it.refStack?.slice(0, -1) } : { ...it, ideaId: undefined, refUrl: undefined }));
      if (id && id !== prev?.ideaId && !plan.items.some((x, k) => k !== n && x.ideaId === id)) api.patchIdeas({ [id]: { usedInPlan: undefined } });
      toast(prev ? `La ${n + 1} vuelve a ser «${prev.concept || 'la de antes'}», también en el guion.` : `Referencia quitada de la publicación ${n + 1}.`);
      return;
    }
    patchItem(n, (it) => ({ ...it, concept: title }));
    toast(`Título cambiado en el guion, el plan y las referencias.`);
  };
  // Con el guion sincronizado solo (ya tiene «keys»), no hace falta avisar de que el plan ha cambiado
  const stale = !!script && !script.keys && !!source && !!script.sig && script.sig !== planSig(source);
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
            <ScriptBoard script={script} plan={source} client={client} onToggle={toggleShot} onShotText={shotText} onBlockTitle={blockTitle} onPieceName={pieceName} onRefTitle={refTitle} />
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

/** La referencia de una publicación: miniatura, «Ver en Instagram», «Editar referencia», cambiarla o pegar un enlace. */
function RefControls({ n, item, client, onLibrary, onApply, onUnlink, big }: { n: number; item: PlanItem; client: Client; onLibrary: () => void; onApply: (i: ContentIdea) => void; onUnlink: () => void; big?: boolean }) {
  const { state } = useStore();
  const idea = item.ideaId ? state.ideas.find((x) => x.id === item.ideaId) : undefined;
  const img = useMedia(idea?.thumb ?? idea?.shot);
  const link = idea?.link ?? item.refUrl;
  const [url, setUrl] = useState('');
  const [editor, setEditor] = useState<null | { idea?: ContentIdea; seed?: Partial<ContentIdea> }>(null);
  const [adding, setAdding] = useState(false);
  const kind = item.format === 'Reel' ? 'Reel' : 'Carrusel';
  const back = item.refStack?.[item.refStack.length - 1];
  const undoLabel = back ? `Quitar la referencia: vuelve «${back.concept || 'la de antes'}»` : 'Quitar la referencia';
  const compact = !big;
  const paste = () => {
    const u = url.trim();
    if (!/^https?:\/\//i.test(u)) return toast('Pegad un enlace que empiece por https://');
    const known = state.ideas.find((x) => x.link && x.link.split('?')[0] === u.split('?')[0] && x.clientId === client.id);
    setUrl('');
    if (known) return onApply(known);
    setEditor({ seed: { clientId: client.id, link: u, kind } });
  };
  return (
    <div className={`rc${big ? ' big' : ''}`}>
      {idea ? (
        <div className="rc-ref">
          <button type="button" className="rc-img" onClick={() => openIdea(idea.id)} aria-label="Ver la referencia">
            {img ? <img src={img} alt="" /> : kindIcon(idea.kind)}
          </button>
          <div className="rc-t">
            <small>Referencia</small>
            <b>{ideaTitle(idea)}</b>
            {big && (idea.desc || idea.ai?.summary) && <span>{idea.ai?.summary ?? idea.desc}</span>}
            {back && <span className="rc-back">Al quitarla vuelve «{back.concept || 'la de antes'}»</span>}
          </div>
          {compact && link && <a className="icon-btn ghost sm" href={link} target="_blank" rel="noreferrer" aria-label="Ver en Instagram" title="Ver en Instagram"><Instagram /></a>}
          {compact && <button type="button" className="icon-btn ghost sm" aria-label="Editar referencia" title="Editar referencia" onClick={() => setEditor({ idea })}><PenLine /></button>}
          {compact && <button type="button" className="icon-btn ghost sm" aria-label="Cambiar por otra de la biblioteca" title="Cambiar por otra de la biblioteca" onClick={onLibrary}><Replace /></button>}
          <button type="button" className="icon-btn ghost sm" aria-label={undoLabel} title={undoLabel} onClick={onUnlink}><X /></button>
        </div>
      ) : item.refUrl ? (
        <div className="rc-ref">
          <span className="rc-img"><Instagram /></span>
          <div className="rc-t"><small>Enlace de referencia</small><b>{item.refUrl.replace(/^https?:\/\/(www\.)?/, '').slice(0, 42)}</b></div>
          <button type="button" className="icon-btn ghost sm" aria-label="Quitar la referencia" onClick={onUnlink}><X /></button>
        </div>
      ) : null}
      {compact && !idea && !adding && (
        <button type="button" className="btn sm ghost rc-add" onClick={() => setAdding(true)}><Library />Poner una referencia (de la biblioteca o un enlace)</button>
      )}
      {(!compact || (!idea && adding)) && (
      <div className="rc-acts">
        {link && <a className="btn sm ghost" href={link} target="_blank" rel="noreferrer"><Instagram />Ver en Instagram</a>}
        {idea && <button type="button" className="btn sm ghost" onClick={() => setEditor({ idea })}><PenLine />Editar referencia</button>}
        {!idea && item.refUrl && <button type="button" className="btn sm ghost" onClick={() => setEditor({ seed: { clientId: client.id, link: item.refUrl, kind } })}><Library />Guardar en la biblioteca</button>}
        <button type="button" className="btn sm" onClick={onLibrary}><Replace />{idea ? 'Cambiar por otra de la biblioteca' : 'Elegir de la biblioteca'}</button>
        <div className="rc-paste">
          <Link2 />
          <input className="input" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && paste()} placeholder="o pegad un enlace de Instagram" aria-label={`Enlace de referencia para la publicación ${n}`} />
          {url.trim() && <button type="button" className="btn sm primary" onClick={paste}>Usar</button>}
        </div>
      </div>
      )}
      {editor && (
        <IdeaEditor
          idea={editor.idea}
          seed={editor.seed}
          fixedClient={client.id}
          heading={editor.idea ? 'Editar referencia' : `Referencia para la publicación ${n}`}
          onClose={() => setEditor(null)}
          onSaved={(i) => { setEditor(null); onApply(i); }}
        />
      )}
    </div>
  );
}

/** Una publicación del plan: lo esencial a la vista y «Editar» para cambiarla entera. */
function PostCard({
  n, item, client, total, date, first, last, whenSelect, onSet, onMove, onRemove, onLibrary, onApply, onUnlink,
}: {
  n: number; item: PlanItem; client: Client; total: number; date?: string; first: boolean; last: boolean; whenSelect: ReactNode;
  onSet: (p: Partial<PlanItem>) => void; onMove: (d: -1 | 1) => void; onRemove: () => void; onLibrary: () => void; onApply: (i: ContentIdea) => void; onUnlink: () => void;
}) {
  const [open, setOpen] = useState(!item.concept);
  return (
    <article className={`pc2${open ? ' open' : ''}`}>
      <div className="pc2-h">
        <ColorDot client={client} item={item} n={n} total={total} onPick={(color) => onSet({ color })} />
        <div className="pc2-t">
          <small>{item.format}{date ? ` · ${fmtShort(date)}` : ''}{item.pillar ? ` · ${item.pillar}` : ''}</small>
          <b>{item.concept || 'Sin título'}</b>
        </div>
        <div className="pc2-move">
          <button className="icon-btn ghost sm" aria-label="Subir" disabled={first} onClick={() => onMove(-1)}><ArrowUp /></button>
          <button className="icon-btn ghost sm" aria-label="Bajar" disabled={last} onClick={() => onMove(1)}><ArrowDown /></button>
        </div>
      </div>
      {!open && item.description && <p className="pc2-desc">{item.description}</p>}
      {open && (
        <div className="pc2-edit">
          <div className="row2">
            <Field label="Formato">
              <select className="select" value={item.format} onChange={(e) => onSet({ format: e.target.value as PlanItem['format'] })}>
                {FORMATS.map((f) => <option key={f}>{f}</option>)}
              </select>
            </Field>
            <Field label="Día">{whenSelect}</Field>
          </div>
          <Field label="Título"><input className="input" value={item.concept} onChange={(e) => onSet({ concept: e.target.value })} placeholder="Ej.: La masa que espera 48 horas" /></Field>
          <Field label="Pilar de contenido"><input className="input" value={item.pillar} onChange={(e) => onSet({ pillar: e.target.value })} placeholder="Producto, equipo, clientes…" /></Field>
          <Field label="La idea"><DictTextarea minHeight={64} value={item.description} onChange={(v) => onSet({ description: v })} placeholder="Qué se cuenta y cómo" /></Field>
          <Field label="Planos (uno por línea · van al guion técnico)"><DictTextarea minHeight={90} value={item.how ?? ''} onChange={(v) => onSet({ how: v })} placeholder={'Plano cenital cortando la pizza\nOrégano cayendo a cámara lenta'} /></Field>
        </div>
      )}
      <div className="pc2-acts">
        <button type="button" className={`btn sm${open ? ' primary' : ''}`} onClick={() => setOpen((v) => !v)}>{open ? <><Check />Hecho</> : <><PenLine />Editar</>}</button>
        <span style={{ flex: 1 }} />
        <button type="button" className="icon-btn ghost sm" aria-label={`Quitar la publicación ${n}`} onClick={() => { if (confirm(`¿Quitar la publicación ${n}? También se quitan sus planos del guion.`)) onRemove(); }}><Trash2 /></button>
      </div>
      <RefControls n={n} item={item} client={client} onLibrary={onLibrary} onApply={onApply} onUnlink={onUnlink} />
    </article>
  );
}

/** Apartado «Referencias»: cada publicación (sin historias, que en Instagram desaparecen) con su referencia. */
function PlanRefs({ plan, client, onPick, onApply, onUnlink, onGoPlan }: { plan: ContentPlan; client: Client; onPick: (i: number) => void; onApply: (i: number, idea: ContentIdea) => void; onUnlink: (i: number) => void; onGoPlan: () => void }) {
  if (!plan.items.some((i) => i.concept))
    return (
      <section className="card plan-empty">
        <p>Primero preparad el plan (apartado «Plan»); luego aquí cada publicación tendrá su referencia.</p>
        <button className="btn sm" onClick={onGoPlan}><FileText />Ir al plan</button>
      </section>
    );
  return (
    <section className="card plan-step">
      <div className="pe-doc-t" style={{ marginBottom: 14 }}>
        <h2>Referencias de Instagram</h2>
        <p>Al poner una referencia (de la biblioteca o pegando un enlace), esa publicación se cambia por ella en el plan, en el PDF y en el guion técnico, con sus planos nuevos por grabar.</p>
      </div>
      <div className="pe-refs2">
        {plan.items.map((it, i) => (
          <article className="pe-ref2" key={it.key ?? i}>
            <div className="pe-ref2-h">
              <span className="plan-sq" style={{ background: itemColor(client, it, i + 1, plan.items.length) }}>{i + 1}</span>
              <div><small>{it.format}</small><b>{it.concept || 'Sin título'}</b></div>
            </div>
            <RefControls big n={i + 1} item={it} client={client} onLibrary={() => onPick(i)} onApply={(idea) => onApply(i, idea)} onUnlink={() => onUnlink(i)} />
          </article>
        ))}
      </div>
      <IdeasHint plan={plan} client={client} />
    </section>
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

/** Quita una línea de «Cómo lo haremos». */
function dropLine(how: string, old: string): string {
  const norm = (x: string) => x.replace(/^\s*(\d+[.)]|[-•])\s*/, '').trim().toLowerCase();
  const o = old.trim().toLowerCase();
  let hit = false;
  return how.split('\n').filter((l) => { if (!hit && norm(l) === o) { hit = true; return false; } return true; }).join('\n');
}

/** Copias automáticas del plan: recuperar las publicaciones como estaban antes de un cambio grande. */
function PlanVersions({ plan, onClose }: { plan: ContentPlan; onClose: () => void }) {
  const { api } = useStore();
  const list = plan.versions ?? [];
  return (
    <Modal title="Versiones anteriores" sub="Sunshine guarda una copia de las publicaciones antes de cada cambio grande (quitar varias, cambiar más de la mitad…)." onClose={onClose}>
      <div className="pv-list">
        {list.map((v, k) => (
          <div className="pv" key={v.at + k}>
            <div className="pv-t">
              <b>{stamp(v.at)}{v.by ? ` · ${v.by === 'jenni' ? 'Jenni' : 'Sergio'}` : ''}</b>
              <small>{v.why} · {v.items.filter((i) => i.concept).length} publicaciones</small>
              <span>{v.items.filter((i) => i.concept).slice(0, 4).map((i) => i.concept).join(' · ')}{v.items.length > 4 ? '…' : ''}</span>
            </div>
            <button
              className="btn sm primary"
              onClick={() => {
                const before = plan;
                api.upsertPlan({ ...plan, items: v.items, stories: v.stories ?? plan.stories });
                toast('Publicaciones recuperadas. El guion y el PDF ya están al día.', () => api.upsertPlan(before));
                onClose();
              }}
            >
              <Undo2 />Recuperar
            </button>
          </div>
        ))}
      </div>
    </Modal>
  );
}

/** Lo que se ve en el cuadrado del tablero: foto propia, la de la referencia o el color. */
function useTileImg(item: PlanItem): string | undefined {
  const { state } = useStore();
  const idea = item.ideaId ? state.ideas.find((x) => x.id === item.ideaId) : undefined;
  return useMedia(item.cover ?? idea?.thumb ?? idea?.shot);
}

function FeedTile({ n, item, client, total, date, onOpen }: { n: number; item: PlanItem; client: Client; total: number; date?: string; onOpen: () => void }) {
  const img = useTileImg(item);
  const reel = item.format === 'Reel';
  const hasRef = !!(item.ideaId || item.refUrl);
  const hasShots = howLines(item).length > 0;
  return (
    <button type="button" className={`fb-tile${img ? ' photo' : ''}`} style={{ background: img ? '#111' : itemColor(client, item, n, total) }} onClick={onOpen} aria-label={`Publicación ${n}: ${item.concept || 'sin título'}`}>
      {img && <img src={img} alt="" />}
      {reel && img && <span className="fb-play" aria-hidden><Play /></span>}
      <span className="fb-top">
        <span className="fb-n">{n}</span>
        <span className="fb-k">{reel ? <Clapperboard /> : item.format === 'Estático' ? <ImageIcon /> : <GalleryHorizontal />}</span>
      </span>
      <span className="fb-b">
        <b>{item.concept || 'Sin título'}</b>
        <span className="fb-meta">
          {date && <small>{fmtShort(date)}</small>}
          <i className={hasRef ? 'y' : ''} title={hasRef ? 'Con referencia' : 'Sin referencia'} />
          <i className={hasShots ? 'y' : ''} title={hasShots ? 'Con planos' : 'Sin planos'} />
        </span>
      </span>
    </button>
  );
}

/** El plan como el feed de Instagram: la última arriba a la izquierda y la 1 abajo del todo. */
function FeedBoard({ plan, client, dates, onOpen }: { plan: ContentPlan; client: Client; dates: (string | undefined)[]; onOpen: (i: number) => void }) {
  const order = plan.items.map((it, i) => ({ it, i })).reverse();
  return (
    <div className="fb">
      <div className="fb-grid">
        {order.map(({ it, i }) => <FeedTile key={it.key ?? i} n={i + 1} item={it} client={client} total={plan.items.length} date={dates[i]} onOpen={() => onOpen(i)} />)}
      </div>
      <p className="fb-legend"><i className="y" /> referencia <i className="y" /> planos · el ▶ es un reel</p>
    </div>
  );
}

/** Al tocar una publicación del tablero: todo lo suyo por pestañas. */
function PostSheet({
  n, item, client, total, date, whenSelect, special, onSet, onMove, onRemove, onLibrary, onApply, onUnlink, onClose,
}: {
  n: number; item: PlanItem; client: Client; total: number; date?: string; whenSelect: ReactNode; special?: ReactNode;
  onSet: (p: Partial<PlanItem>) => void; onMove: (d: -1 | 1) => void; onRemove: () => void; onLibrary: () => void; onApply: (i: ContentIdea) => void; onUnlink: () => void; onClose: () => void;
}) {
  const [tab, setTab] = useState<'idea' | 'planos' | 'ref' | 'foto'>(item.concept ? 'planos' : 'idea');
  const img = useTileImg(item);
  const own = useMedia(item.cover);
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const lines = howLines(item);
  const upload = async (f?: File | null) => {
    if (!f) return;
    setBusy(true);
    try {
      onSet({ cover: await uploadMedia(f, 1080) });
    } catch (e) {
      toast('No se ha podido subir: ' + (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      wide
      title={
        <span className="ps-h">
          <span className="ps-img" style={{ background: img ? '#111' : itemColor(client, item, n, total) }}>{img ? <img src={img} alt="" /> : n}</span>
          <span><small>Publicación {n} · {item.format}{date ? ` · ${fmtShort(date)}` : ''}</small>{item.concept || 'Sin título'}</span>
        </span>
      }
      onClose={onClose}
      footer={
        <>
          <button className="icon-btn ghost danger" aria-label={`Quitar la publicación ${n}`} onClick={() => { if (confirm(`¿Quitar la publicación ${n}? También se quitan sus planos del guion.`)) onRemove(); }}><Trash2 /></button>
          <button className="btn ghost sm" disabled={n === 1} onClick={() => onMove(-1)}><ArrowUp />Antes</button>
          <button className="btn ghost sm" disabled={n === total} onClick={() => onMove(1)}><ArrowDown />Después</button>
          <span style={{ flex: 1 }} />
          <button className="btn primary" onClick={onClose}><Check />Hecho</button>
        </>
      }
    >
      <div className="seg ps-tabs" role="tablist">
        {([['idea', 'Idea'], ['planos', `Planos${lines.length ? ` (${lines.length})` : ''}`], ['ref', 'Referencia'], ['foto', 'Foto']] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      {tab === 'idea' && (
        <div className="form">
          <div className="row2">
            <Field label="Formato">
              <select className="select" value={item.format} onChange={(e) => onSet({ format: e.target.value as PlanItem['format'] })}>
                {FORMATS.map((f) => <option key={f}>{f}</option>)}
              </select>
            </Field>
            <Field label="Día">{whenSelect}{special}</Field>
          </div>
          <Field label="Título"><input className="input" value={item.concept} onChange={(e) => onSet({ concept: e.target.value })} placeholder="Ej.: La masa que espera 48 horas" /></Field>
          <Field label="Pilar de contenido">
            <input className="input" list={`pil-${client.id}`} value={item.pillar} onChange={(e) => onSet({ pillar: e.target.value })} placeholder={client.pillars?.length ? 'Elegid uno de la marca o escribid' : 'Producto, equipo, clientes…'} />
            <datalist id={`pil-${client.id}`}>{(client.pillars ?? []).map((p) => <option key={p.name} value={p.name} />)}</datalist>
          </Field>
          <Field label="La idea"><DictTextarea minHeight={90} value={item.description} onChange={(v) => onSet({ description: v })} placeholder="Qué se cuenta y cómo" /></Field>
          <div className="ps-color">
            <span className="label">Color en el PDF</span>
            <ColorDot client={client} item={item} n={n} total={total} onPick={(color) => onSet({ color })} />
            <span className="muted" style={{ fontSize: 12 }}>Tocad para cambiarlo</span>
          </div>
        </div>
      )}
      {tab === 'planos' && (
        <div className="form">
          <Field label="Planos (uno por línea · van al guion técnico)">
            <DictTextarea minHeight={170} value={item.how ?? ''} onChange={(v) => onSet({ how: v })} placeholder={'Plano cenital cortando la pizza\nOrégano cayendo a cámara lenta'} />
          </Field>
          {!item.how?.trim() && lines.length > 0 && <p className="muted" style={{ fontSize: 12.5, margin: 0 }}>Sin planos escritos: el guion usa las frases de la idea.</p>}
        </div>
      )}
      {tab === 'ref' && <RefControls big n={n} item={item} client={client} onLibrary={onLibrary} onApply={onApply} onUnlink={onUnlink} />}
      {tab === 'foto' && (
        <div className="ps-foto">
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>Para ver el feed como quedará: una foto vuestra (por ejemplo, una ya hecha del mes anterior). Si no ponéis ninguna, se ve la de la referencia y, si tampoco hay, el color.</p>
          {own ? (
            <div className="ps-foto-img"><img src={own} alt="" /><button type="button" className="btn sm" onClick={() => onSet({ cover: undefined })}><X />Quitar la foto</button></div>
          ) : (
            <button type="button" className="ib-shot-add" onClick={() => file.current?.click()} disabled={busy}>
              {busy ? <Loader2 className="spin" /> : <ImagePlus />}
              <span>Subir una foto<small>Solo para el tablero; el PDF no cambia</small></span>
            </button>
          )}
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
      )}
    </Modal>
  );
}

/** «Día especial»: mueve solo esta publicación a un día concreto (un cumpleaños, una fecha señalada)
 * sin tocar el resto ni los días habituales de la marca. */
function SpecialDay({ task, onPin }: { task: Task; onPin: () => void }) {
  const { api, today } = useStore();
  const [open, setOpen] = useState(false);
  const orig = /:(\d{4}-\d{2}-\d{2})$/.exec(task.id)?.[1];
  const moved = !!orig && orig !== task.date;
  return (
    <div className="sd">
      {moved ? (
        <span className="sd-on">⭐ Día especial: {fmtShort(task.date)} <button className="linklike" onClick={() => { api.moveTask(task.id, orig!); toast(`Vuelve a su día: ${fmtShort(orig!)}`); }}>Volver a su día ({fmtShort(orig!)})</button></span>
      ) : open ? (
        <label className="sd-pick">Solo esta publicación, el día:
          <input className="input" type="date" min={today} defaultValue={task.date} onChange={(e) => { if (!e.target.value || e.target.value === task.date) return; onPin(); api.moveTask(task.id, e.target.value); setOpen(false); toast(`Se publicará el ${fmtShort(e.target.value)}. Las demás siguen en sus días.`); }} />
        </label>
      ) : (
        <button className="chip-btn" onClick={() => setOpen(true)}>⭐ Cambiar a un día especial</button>
      )}
    </div>
  );
}
