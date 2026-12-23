import type {
  AppState, Assignee, Attachment, Client, ContentIdea, ContentPlan, FinanceDoc, FlashNote, Holiday, Meeting, Note, PersonalDoc, PostCard, PostState,
  Prep, Project, Rule, Shoot, Task, TaskStatus, ThemePref, UserId, PlanItem,
} from '../domain/types';
import { reconcileScript, ensureKeys, stampScript } from '../domain/scriptSync';
import { seedState } from '../domain/seed';
import { syncTasks } from '../domain/engine';
import { addDays, todayISO, type ISODate } from '../domain/dates';
import { isWorkday } from '../domain/engine';
import { isPiece, isUnread, itemsOf, noteTarget, notesOf, slotOf } from '../domain/selectors';
import { sorted } from './sync';
import type { Move } from '../domain/shootDay';
import type { LibraryPoem } from '../domain/poems';
import { anchorPlan, resyncPlans, syncPlanToFeed, unanchorPlan, unsyncPlan, movePlan } from '../domain/plans';

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

/** Claves fijas en las publicaciones y el guion al día con el plan (sin volver a generarlo). */
function withScript(plan: ContentPlan, prev0?: ContentPlan): ContentPlan {
  // Si el plan de antes aún no tenía claves, se las ponemos primero (así el primer cambio también llega al guion)
  let prev = prev0;
  if (prev && prev.items.some((i) => !i.key)) prev = { ...prev, items: ensureKeys(prev.items) };
  if (prev?.draft && prev.draft.items.some((i) => !i.key)) prev = { ...prev, draft: { ...prev.draft, items: ensureKeys(prev.draft.items.map((it, i) => (it.key || !prev!.items[i]?.key ? it : { ...it, key: prev!.items[i].key })) ) } };
  let p = plan;
  const items = ensureKeys(p.items, prev?.items);
  if (items !== p.items) p = { ...p, items };
  if (p.draft) {
    // El documento y el plan comparten la clave de cada posición
    const ditems = ensureKeys(p.draft.items.map((it, i) => (it.key || !p.items[i]?.key ? it : { ...it, key: p.items[i].key })), prev?.draft?.items);
    if (ditems !== p.draft.items) p = { ...p, draft: { ...p.draft, items: ditems } };
  }
  if (!p.script) return p;
  const sourceOf = (x: ContentPlan) => (x.items.some((i) => i.concept) ? x.items : x.draft?.items ?? x.items);
  let base = p.script;
  if (!base.keys && prev?.script) base = stampScript(base, sourceOf(prev));
  const script = reconcileScript(base, sourceOf(p));
  return script === p.script ? p : { ...p, script };
}

/** Antes de un cambio grande en las publicaciones (se quedan menos, o cambia más de la mitad), guarda una copia. */
function withVersion(plan: ContentPlan, prev: ContentPlan | undefined, by: UserId): ContentPlan {
  if (!prev) return plan;
  const named = (xs: PlanItem[]) => xs.filter((i) => i.concept.trim());
  const a = named(prev.items);
  if (!a.length || plan.items === prev.items) return plan;
  const b = named(plan.items);
  const changed = a.filter((x) => !b.some((y) => y.concept === x.concept && y.description === x.description)).length;
  const big = b.length < a.length || changed >= Math.max(2, Math.ceil(a.length / 2));
  if (!big) return plan;
  const last = plan.versions?.[0];
  if (last && JSON.stringify(last.items) === JSON.stringify(prev.items)) return plan;
  const why = !b.length ? 'Antes de quedarse sin publicaciones' : b.length < a.length ? `Antes de quitar ${a.length - b.length} ${a.length - b.length === 1 ? 'publicación' : 'publicaciones'}` : 'Antes de un cambio grande';
  const v = { at: new Date().toISOString(), by, why, items: prev.items, stories: prev.stories };
  return { ...plan, versions: [v, ...(plan.versions ?? prev.versions ?? [])].slice(0, 8) };
}

function putPlan(s: AppState, plan0: ContentPlan): AppState {
  const prev0 = s.plans.find((d) => d.id === plan0.id);
  const plan = withScript(withVersion(plan0, prev0, s.currentUser), prev0);
  const plans = s.plans.some((d) => d.id === plan.id) ? s.plans.map((d) => (d.id === plan.id ? plan : d)) : sorted('plans', [...s.plans, plan]);
  const next = { ...s, plans };
  if (plan.status === 'aprobado') return { ...next, posts: syncPlanToFeed(next, plan).posts };
  return s.plans.some((d) => d.id === plan.id && d.status === 'aprobado') ? { ...next, posts: unsyncPlan(s, plan.id) } : next;
}

function stateForPrep(prep: Prep, status: TaskStatus, current?: PostState): PostState {
  if (status === 'hecha') return 'Publicado';
  if (prep === 'programada') return 'Programado';
  if (prep === 'hecha') return 'Aprobado';
  if (current && ['Aprobado', 'Programado', 'Publicado'].includes(current)) return 'Planificado';
  return current ?? 'Idea';
}

function putShoot(s: AppState, sh: Shoot): AppState {
  const tid = `rodaje:${sh.id}`;
  const prev = s.tasks[tid];
  const note = [sh.until ? `${sh.time ? `${sh.time} – ` : 'Hasta las '}${sh.until}` : '', sh.location ?? ''].filter(Boolean).join(' · ');
  const task: Task = {
    ...(prev ?? { status: 'pendiente' as TaskStatus }),
    id: tid, kind: 'rodaje', action: null, title: sh.title || 'Rodaje', clientId: sh.clientId, shootId: sh.id,
    date: sh.date, time: sh.time, timeMode: sh.time ? 'a las' : undefined, assignee: sh.responsible, note: note || undefined, modified: true,
  };
  const exists = s.shoots.some((x) => x.id === sh.id);
  return { ...s, shoots: sorted('shoots', exists ? s.shoots.map((x) => (x.id === sh.id ? sh : x)) : [...s.shoots, sh]), tasks: { ...s.tasks, [tid]: task } };
}
/** Recordatorio para mandar al cliente lo que tiene que tener listo: 2 días laborables antes (o hoy, si no da tiempo). */
function withListTask(s: AppState, sh: Shoot): AppState {
  const client = s.clients.find((c) => c.id === sh.clientId);
  if (!client) return s;
  let d = sh.date;
  for (let k = 0; k < 2; ) {
    d = addDays(d, -1);
    if (isWorkday(d, s.holidays)) k++;
  }
  const today = todayISO();
  if (d < today) d = today;
  if (d > sh.date) return s;
  const id = `lista:${sh.id}`;
  const task: Task = {
    id, kind: 'otra', action: null, title: `Mandar a ${client.name} lo que tiene que tener listo`, clientId: client.id, date: d,
    assignee: sh.responsible, status: s.tasks[id]?.status ?? 'pendiente', shootId: sh.id, modified: true,
    note: `Para la grabación del ${sh.date}. Ábrela y pulsa «Preparar el mensaje».`,
  };
  return { ...s, tasks: { ...s.tasks, [id]: task } };
}

/** Cambiar de día a mano: la regla ya no la vuelve a mover. */
function applyMoves(s: AppState, moves: Move[]): AppState {
  if (!moves.length) return s;
  const tasks = { ...s.tasks };
  for (const m of moves) if (tasks[m.id]) tasks[m.id] = { ...tasks[m.id], date: m.to, modified: true };
  return { ...s, tasks };
}
/** Deshacer: vuelven a su día (solo las que siguen pendientes). */
function restoreMoved(s: AppState, moved?: { id: string; from: ISODate; modified?: boolean }[]): AppState {
  if (!moved?.length) return s;
  const tasks = { ...s.tasks };
  for (const m of moved) {
    const t = tasks[m.id];
    if (!t || t.status !== 'pendiente') continue;
    tasks[m.id] = { ...t, date: m.from, modified: m.modified || undefined };
  }
  return { ...s, tasks };
}

/** Avisos que dependen del navegador (los pone la app; en las pruebas no hay). */
export const apiHooks: { mcChange?: (p: { taskId: string; taskTitle: string; client?: string; when?: string; what: string[] }) => void } = {};

export function makeApi(set: (fn: (s: AppState) => AppState) => void, get: () => AppState) {
  const me = () => get().currentUser;
  const now = () => new Date().toISOString();

  const patchTask = (s: AppState, id: string, patch: Partial<Task>): AppState => {
    const t = s.tasks[id];
    if (!t) return s;
    return { ...s, tasks: { ...s.tasks, [id]: { ...t, ...patch } } };
  };

  /** Si ya estaba en Metricool y cambia algo que allí importa: se apunta y se avisa a los dos. */
  const MC_LABEL: Partial<Record<keyof PostCard, string>> = { copy: 'el copy', hashtagsText: 'los hashtags', media: 'las fotos o vídeos', scheduledAt: 'el día o la hora', igType: 'el tipo', fbType: 'el tipo en Facebook', networks: 'las redes', firstComment: 'el primer comentario', collaborators: 'los colaboradores', music: 'la canción', location: 'la ubicación', userTags: 'las etiquetas', altText: 'el texto alternativo', autoPublish: 'cómo se publica' };
  const trackMc = (s: AppState, cur: PostCard, next: PostCard): PostCard => {
    if (!cur.metricool?.ok || JSON.stringify(cur.metricool) !== JSON.stringify(next.metricool)) return next;
    const what = (Object.keys(MC_LABEL) as (keyof PostCard)[]).filter((k) => JSON.stringify(cur[k] ?? null) !== JSON.stringify(next[k] ?? null)).map((k) => MC_LABEL[k]!);
    if (!what.length) return next;
    const t = s.tasks[cur.id];
    apiHooks.mcChange?.({ taskId: cur.id, taskTitle: cur.title || t?.title || '', client: s.clients.find((c) => c.id === t?.clientId)?.name, when: cur.metricool.when, what });
    return { ...next, mcChanged: { at: now(), by: me(), what: [...new Set([...(cur.mcChanged?.what ?? []), ...what])] } };
  };

  const syncPost = (s: AppState, id: string): AppState => {
    const t = s.tasks[id];
    if (!t || t.kind !== 'post' || t.action !== 'subir') return s;
    const card = s.posts[id] ?? { id, state: 'Idea' as PostState };
    const state = stateForPrep(t.prep ?? 'pendiente', t.status, card.state);
    if (s.posts[id] && card.state === state) return s;
    return { ...s, posts: { ...s.posts, [id]: { ...card, state } } };
  };

  const resync = (s: AppState): AppState => resyncPlans({ ...s, tasks: syncTasks(s) });

  return {
    setUser: (u: UserId) => set((s) => ({ ...s, currentUser: u })),
    setTheme: (t: ThemePref) => set((s) => ({ ...s, theme: t })),

    /** Estado de preparación de una pieza: pendiente → hecha → programada */
    setPrep: (id: string, prep: Prep) =>
      set((s) => {
        const t = s.tasks[id];
        if (!t) return s;
        let n = patchTask(s, id, {
          prep,
          status: t.status === 'omitida' ? 'pendiente' : t.status,
          completedBy: prep === 'pendiente' ? undefined : me(),
          completedAt: prep === 'pendiente' ? undefined : now(),
        });
        return syncPost(n, id);
      }),

    setStatus: (id: string, status: TaskStatus) =>
      set((s) => {
        const done = status !== 'pendiente';
        const n = patchTask(s, id, { status, completedBy: done ? me() : undefined, completedAt: done ? now() : undefined });
        return syncPost(n, id);
      }),

    /** Marca todas las piezas de un lote */
    setBatch: (batchId: string, prep: Prep) =>
      set((s) => {
        const b = s.tasks[batchId];
        if (!b) return s;
        let n = s;
        for (const it of itemsOf(s, b)) {
          if (it.status === 'omitida' || it.status === 'hecha') continue;
          n = patchTask(n, it.id, { prep, completedBy: prep === 'pendiente' ? undefined : me(), completedAt: now() });
          n = syncPost(n, it.id);
        }
        return n;
      }),

    updateTask: (id: string, patch: Partial<Task>) =>
      set((s) => syncPost(patchTask(s, id, { ...patch, modified: true }), id)),

    moveTask: (id: string, date: ISODate) => set((s) => patchTask(s, id, { date, modified: true })),

    addTask: (t: Omit<Task, 'id' | 'status'> & { id?: string }) =>
      set((s) => {
        const id = t.id ?? uid();
        const task: Task = { status: 'pendiente', ...t, id, modified: true } as Task;
        return { ...s, tasks: { ...s.tasks, [id]: task } };
      }),

    deleteTask: (id: string) =>
      set((s) => {
        const t = s.tasks[id];
        if (!t) return s;
        const tasks = { ...s.tasks };
        const deleted = [...s.deleted];
        const drop = (x: Task) => {
          delete tasks[x.id];
          if (x.ruleId) deleted.push(x.id);
        };
        drop(t);
        if (isPiece(t) && t.kind === 'post' && tasks[`crear:${id}`]) drop(tasks[`crear:${id}`]);
        const posts = { ...s.posts };
        delete posts[id];
        return { ...s, tasks, deleted, posts, notes: s.notes.filter((n) => n.taskId !== id) };
      }),

    // Clientes y reglas
    addClient: (c: Client, rules: Rule[]) => set((s) => resync({ ...s, clients: sorted('clients', [...s.clients, c]), rules: sorted('rules', [...s.rules, ...rules]) })),
    updateClient: (id: string, patch: Partial<Client>) =>
      set((s) => {
        const n = { ...s, clients: s.clients.map((c) => (c.id === id ? { ...c, ...patch } : c)) };
        return 'closedDays' in patch || 'archived' in patch || 'owner' in patch || 'productionDay' in patch ? resync(n) : n;
      }),
    updateRule: (id: string, patch: Partial<Rule>) =>
      set((s) => resync({ ...s, rules: s.rules.map((r) => (r.id === id ? { ...r, ...patch } : r)) })),
    addRule: (r: Rule) => set((s) => resync({ ...s, rules: sorted('rules', [...s.rules, r]) })),
    removeRule: (id: string) => set((s) => resync({ ...s, rules: s.rules.filter((r) => r.id !== id) })),

    // Feed
    /** Cambia campos de la ficha sin tocar el estado de la tarea (copy, archivos, opciones…). */
    patchPost: (id: string, patch: Partial<PostCard>) =>
      set((s) => {
        const t = s.tasks[id];
        const cur: PostCard = s.posts[id] ?? { id, state: t ? stateForPrep(t.prep ?? 'pendiente', t.status, 'Idea') : 'Idea' };
        const { state: _ignored, ...rest } = patch;
        const next = trackMc(s, cur, { ...cur, ...rest, id });
        return { ...s, posts: { ...s.posts, [id]: next } };
      }),
    upsertPost: (card0: PostCard) =>
      set((s) => {
        const card = s.posts[card0.id] ? trackMc(s, s.posts[card0.id], card0) : card0;
        let n: AppState = { ...s, posts: { ...s.posts, [card.id]: card } };
        const t = s.tasks[card.id];
        if (t) {
          const prep: Prep = card.state === 'Programado' || card.state === 'Publicado' ? 'programada' : card.state === 'Aprobado' ? 'hecha' : 'pendiente';
          n = patchTask(n, card.id, {
            prep,
            status: card.state === 'Publicado' ? 'hecha' : t.status === 'hecha' ? 'pendiente' : t.status,
            assignee: card.responsible ?? t.assignee,
          });
          const crear = n.tasks[`crear:${card.id}`];
          if (crear && card.responsible) n = patchTask(n, crear.id, { assignee: card.responsible });
        }
        return n;
      }),
    swapPosts: (a: string, b: string) =>
      set((s) => {
        const A = s.posts[a] ?? { id: a, state: 'Idea' as PostState };
        const B = s.posts[b] ?? { id: b, state: 'Idea' as PostState };
        let n: AppState = { ...s, posts: { ...s.posts, [a]: { ...B, id: a }, [b]: { ...A, id: b } } };
        const ta = s.tasks[a], tb = s.tasks[b];
        if (ta && tb) {
          n = patchTask(n, a, { prep: tb.prep, status: tb.status });
          n = patchTask(n, b, { prep: ta.prep, status: ta.status });
        }
        return n;
      }),

    // Ideas de contenido
    addIdea: (clientId: string, text: string) =>
      set((s) => ({ ...s, ideas: [{ id: uid(), clientId, text, createdAt: now() }, ...s.ideas] })),
    removeIdea: (id: string) => set((s) => ({ ...s, ideas: s.ideas.filter((i) => i.id !== id) })),
    /** Crea o cambia una idea de la caja de ideas. */
    upsertIdea: (idea: ContentIdea) =>
      set((s) => ({ ...s, ideas: s.ideas.some((i) => i.id === idea.id) ? s.ideas.map((i) => (i.id === idea.id ? idea : i)) : [idea, ...s.ideas] })),
    /** Cambia varias ideas a la vez (p. ej. lo que ha analizado Banano). */
    patchIdeas: (patches: Record<string, Partial<ContentIdea>>) =>
      set((s) => ({ ...s, ideas: s.ideas.map((i) => (patches[i.id] ? { ...i, ...patches[i.id] } : i)) })),
    ideaToPost: (ideaId: string, postId: string) =>
      set((s) => {
        const idea = s.ideas.find((i) => i.id === ideaId);
        if (!idea) return s;
        const card = s.posts[postId] ?? { id: postId, state: 'Idea' as PostState };
        return {
          ...s,
          posts: { ...s.posts, [postId]: { ...card, idea: [card.idea, idea.text].filter(Boolean).join('\n'), state: card.state === 'Idea' ? 'Planificado' : card.state } },
          ideas: s.ideas.map((i) => (i.id === ideaId ? { ...i, usedIn: postId } : i)),
        };
      }),

    // Ideas Flash
    addFlash: (text: string, attachments: Attachment[], clientId?: string) =>
      set((s) => ({ ...s, flash: [{ id: uid(), text, attachments, createdAt: now(), createdBy: s.currentUser, ...(clientId ? { clientId } : {}) }, ...s.flash] })),
    updateFlash: (id: string, patch: Partial<FlashNote>) =>
      set((s) => ({ ...s, flash: s.flash.map((f) => (f.id === id ? { ...f, ...patch } : f)) })),
    removeFlash: (id: string) => set((s) => ({ ...s, flash: s.flash.filter((f) => f.id !== id) })),
    flashToTask: (id: string, date: ISODate, assignee: Assignee) =>
      set((s) => {
        const f = s.flash.find((x) => x.id === id);
        if (!f) return s;
        const tid = uid();
        const task: Task = {
          id: tid, kind: 'otra', action: null, title: f.text.split('\n')[0].slice(0, 90), note: f.text,
          clientId: f.clientId, date, assignee, status: 'pendiente', modified: true,
        };
        return { ...s, tasks: { ...s.tasks, [tid]: task }, flash: s.flash.map((x) => (x.id === id ? { ...x, archived: true, convertedTo: 'tarea' } : x)) };
      }),
    flashToIdea: (id: string, clientId: string) =>
      set((s) => {
        const f = s.flash.find((x) => x.id === id);
        if (!f) return s;
        const idea: ContentIdea = { id: uid(), clientId, text: f.text, createdAt: now() };
        return { ...s, ideas: [idea, ...s.ideas], flash: s.flash.map((x) => (x.id === id ? { ...x, clientId, archived: true, convertedTo: 'idea' } : x)) };
      }),

    // Rodajes y reuniones (crean su tarea en el calendario)
    upsertShoot: (sh: Shoot) => set((s) => putShoot(s, sh)),
    deleteShoot: (id: string) =>
      set((s) => {
        const sh = s.shoots.find((x) => x.id === id);
        const tasks = { ...restoreMoved(s, sh?.moved).tasks };
        delete tasks[`rodaje:${id}`];
        delete tasks[`lista:${id}`];
        return { ...s, shoots: s.shoots.filter((x) => x.id !== id), tasks };
      }),

    /** Biblioteca de poesía: sustituye los poemas de ese autor por los recién leídos del PDF */
    setLibrary: (author: string, poems: LibraryPoem[]) =>
      set((s) => ({ ...s, library: [...s.library.filter((p) => p.author !== author), ...poems].sort((a, b) => a.id.localeCompare(b.id)) })),
    clearLibrary: (author: string) => set((s) => ({ ...s, library: s.library.filter((p) => p.author !== author) })),

    /** «Hoy toca grabación»: guarda la grabación, libera el día y deja la producción del plan para después. */
    startShoot: (sh: Shoot, moves: Move[], pieceIds: string[]) =>
      set((s) => {
        let n = putShoot(s, { ...sh, moved: [...(sh.moved ?? []), ...moves.map((m) => ({ id: m.id, from: m.from, modified: s.tasks[m.id]?.modified }))] });
        n = applyMoves(n, moves);
        n = withListTask(n, sh);
        // Las fichas de las piezas a grabar: «Pendiente de grabación»
        const posts = { ...n.posts };
        for (const id of pieceIds) {
          const c = posts[id];
          if (c && (c.state === 'Idea' || c.state === 'Planificado')) posts[id] = { ...c, state: 'Pendiente de grabación' };
        }
        return { ...n, posts };
      }),
    /** Devuelve a su día las tareas que se movieron por la grabación. */
    undoShootMoves: (id: string) =>
      set((s) => {
        const sh = s.shoots.find((x) => x.id === id);
        if (!sh?.moved?.length) return s;
        const n = restoreMoved(s, sh.moved);
        return { ...n, shoots: n.shoots.map((x) => (x.id === id ? { ...x, moved: undefined } : x)) };
      }),
    /** «¿Qué se grabó?»: lo grabado pasa a «En producción»; lo que no, se queda «Pendiente de grabación». */
    closeShoot: (id: string, filmed: string[], pieces: { ref: string; taskId?: string }[]) =>
      set((s) => {
        const posts = { ...s.posts };
        for (const p of pieces) {
          if (!p.taskId) continue;
          const c = posts[p.taskId] ?? { id: p.taskId, state: 'Idea' as PostState };
          const early = ['Idea', 'Planificado', 'Pendiente de grabación', 'En producción'].includes(c.state);
          if (early) posts[p.taskId] = { ...c, state: filmed.includes(p.ref) ? 'En producción' : 'Pendiente de grabación' };
        }
        const tid = `rodaje:${id}`;
        const tasks = s.tasks[tid] && s.tasks[tid].status === 'pendiente' ? { ...s.tasks, [tid]: { ...s.tasks[tid], status: 'hecha' as TaskStatus, completedBy: s.currentUser, completedAt: now() } } : s.tasks;
        return { ...s, posts, tasks, shoots: s.shoots.map((x) => (x.id === id ? { ...x, status: 'cerrada' as const, filmed } : x)) };
      }),
    /** Cambia de día varias tareas a la vez (repartir lo atrasado). Devuelve cómo estaban, para deshacer. */
    moveTasks: (moves: Move[]) => {
      const before = moves.map((m) => ({ id: m.id, from: m.from, modified: get().tasks[m.id]?.modified }));
      set((s) => applyMoves(s, moves));
      return before;
    },
    restoreTasks: (prev: { id: string; from: ISODate; modified?: boolean }[]) => set((s) => restoreMoved(s, prev)),
    /** «Repartir lo que sobra»: mueve y apunta en cada tarea su día anterior (se puede deshacer desde cualquier dispositivo). */
    spreadMoves: (moves: { id: string; to: ISODate }[]) =>
      set((s) => {
        const tasks = { ...s.tasks };
        const at = now();
        for (const m of moves) {
          const t = tasks[m.id];
          if (!t || t.status !== 'pendiente') continue;
          tasks[m.id] = { ...t, date: m.to, modified: true, spread: { from: t.spread?.from ?? t.date, at, modified: t.spread ? t.spread.modified : t.modified } };
        }
        return { ...s, tasks };
      }),
    /** Deshace el último «Repartir lo que sobra»: las que siguen pendientes vuelven a su día. */
    undoSpread: () =>
      set((s) => {
        const tasks = { ...s.tasks };
        for (const t of Object.values(tasks)) {
          if (!t.spread) continue;
          const { spread, ...rest } = t;
          tasks[t.id] = t.status === 'pendiente' ? { ...rest, date: spread.from, modified: spread.modified || undefined } : rest;
        }
        return { ...s, tasks };
      }),
    upsertMeeting: (m: Meeting) =>
      set((s) => {
        const tid = `reunion:${m.id}`;
        const prev = s.tasks[tid];
        const task: Task = {
          ...(prev ?? { status: 'pendiente' as TaskStatus }),
          id: tid, kind: 'reunion', action: null, title: m.title || 'Reunión', clientId: m.clientId, meetingId: m.id,
          date: m.date, time: m.time, timeMode: m.time ? 'a las' : undefined, assignee: m.responsible, note: m.place, modified: true,
        };
        const exists = s.meetings.some((x) => x.id === m.id);
        return { ...s, meetings: sorted('meetings', exists ? s.meetings.map((x) => (x.id === m.id ? m : x)) : [...s.meetings, m]), tasks: { ...s.tasks, [tid]: task } };
      }),
    deleteMeeting: (id: string) =>
      set((s) => {
        const tasks = { ...s.tasks };
        delete tasks[`reunion:${id}`];
        return { ...s, meetings: s.meetings.filter((x) => x.id !== id), tasks };
      }),

    // Proyectos
    upsertProject: (p: Project) =>
      set((s) => {
        const exists = s.projects.some((x) => x.id === p.id);
        const n = { ...s, projects: exists ? s.projects.map((x) => (x.id === p.id ? p : x)) : sorted('projects', [...s.projects, p]) };
        return resync(n);
      }),

    // Festivos
    addHoliday: (h: Holiday) => set((s) => resync({ ...s, holidays: [...s.holidays, h].sort((a, b) => a.from.localeCompare(b.from)) })),
    removeHoliday: (id: string) => set((s) => resync({ ...s, holidays: s.holidays.filter((h) => h.id !== id) })),

    // Notas
    addNote: (task: Task, text: string): Note | null => {
      const t = noteTarget(get(), task);
      const n: Note = { id: uid(), kind: 'temporal', taskId: t.id, text, author: me(), createdAt: now(), readBy: [me()] };
      set((s) => ({ ...s, notes: [...s.notes, n] }));
      return n;
    },
    setPermanent: (task: Task, text: string) =>
      set((s) => {
        const t = noteTarget(s, task);
        const slot = slotOf(t);
        const id = `perm:${slot}`;
        const prev = s.notes.find((n) => n.id === id);
        if (!text.trim()) return prev ? { ...s, notes: s.notes.filter((n) => n.id !== id) } : s;
        const n: Note = { id, kind: 'permanente', slot, text: text.trim(), author: me(), createdAt: prev?.createdAt ?? now(), updatedAt: now(), readBy: [me()] };
        return { ...s, notes: prev ? s.notes.map((x) => (x.id === id ? n : x)) : [...s.notes, n] };
      }),
    deleteNote: (id: string) => set((s) => ({ ...s, notes: s.notes.filter((n) => n.id !== id) })),
    markNotesRead: (task: Task) =>
      set((s) => {
        const u = s.currentUser;
        const { permanent, temporal } = notesOf(s, task);
        const ids = new Set([...temporal, ...(permanent ? [permanent] : [])].filter((n) => isUnread(n, u)).map((n) => n.id));
        if (!ids.size) return s;
        return { ...s, notes: s.notes.map((n) => (ids.has(n.id) ? { ...n, readBy: [...n.readBy, u] } : n)) };
      }),

    // Journal personal
    upsertPersonal: (doc: PersonalDoc) =>
      set((s) => ({ ...s, personal: s.personal.some((d) => d.id === doc.id) ? s.personal.map((d) => (d.id === doc.id ? doc : d)) : sorted('personal', [...s.personal, doc]) })),
    removePersonal: (id: string) => set((s) => ({ ...s, personal: s.personal.filter((d) => d.id !== id) })),
    reorderBlocks: (ids: string[]) =>
      set((s) => ({
        ...s,
        personal: s.personal.map((d) => (d.kind === 'bloque' && ids.includes(d.id) && d.order !== ids.indexOf(d.id) ? { ...d, order: ids.indexOf(d.id) } : d)),
      })),

    // Planes de contenido (si está aprobado, cada cambio se refleja en el feed)
    upsertPlan: (plan: ContentPlan) => set((s) => putPlan(s, plan)),
    /** Cambia un plan a partir de su versión más reciente (para respuestas de Banano que llegan tarde). */
    patchPlan: (id: string, fn: (p: ContentPlan) => ContentPlan) =>
      set((s) => {
        const cur = s.plans.find((d) => d.id === id);
        return cur ? putPlan(s, fn(cur)) : s;
      }),
    /** Cambia el nombre, el mes o el año de un plan. Lo que ya está en el calendario no se mueve. */
    movePlan: (id: string, month: string, name?: string) =>
      set((s) => {
        const cur = s.plans.find((d) => d.id === id);
        return cur ? putPlan(s, movePlan(cur, month, name ?? cur.name)) : s;
      }),
    removePlan: (id: string) => set((s) => ({ ...s, posts: unsyncPlan(s, id), plans: s.plans.filter((d) => d.id !== id) })),
    approvePlan: (id: string) => {
      let result = { placed: 0, unplaced: 0, storiesPlaced: 0, storiesUnplaced: 0 };
      set((s) => {
        const plan = s.plans.find((p) => p.id === id);
        if (!plan) return s;
        const approved: ContentPlan = anchorPlan(s, { ...plan, status: 'aprobado', approvedAt: now() });
        const r = syncPlanToFeed(s, approved);
        result = { placed: r.placed, unplaced: r.unplaced, storiesPlaced: r.storiesPlaced, storiesUnplaced: r.storiesUnplaced };
        return { ...s, posts: r.posts, plans: s.plans.map((p) => (p.id === id ? approved : p)) };
      });
      return result;
    },
    /** Quita el plan del feed (las fichas vuelven a como estaban) y lo deja en borrador. */
    unapprovePlan: (id: string) =>
      set((s) => ({ ...s, posts: unsyncPlan(s, id), plans: s.plans.map((p) => (p.id === id ? { ...unanchorPlan(p), status: 'borrador' as const, approvedAt: undefined } : p)) })),

    // Cobros y gastos
    upsertFinance: (doc: FinanceDoc) =>
      set((s) => ({ ...s, finance: s.finance.some((d) => d.id === doc.id) ? s.finance.map((d) => (d.id === doc.id ? doc : d)) : sorted('finance', [...s.finance, doc]) })),
    removeFinance: (id: string) => set((s) => ({ ...s, finance: s.finance.filter((d) => d.id !== id) })),

    resetDemo: () => set(() => resync(seedState())),
    exportJSON: () => JSON.stringify(get(), null, 2),
  };
}

