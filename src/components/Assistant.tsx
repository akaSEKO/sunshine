import { useEffect, useMemo, useRef, useState } from 'react';
import { BananoFab, BananoSvg, greeting, useBlink } from './Banano';
import { pieceTitle } from '../domain/plans';
import { ArrowUp, CalendarCheck, Clapperboard, Copy, Film, Headphones, Loader2, Mic, MicOff, RotateCcw, Sparkles, X, Zap } from 'lucide-react';
import { uid, useStore } from '../store/store';
import type { Client, Expense, Fee, RoutineBlock, Rule, Swatch, Task } from '../domain/types';
import { byKind, forUser, isBatch, isDone, isPiece, itemsOf, kindLabel, overdue, pieceState } from '../domain/selectors';
import { fmtRelative, fmtShort } from '../domain/dates';
import { buildContext, callAssistant, type Block, type Msg } from '../lib/assistant';
import { CopyFlow } from './CopyFlow';
import { marksOf, toggleMark, type Mark } from '../lib/marks';
import { notifyPartner } from '../lib/notify';
import { cloudEnabled } from '../lib/supabase';
import { go, href, useRoute, type Route } from '../router';
import { openTask } from './tasks';
import { openShootDay } from './ShootDay';
import { openPublisher } from './Publisher';
import { SWATCHES, toast } from './ui';

type Card =
  | { kind: 'tasks'; title?: string; ids: string[] }
  | { kind: 'clients'; for: 'STORY' | 'REEL' | 'POST' }
  | { kind: 'results'; items: { label: string; sub?: string; go: Route | { task: string } }[] }
  | { kind: 'copies'; clientId?: string; options: { text: string; cta?: string }[] }
  | { kind: 'copyflow' }
  | { kind: 'hashtags'; clientId?: string; sets: { label?: string; tags: string[] }[] }
  | { kind: 'focus' };

interface Item { id: string; who: 'yo' | 'ia'; text?: string; card?: Card; error?: boolean }

const DISPLAY_ONLY = new Set(['show_tasks', 'search', 'navigate', 'propose_copies', 'propose_hashtags', 'open_publisher', 'shoot_day']);
const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'marca';
const tag = (h: string) => (h.trim().startsWith('#') ? h.trim() : '#' + h.trim()).replace(/\s+/g, '');

let openFn: ((prompt?: string) => void) | null = null;
export const openAssistant = (prompt?: string) => openFn?.(prompt);

export function Assistant({ onFlash }: { onFlash: () => void }) {
  const store = useStore();
  const { state, api, today } = store;
  const route = useRoute();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const history = useRef<Msg[]>([]);
  const pending = useRef<Block[]>([]); // tool_result que se envían con el siguiente mensaje
  const list = useRef<HTMLDivElement>(null);
  const rec = useRef<any>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    openFn = (p) => {
      setOpen(true);
      if (p) setText(p);
    };
    return () => {
      openFn = null;
    };
  }, []);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' });
  }, [items, busy]);

  const blink = useBlink();
  const [hello] = useState(() => greeting());
  const pendingCount = useMemo(() => {
    const base = [...overdue(state, today), ...Object.values(state.tasks).filter((t) => t.date === today && forUser(t, state.currentUser) && !t.block)];
    return new Set(base.filter((t) => forUser(t, state.currentUser) && !isDone(state, t)).map((t) => t.id)).size;
  }, [state, today]);
  const add = (it: Omit<Item, 'id'>) => setItems((x) => [...x, { ...it, id: uid() }]);
  const me = state.currentUser;

  /* ---------- Acciones rápidas (sin IA) ---------- */
  const todayWork = (): string[] => {
    const s = stateRef.current;
    const base = [...overdue(s, today), ...Object.values(s.tasks).filter((t) => t.date === today && forUser(t, me) && !t.block)];
    const seen = new Set<string>();
    return base
      .filter((t) => forUser(t, me) && !isDone(s, t) && !seen.has(t.id) && seen.add(t.id))
      .sort(byKind)
      .map((t) => t.id);
  };
  const quickToday = () => {
    const ids = todayWork();
    add({ who: 'yo', text: '¿Qué trabajo tengo hoy?' });
    add({ who: 'ia', text: ids.length ? `Tienes ${ids.length} ${ids.length === 1 ? 'cosa' : 'cosas'} pendientes hoy. Toca una para abrirla.` : '¡Nada pendiente hoy! ☀️', card: ids.length ? { kind: 'tasks', ids } : undefined });
    if (ids.length) add({ who: 'ia', card: { kind: 'focus' } });
  };
  const quickPublish = (type: 'STORY' | 'REEL') => {
    add({ who: 'yo', text: type === 'STORY' ? 'Subir story' : 'Subir reel' });
    add({ who: 'ia', text: '¿De qué marca?', card: { kind: 'clients', for: type } });
  };

  /* ---------- Herramientas ---------- */
  const exec = (name: string, inp: any): { result: string; card?: Card; close?: boolean } => {
    const s = stateRef.current;
    const client = (id?: string) => s.clients.find((c) => c.id === id);
    switch (name) {
      case 'show_tasks': {
        const who = inp.who === 'yo' || !inp.who ? me : inp.who;
        const from = inp.from ?? today;
        const to = inp.to ?? from;
        const q = String(inp.query ?? '').toLowerCase();
        const pendingOnly = inp.onlyPending !== false;
        let list = Object.values(s.tasks).filter(
          (t) =>
            t.date >= from && t.date <= to && t.status !== 'omitida' && (who === 'todos' || forUser(t, who)) &&
            (!inp.clientId || t.clientId === inp.clientId) &&
            (!q || `${t.title} ${t.note ?? ''} ${client(t.clientId)?.name ?? ''}`.toLowerCase().includes(q)) &&
            (!pendingOnly || !isDone(s, t)),
        );
        if (from === today && to === today && pendingOnly && who !== 'todos') list = [...overdue(s, today).filter((t) => forUser(t, who)), ...list];
        list = [...new Map(list.map((t) => [t.id, t])).values()].sort(byKind).slice(0, 40);
        return {
          result: list.length ? list.map((t) => `${t.id} · ${client(t.clientId)?.name ?? ''} · ${t.title} · ${fmtShort(t.date)} · ${t.assignee} · ${isPiece(t) ? pieceState(t) : t.status}`).join('\n') : 'No hay tareas con esos filtros.',
          card: list.length ? { kind: 'tasks', ids: list.map((t) => t.id) } : undefined,
        };
      }
      case 'search': {
        const q = String(inp.query ?? '').toLowerCase().trim();
        if (!q) return { result: 'Búsqueda vacía' };
        const has = (x?: string) => !!x && x.toLowerCase().includes(q);
        const out: { label: string; sub?: string; go: Route | { task: string } }[] = [];
        for (const c of s.clients) if (has(c.name) || has(c.kind)) out.push({ label: c.name, sub: 'Cliente', go: { name: 'cliente', id: c.id } });
        for (const t of Object.values(s.tasks)) if (has(t.title) || has(t.note)) out.push({ label: t.title, sub: `${kindLabel(t)} · ${fmtShort(t.date)}${client(t.clientId) ? ' · ' + client(t.clientId)!.name : ''}`, go: { task: t.id } });
        for (const n of s.notes) if (has(n.text) && n.taskId && s.tasks[n.taskId]) out.push({ label: n.text.slice(0, 80), sub: `Nota en ${s.tasks[n.taskId].title}`, go: { task: n.taskId } });
        for (const f of s.flash) if (has(f.text)) out.push({ label: f.text.slice(0, 80), sub: 'Idea flash', go: { name: 'ideas' } });
        for (const x of s.shoots) if (has(x.title) || has(x.goal)) out.push({ label: x.title, sub: `Rodaje · ${fmtShort(x.date)}`, go: { name: 'rodajes' } });
        for (const x of s.meetings) if (has(x.title) || has(x.notes)) out.push({ label: x.title, sub: `Reunión · ${fmtShort(x.date)}`, go: { name: 'rodajes' } });
        for (const x of s.projects) if (has(x.name) || has(x.description) || has(x.ideas)) out.push({ label: x.name, sub: 'Proyecto', go: { name: 'proyectos' } });
        for (const x of s.ideas) if (has(x.text)) out.push({ label: x.text.slice(0, 80), sub: `Idea · ${client(x.clientId)?.name ?? ''}`, go: { name: 'cliente', id: x.clientId } });
        const top = out.slice(0, 25);
        return { result: top.length ? top.map((x) => `${x.label} (${x.sub})`).join('\n') : 'Sin resultados.', card: top.length ? { kind: 'results', items: top } : undefined };
      }
      case 'navigate': {
        if (inp.taskId && s.tasks[inp.taskId]) openTask(inp.taskId);
        else if (inp.clientId && client(inp.clientId)) go({ name: 'cliente', id: inp.clientId });
        else if (inp.to === 'tareas') go({ name: 'tareas', user: me });
        else go({ name: inp.to } as Route);
        return { result: 'Abierto.', close: true };
      }
      case 'create_task': {
        const kind = (['otra', 'reunion', 'rodaje', 'planificar'].includes(inp.kind) ? inp.kind : 'otra') as Task['kind'];
        const assignee = ['jenni', 'sergio', 'ambos'].includes(inp.assignee) ? inp.assignee : me;
        if (Array.isArray(inp.repeatDays) && inp.repeatDays.length) {
          const r: Rule = {
            id: `custom-${uid()}`, type: 'custom', taskKind: kind, clientId: client(inp.clientId)?.id, title: String(inp.title).slice(0, 90),
            days: inp.repeatDays, time: inp.time || undefined, timeMode: inp.time ? 'a las' : undefined, note: inp.note || undefined, assignee, active: true,
          };
          api.addRule(r);
          return { result: `Creada tarea recurrente "${r.title}" (${r.days.join(',')}).` };
        }
        const id = uid();
        const date = /^\d{4}-\d{2}-\d{2}$/.test(inp.date ?? '') ? inp.date : today;
        api.addTask({ id, kind, action: null, title: String(inp.title).slice(0, 90), clientId: client(inp.clientId)?.id, date, time: inp.time || undefined, timeMode: inp.time ? 'a las' : undefined, assignee, note: inp.note || undefined });
        if (assignee !== me) notifyPartner({ type: 'asignada', taskId: id, taskTitle: inp.title, to: assignee });
        return { result: `Creada tarea ${id} para ${assignee} el ${date}.`, card: { kind: 'tasks', ids: [id] } };
      }
      case 'set_task_state': {
        const t = s.tasks[inp.taskId];
        if (!t) return { result: 'No encuentro esa tarea.' };
        if (inp.state === 'quitar') api.setStatus(t.id, 'omitida');
        else if (['terminado', 'programado', 'subido'].includes(inp.state) && isPiece(t)) {
          if (!marksOf(t)[inp.state as Mark]) toggleMark(api, s, t, inp.state);
        } else if (inp.state === 'pendiente') api.setStatus(t.id, 'pendiente');
        else api.setStatus(t.id, 'hecha');
        return { result: `Hecho: ${t.title} → ${inp.state}.`, card: { kind: 'tasks', ids: [t.id] } };
      }
      case 'create_routine_block': {
        const mine = s.personal.filter((d) => d.owner === me && d.kind === 'bloque');
        const b: RoutineBlock = {
          id: `${me}:bloque:${uid()}`, owner: me, kind: 'bloque', title: String(inp.title).slice(0, 60), start: inp.start || undefined, end: inp.end || undefined,
          days: Array.isArray(inp.days) && inp.days.length ? inp.days : [1, 2, 3, 4, 5], notify: inp.notify !== false && !!inp.start, before: Number.isFinite(inp.before) ? inp.before : 10, color: 'sand', order: mine.length,
        };
        api.upsertPersonal(b);
        return { result: `Añadido a tu rutina: ${b.title}${b.start ? ' a las ' + b.start : ''}.` };
      }
      case 'create_client': {
        let id = slug(inp.name);
        if (s.clients.some((c) => c.id === id)) id = `${id}-${uid().slice(0, 4)}`;
        const used = new Set(s.clients.map((c) => c.swatch));
        const c: Client = {
          id, name: String(inp.name).trim(), kind: inp.kind ?? '', swatch: (SWATCHES.find((x) => !used.has(x)) ?? 'sand') as Swatch,
          owner: ['jenni', 'sergio', 'ambos'].includes(inp.owner) ? inp.owner : me, closedDays: [], productionDay: 1, createdAt: today,
          igUsername: inp.igUsername?.replace(/^@/, ''),
        };
        api.addClient(c, []);
        return { result: `Cliente creado: ${c.name} (id ${c.id}). Sin stories ni posts automáticos: se configuran en su ficha.`, card: { kind: 'results', items: [{ label: c.name, sub: 'Abrir ficha', go: { name: 'cliente', id: c.id } }] } };
      }
      case 'update_client': {
        const c = client(inp.clientId);
        if (!c) return { result: 'No encuentro ese cliente.' };
        const hashtags = inp.addHashtags ? [...new Set([...(c.hashtags ?? []), ...inp.addHashtags.map(tag)])] : c.hashtags;
        const ctas = inp.addCtas ? [...new Set([...(c.ctas ?? []), ...inp.addCtas])] : c.ctas;
        api.updateClient(c.id, { hashtags, ctas, canvaFeed: inp.canvaFeed ?? c.canvaFeed, canvaStories: inp.canvaStories ?? c.canvaStories, igUsername: inp.igUsername?.replace(/^@/, '') ?? c.igUsername });
        return { result: `Actualizado ${c.name}.` };
      }
      case 'remember_fact': {
        const c = client(inp.clientId);
        if (!c) return { result: 'No encuentro ese cliente.' };
        api.updateClient(c.id, { knowledge: [...(c.knowledge ?? []), String(inp.fact).slice(0, 400)] });
        return { result: `Guardado en ${c.name}.` };
      }
      case 'propose_copies':
        return { result: 'Propuestas enseñadas; el usuario elegirá.', card: { kind: 'copies', clientId: inp.clientId, options: inp.options ?? [] } };
      case 'propose_hashtags':
        return { result: 'Combinaciones enseñadas.', card: { kind: 'hashtags', clientId: inp.clientId, sets: inp.sets ?? [] } };
      case 'shoot_day': {
        if (!client(inp.clientId)) return { result: 'No encuentro esa marca.' };
        const hhmm = (x: any) => (/^\d{1,2}:\d{2}$/.test(String(x ?? '')) ? String(x).padStart(5, '0') : undefined);
        openShootDay({
          clientId: inp.clientId,
          date: /^\d{4}-\d{2}-\d{2}$/.test(inp.date ?? '') ? inp.date : today,
          time: hhmm(inp.time),
          until: hhmm(inp.until),
          location: inp.location || undefined,
        });
        return { result: 'Abierto «Hoy toca grabación»: revisan los cambios y confirman.', close: true };
      }
      case 'open_publisher':
        openPublisher({ clientId: inp.clientId, taskId: inp.taskId && s.tasks[inp.taskId] ? inp.taskId : undefined, type: inp.type, copy: inp.copy });
        return { result: 'Programador abierto.', close: true };
      case 'add_payment': {
        if (!client(inp.clientId) || !(inp.amount > 0)) return { result: 'Falta el cliente o el importe.' };
        api.upsertFinance({ id: uid(), kind: 'pago', clientId: inp.clientId, amount: inp.amount, date: inp.date ?? today, note: inp.note });
        return { result: `Cobro apuntado: ${inp.amount} € de ${client(inp.clientId)!.name}.` };
      }
      case 'set_fee': {
        if (!client(inp.clientId)) return { result: 'No encuentro ese cliente.' };
        const prev = s.finance.find((d): d is Fee => d.kind === 'tarifa' && d.clientId === inp.clientId);
        api.upsertFinance({ ...(prev ?? { id: uid(), kind: 'tarifa', clientId: inp.clientId, day: 1, active: true, frequency: 'mensual' }), amount: inp.amount, ...(inp.frequency ? { frequency: inp.frequency } : {}), ...(inp.day ? { day: inp.day } : {}) } as Fee);
        return { result: `Tarifa de ${client(inp.clientId)!.name}: ${inp.amount} €.` };
      }
      case 'add_expense': {
        const e: Expense = { id: uid(), kind: 'gasto', name: String(inp.name), amount: inp.amount, period: inp.period === 'anual' ? 'anual' : 'mensual', day: inp.day, category: inp.category, active: true };
        api.upsertFinance(e);
        return { result: `Gasto apuntado: ${e.name}.` };
      }
      case 'propose_plan': {
        const c = client(inp.clientId);
        if (!c || !/^\d{4}-\d{2}$/.test(inp.month ?? '') || !Array.isArray(inp.items)) return { result: 'Faltan la marca, el mes o las piezas.' };
        const prev = s.plans.find((p) => p.clientId === c.id && p.month === inp.month);
        const items = inp.items.map((it: any) => ({ format: it.format ?? 'Reel', concept: it.concept ?? '', pillar: it.pillar ?? '', description: it.description ?? '', how: it.how ?? '' }));
        const stories = Array.isArray(inp.stories) && inp.stories.length
          ? inp.stories.map((p: any) => ({ concept: p.concept ?? '', pillar: p.pillar ?? '', description: p.description ?? '', pieces: Array.isArray(p.pieces) ? p.pieces : [], how: p.how ?? '' }))
          : undefined;
        const draft = { items, stories, shootingIntro: inp.shootingIntro ?? '', shootingList: inp.shootingList ?? [], at: new Date().toISOString() };
        const id = prev?.id ?? `${c.id}:${inp.month}:${uid().slice(0, 4)}`;
        if (prev) api.patchPlan(prev.id, (p) => ({ ...p, count: items.length, storyCount: stories?.length ?? p.storyCount, draft }));
        else
          api.upsertPlan({
            id, clientId: c.id, month: inp.month, status: 'borrador', items: [], count: items.length, storyCount: stories?.length, draft, shootingIntro: '', shootingList: [],
            createdAt: new Date().toISOString(), createdBy: me,
          });
        return {
          result: `PDF generado (${items.length} piezas${stories ? ` y ${stories.length} packs de historias` : ''}) y guardado en el plan. Diles que lo revisen ahí: si les gusta, «Traspasar al plan de contenido»; si no, que te pidan cambios.`,
          card: { kind: 'results', items: [{ label: `PDF generado · ${c.name} · ${inp.month}`, sub: items.map((it: any, i: number) => `${i + 1}. ${it.format}: ${it.concept}`).join(' · ').slice(0, 220), go: { name: 'plan', id } }] },
        };
      }
      case 'add_idea': {
        api.addFlash(String(inp.text), [], client(inp.clientId)?.id);
        return { result: 'Idea guardada.' };
      }
    }
    return { result: `Herramienta desconocida: ${name}` };
  };

  /* ---------- Conversación ---------- */
  const send = async (raw?: string) => {
    const msg = (raw ?? text).trim();
    if (!msg || busy) return;
    setText('');
    add({ who: 'yo', text: msg });
    if (!cloudEnabled) {
      add({ who: 'ia', text: 'En la vista previa no puedo hablar con Claude. Funciona en la app real con vuestra sesión.', error: true });
      return;
    }
    const content: Block[] = [...pending.current, { type: 'text', text: msg }];
    const mark = history.current.length;
    const savedPending = pending.current;
    pending.current = [];
    history.current.push({ role: 'user', content });
    setBusy(true);
    try {
      for (let step = 0; step < 6; step++) {
        const ctx = buildContext(stateRef.current, today, route.name);
        const r = await callAssistant(history.current, ctx);
        history.current.push({ role: 'assistant', content: r.content });
        const said = r.content.filter((b): b is Extract<Block, { type: 'text' }> => b.type === 'text').map((b) => b.text).join('\n').trim();
        if (said) add({ who: 'ia', text: said });
        const uses = r.content.filter((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use');
        if (r.stop_reason === 'max_tokens') {
          // Respuesta cortada a medias: mejor decirlo que enseñar algo incompleto o quedarse callado
          history.current = history.current.slice(0, mark);
          add({ who: 'ia', text: 'Me he quedado sin espacio a mitad de la respuesta. Pídemelo por partes (por ejemplo, una marca o menos publicaciones cada vez).', error: true });
          break;
        }
        if (!uses.length) {
          if (!said) add({ who: 'ia', text: 'No me ha salido nada. ¿Me lo dices de otra forma?', error: true });
          break;
        }
        const results: Block[] = [];
        let close = false;
        for (const u of uses) {
          let out: ReturnType<typeof exec>;
          try {
            out = exec(u.name, u.input ?? {});
          } catch (e) {
            out = { result: `Error: ${(e as Error).message}` };
          }
          if (out.card) add({ who: 'ia', card: out.card });
          close ||= !!out.close;
          results.push({ type: 'tool_result', tool_use_id: u.id, content: out.result });
        }
        if (close) setTimeout(() => setOpen(false), 350);
        // Si solo eran para enseñar algo, no hace falta otra vuelta: el resultado viaja con el siguiente mensaje
        if (uses.every((u) => DISPLAY_ONLY.has(u.name))) {
          pending.current = results;
          break;
        }
        history.current.push({ role: 'user', content: results });
      }
    } catch (e) {
      add({ who: 'ia', text: (e as Error).message, error: true });
      // deja el historial como estaba antes de este mensaje
      history.current = history.current.slice(0, mark);
      pending.current = savedPending;
    } finally {
      setBusy(false);
    }
  };
  const reset = () => {
    setItems([]);
    history.current = [];
    pending.current = [];
  };

  /* ---------- Voz ---------- */
  const voice = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (listening) {
      rec.current?.stop();
      return;
    }
    if (!SR) return toast('Para dictar, toca el micrófono del teclado.');
    const r = new SR();
    r.lang = 'es-ES';
    r.interimResults = true;
    r.continuous = false;
    let final = '';
    r.onresult = (e: any) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) final += e.results[i][0].transcript;
        else interim += e.results[i][0].transcript;
      }
      setText((final + interim).trim());
    };
    r.onerror = (e: any) => {
      setListening(false);
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast('Sin permiso de micrófono. Usa el dictado del teclado.');
    };
    r.onend = () => {
      setListening(false);
      if (final.trim()) void send(final.trim());
    };
    rec.current = r;
    setListening(true);
    try {
      r.start();
    } catch {
      setListening(false);
      toast('Para dictar, toca el micrófono del teclado.');
    }
  };

  /* ---------- Render ---------- */
  const TaskBubble = ({ id }: { id: string }) => {
    const t = state.tasks[id];
    if (!t) return null;
    const c = state.clients.find((x) => x.id === t.clientId);
    const p = isBatch(t) ? itemsOf(state, t) : [];
    const done = isDone(state, t);
    return (
      <button className={`tbub sw-${c?.swatch ?? 'sand'}${done ? ' done' : ''}`} onClick={() => { openTask(t.id); }}>
        <b>{pieceTitle(state, t)}</b>
        <small>{[c?.name, kindLabel(t), t.date !== today ? fmtRelative(t.date, today) : t.time, isPiece(t) ? pieceState(t).replace('-', ' ') : p.length ? `${p.length} piezas` : ''].filter(Boolean).join(' · ')}</small>
      </button>
    );
  };

  const renderCard = (c: Card) => {
    switch (c.kind) {
      case 'copyflow':
        return <CopyFlow />;
      case 'tasks':
        return <div className="tbubs">{c.ids.map((id) => <TaskBubble key={id} id={id} />)}</div>;
      case 'focus':
        return <button className="btn sm" onClick={() => { go({ name: 'foco' }); setOpen(false); }}><Headphones />Hacerlo en modo foco</button>;
      case 'clients':
        return (
          <div className="chips-row">
            {state.clients.filter((x) => !x.archived).map((x) => (
              <button key={x.id} className={`chip-btn sw-${x.swatch}`} onClick={() => { openPublisher({ clientId: x.id, type: c.for }); setOpen(false); }}>{x.name}</button>
            ))}
          </div>
        );
      case 'results':
        return (
          <div className="tbubs">
            {c.items.map((x, i) => (
              <button key={i} className="tbub" onClick={() => { if ('task' in x.go) openTask(x.go.task); else { location.hash = href(x.go); setOpen(false); } }}>
                <b>{x.label}</b>
                {x.sub && <small>{x.sub}</small>}
              </button>
            ))}
          </div>
        );
      case 'copies':
        return (
          <div className="opts">
            {c.options.map((o, i) => {
              const full = o.cta ? `${o.text}\n\n${o.cta}` : o.text;
              return (
                <div key={i} className="opt static">
                  <small>Opción {i + 1}</small>
                  <span>{o.text}</span>
                  {o.cta && <em>{o.cta}</em>}
                  <div className="opt-act">
                    <button className="btn sm" onClick={async () => { await navigator.clipboard?.writeText(full).catch(() => undefined); toast('Copy copiado'); }}><Copy />Copiar</button>
                    <button className="btn sm" onClick={() => { openPublisher({ clientId: c.clientId, copy: full }); setOpen(false); }}><CalendarCheck />Programar</button>
                    <button className="btn sm ghost" onClick={() => void send(`Me quedo con la opción ${i + 1}. Ahora propón los hashtags.`)}><Sparkles />Hashtags</button>
                  </div>
                </div>
              );
            })}
          </div>
        );
      case 'hashtags':
        return (
          <div className="opts">
            {c.sets.map((o, i) => {
              const line = o.tags.map(tag).join(' ');
              const cl = state.clients.find((x) => x.id === c.clientId);
              return (
                <div key={i} className="opt static">
                  <small>{o.label ?? `Combinación ${i + 1}`}</small>
                  <span>{line}</span>
                  <div className="opt-act">
                    <button className="btn sm" onClick={async () => { await navigator.clipboard?.writeText(line).catch(() => undefined); toast('Hashtags copiados'); }}><Copy />Copiar</button>
                    {cl && <button className="btn sm ghost" onClick={() => { api.updateClient(cl.id, { hashtags: [...new Set([...(cl.hashtags ?? []), ...o.tags.map(tag)])] }); toast(`Guardados en ${cl.name}`); }}>Guardar en {cl.name}</button>}
                  </div>
                </div>
              );
            })}
          </div>
        );
    }
  };

  return (
    <>
      {!open && <BananoFab onOpen={() => setOpen(true)} pending={pendingCount} />}
      {open && (
        <div className="ai-panel" role="dialog" aria-label="Banano, el ayudante">
          <div className="ai-h">
            <span className="ai-logo"><BananoSvg blink={blink} size={34} /></span>
            <b>Banano</b>
            <span style={{ flex: 1 }} />
            {items.length > 0 && <button className="icon-btn ghost" aria-label="Nueva conversación" onClick={reset}><RotateCcw /></button>}
            <button className="icon-btn ghost" aria-label="Cerrar" onClick={() => setOpen(false)}><X /></button>
          </div>
          <div className="ai-list" ref={list}>
            {items.length === 0 && (
              <div className="ai-hello">
                <div className="ai-hello-banano"><BananoSvg blink={blink} size={96} /></div>
                <p>{hello} Soy Banano 🍌. Pídeme lo que sea: crear tareas, copys, hashtags, buscar algo, apuntar un cobro o añadir algo a tu rutina.</p>
              </div>
            )}
            {items.map((it) => (
              <div key={it.id} className={`ai-msg ${it.who}${it.error ? ' err' : ''}`}>
                {it.text && <div className="bubble">{it.text}</div>}
                {it.card && renderCard(it.card)}
              </div>
            ))}
            {busy && <div className="ai-msg ia"><div className="bubble"><Loader2 className="spin" /></div></div>}
          </div>
          <div className="ai-quick">
            <button className="chip-btn" onClick={() => quickPublish('STORY')}><Film />Subir story</button>
            <button className="chip-btn" onClick={() => quickPublish('REEL')}><Clapperboard />Subir reel</button>
            <button className="chip-btn" onClick={quickToday}>¿Qué tengo hoy?</button>
            <button className="chip-btn" onClick={() => { add({ who: 'yo', text: 'Copys' }); add({ who: 'ia', text: '¿De qué marca? Luego eliges cuántas publicaciones y cuántos copys de cada una.', card: { kind: 'copyflow' } }); }}><Sparkles />Copys</button>
            <button className="chip-btn" onClick={() => { go({ name: 'foco' }); setOpen(false); }}><Headphones />Modo foco</button>
            <button className="chip-btn" onClick={() => { setOpen(false); onFlash(); }}><Zap />Idea flash</button>
          </div>
          <form className="ai-in" onSubmit={(e) => { e.preventDefault(); void send(); }}>
            <button type="button" className={`icon-btn ${listening ? 'rec' : 'ghost'}`} aria-label={listening ? 'Parar' : 'Dictar'} onClick={voice}>{listening ? <MicOff /> : <Mic />}</button>
            <textarea
              rows={1} value={text} placeholder={listening ? 'Te escucho…' : 'Escribe o dicta…'} onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }}
            />
            <button className="icon-btn primary" aria-label="Enviar" disabled={!text.trim() || busy}><ArrowUp /></button>
          </form>
        </div>
      )}
    </>
  );
}

