// Planes de contenido: fechas, colores por marca y paso al feed.
import type { AppState, Client, ContentPlan, MetaAdsPlan, PlanFields, PlanItem, PostCard, StoryPack, Task } from './types';
import { monthName } from './dates';
import { customTitle } from './selectors';

/** Fecha desde la que empieza el plan: la elegida o, si no, el día 1 del mes del plan. */
export const planStart = (plan: Pick<ContentPlan, 'month' | 'startFrom'>) => plan.startFrom ?? `${plan.month}-01`;

/**
 * Cambiar un plan de mes (o de nombre) sin tocar el calendario: se guarda su «Empezar desde» de siempre,
 * así las publicaciones e historias que ya tenía colocadas se quedan exactamente donde estaban.
 */
export function movePlan(plan: ContentPlan, month: string, name?: string): ContentPlan {
  const n = name?.trim();
  if (plan.status === 'aprobado' || month === plan.month) {
    // La campaña de anuncios (si la hay) se queda con sus fechas de siempre
    const [yy, mm] = plan.month.split('-').map(Number);
    const end = `${plan.month}-${String(new Date(yy, mm, 0).getDate()).padStart(2, '0')}`;
    const ads = plan.ads && plan.status === 'aprobado' ? { ...plan.ads, from: plan.ads.from ?? planStart(plan), to: plan.ads.to ?? end } : plan.ads;
    return { ...plan, month, startFrom: planStart(plan), name: n ? n : undefined, ...(ads ? { ads } : {}) };
  }
  // Aún no está en el calendario: «Empezar desde» se va con el plan al mes nuevo (mismo día, si existe)
  const s0 = planStart(plan);
  const day = s0.slice(0, 7) === plan.month ? Number(s0.slice(8, 10)) : 1;
  const last = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
  return { ...plan, month, startFrom: `${month}-${String(Math.min(day, last)).padStart(2, '0')}`, name: n ? n : undefined };
}

export const monthUpper = (month: string) => monthName(Number(month.slice(5, 7)) - 1).toUpperCase();

const SWATCH_MAIN: Record<string, string> = {
  peach: '#b4532f', mint: '#2f6b55', butter: '#a77a1f', pink: '#a3475f', lilac: '#5b4a8a', sky: '#2f5f8a', sand: '#7a6a55',
};
/** Plantillas de las marcas (de sus PDF de plan de contenido); se pueden cambiar en Ajustes. */
const BRAND_DEFAULTS: Record<string, { main: string; palette: string[] }> = {
  sabor: { main: '#7d1917', palette: ['#e8b85f', '#7d1a1a', '#3c4e6b', '#93aec6', '#b0563f', '#8b2316'] },
  cantons: { main: '#0f0f0f', palette: ['#8b1a1a', '#0f0f0f', '#c8622b', '#6e6259', '#c9a77c'] },
  equilibri: { main: '#1b3848', palette: ['#1b3848', '#8fae9b', '#cdb48f', '#3f7b80', '#8eaac0'] },
  sultan: { main: '#9e7210', palette: ['#9e7210', '#7a2430', '#e0a83a', '#2e5e5a', '#b0563f'] },
  yokai: { main: '#2932d9', palette: ['#2932d9', '#111111', '#e04a3a', '#7d86f0', '#f1c84b', '#1c2287'] },
};
/** Marcas con logo y fotos de serie (carpeta public/plan/<marca>). */
const BRAND_ASSETS = new Set(['sabor', 'cantons', 'equilibri', 'sultan', 'yokai']);

export interface PlanImgRefs { logo?: string; parrilla?: string; rodaje1?: string; rodaje2?: string }
/** Imágenes del plan: las subidas en Ajustes o, si no hay, las de serie de la marca. */
export function planImgRefs(c: Client): PlanImgRefs {
  const base = BRAND_ASSETS.has(c.id) ? `/plan/${c.id}/` : '';
  return {
    logo: c.planLogo ?? (base ? base + 'logo.png' : undefined),
    parrilla: c.planPhotos?.parrilla ?? (base ? base + 'parrilla.jpg' : undefined),
    rodaje1: c.planPhotos?.rodaje1 ?? (base ? base + 'rodaje1.jpg' : undefined),
    rodaje2: c.planPhotos?.rodaje2 ?? (base ? base + 'rodaje2.jpg' : undefined),
  };
}

function mix(hex: string, to: string, k: number) {
  const a = hex.replace('#', '');
  const b = to.replace('#', '');
  const c = [0, 2, 4].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k));
  return '#' + c.map((x) => x.toString(16).padStart(2, '0')).join('');
}

export function planMain(c: Client): string {
  return c.planColor || BRAND_DEFAULTS[c.id]?.main || SWATCH_MAIN[c.swatch] || '#7d1a1a';
}
export function planPalette(c: Client): string[] {
  if (c.planPalette?.length) return c.planPalette;
  if (BRAND_DEFAULTS[c.id]) return BRAND_DEFAULTS[c.id].palette;
  const m = planMain(c);
  return [m, '#d9a441', mix(m, '#000000', 0.3), '#3c4e6b', mix(m, '#ffffff', 0.35)];
}

/** Color por defecto de la pieza n (1 = abajo a la derecha), sin repetir con sus vecinas. */
export function defaultColor(c: Client, n: number, total: number): string {
  const p = planPalette(c);
  const cols = 3;
  const pos = total - n; // 0 = arriba a la izquierda
  const r = Math.floor(pos / cols);
  const col = pos % cols;
  return p[(r * 2 + col) % p.length];
}
export const itemColor = (c: Client, it: PlanItem, n: number, total: number) => it.color || defaultColor(c, n, total);
/** Color de un pack de historias (cuadrícula de 4 columnas, de izquierda a derecha). */
export function packColor(c: Client, p: { color?: string }, n: number): string {
  if (p.color) return p.color;
  const pal = planPalette(c);
  const i = n - 1;
  return pal[(Math.floor(i / 4) * 3 + (i % 4)) % pal.length];
}
/**
 * Título del plan para piezas de planes aún sin exportar (para la lista: «Tajine de cerca» en vez del nombre de la regla).
 * Se calcula una vez por estado (caché).
 */
const pendingCache = new WeakMap<object, Map<string, string>>();
export function pendingPlanTitles(state: AppState): Map<string, string> {
  const key = state.plans as object;
  const hit = pendingCache.get(key);
  if (hit && (hit as any).__tasks === state.tasks) return hit;
  const out = new Map<string, string>();
  for (const plan of state.plans) {
    if (plan.status === 'aprobado') continue;
    planAssignment(state, plan, 'post').forEach((t, i) => t && plan.items[i]?.concept && !out.has(t.id) && out.set(t.id, plan.items[i].concept));
    if (plan.stories?.length) planAssignment(state, plan, 'story').forEach((t, i) => t && plan.stories![i]?.concept && !out.has(t.id) && out.set(t.id, plan.stories![i].concept));
  }
  (out as any).__tasks = state.tasks;
  pendingCache.set(key, out);
  return out;
}

/** Los packs antiguos tenían historias de «Texto»: ahora son «Foto» (las fotos llevan texto o no). */
export function migrateStoryKinds(plans: ContentPlan[]): ContentPlan[] {
  const fix = (packs?: StoryPack[]) => packs?.some((p) => p.pieces?.some((x) => (x.kind as string) === 'Texto'))
    ? packs.map((p) => ({ ...p, pieces: (p.pieces ?? []).map((x) => ((x.kind as string) === 'Texto' ? { ...x, kind: 'Foto' as const } : x)) }))
    : packs;
  return plans.map((p) => {
    const stories = fix(p.stories);
    const dstories = fix(p.draft?.stories);
    if (stories === p.stories && dstories === p.draft?.stories) return p;
    return { ...p, ...(p.stories ? { stories } : {}), ...(p.draft ? { draft: { ...p.draft, stories: dstories } } : {}) };
  });
}

/** «2 vídeos + 1 foto» */
export function packSummary(pieces: { kind: string }[]): string {
  const order = ['Vídeo', 'Foto', 'Encuesta'];
  const plural: Record<string, string> = { Vídeo: 'vídeos', Foto: 'fotos', Encuesta: 'encuestas' };
  const n = new Map<string, number>();
  pieces.forEach((p) => { const k = p.kind === 'Texto' ? 'Foto' : p.kind; n.set(k, (n.get(k) ?? 0) + 1); });
  return order.filter((k) => n.get(k)).map((k) => `${n.get(k)} ${n.get(k) === 1 ? k.toLowerCase() : plural[k]}`).join(' + ');
}

/** ¿El texto de este color se lee bien sobre blanco? Si no, se oscurece un poco. */
export function readable(hex: string): string {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.62 ? mix(hex, '#000000', 0.3) : hex;
}

const FIELDS = ['title', 'format', 'pillar', 'idea'] as const;

/** Posts de la marca desde el inicio del plan (sin límite de mes: el plan ocupa los N siguientes). */
export function planSlotsAll(state: AppState, plan: ContentPlan, kind: 'post' | 'story' = 'post'): Task[] {
  const from = planStart(plan);
  const list: { slot?: string; anchor?: string }[] = kind === 'post' ? plan.items : plan.stories ?? [];
  const manual = new Set(list.map((i) => i.slot ?? i.anchor).filter(Boolean) as string[]);
  return Object.values(state.tasks)
    .filter((t) => t.clientId === plan.clientId && t.kind === kind && t.action === 'subir' && t.status !== 'omitida' && (t.date >= from || manual.has(t.id)))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
    .slice(0, list.length + 10);
}

/**
 * Qué post (o historia) del calendario le toca a cada pieza: primero las elegidas a mano;
 * el resto, por orden, en los huecos libres desde «Empezar desde».
 * Nunca usa uno que ya tenga otro plan.
 */
export function planAssignment(state: AppState, plan: ContentPlan, kind: 'post' | 'story' = 'post'): (Task | undefined)[] {
  const list: { slot?: string; anchor?: string }[] = kind === 'post' ? plan.items : plan.stories ?? [];
  const all = planSlotsAll(state, plan, kind);
  const takenByOther = (t: Task) => {
    const fp = state.posts[t.id]?.fromPlan;
    return !!fp && fp.planId !== plan.id;
  };
  const free = all.filter((t) => !takenByOther(t));
  const used = new Set<string>();
  // Primero las elegidas a mano y las ancladas al aprobar (su post de siempre, aunque cambien los de alrededor)
  const out: (Task | undefined)[] = list.map((it) => {
    const want = it.slot ?? it.anchor;
    const t = want ? free.find((x) => x.id === want) : undefined;
    if (t && !used.has(t.id)) {
      used.add(t.id);
      return t;
    }
    return undefined;
  });
  const queue = free.filter((t) => t.date >= planStart(plan) && !used.has(t.id));
  return out.map((t, i) => {
    if (t || list[i].slot) return t; // elegida a mano (si ya no existe, se queda sin colocar); una anclada cuyo post ya no está busca otro hueco
    const next = queue.shift();
    if (next) used.add(next.id);
    return next;
  });
}

const WD = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
/** «Lun 4» para una fecha ISO. */
export const dayLabel = (iso: string) => `${WD[new Date(iso + 'T12:00:00').getDay()]} ${Number(iso.slice(8, 10))}`;

/** El plan con el día de cada pack (según las historias del calendario que le tocan), para el PDF. */
export function withDays(state: AppState, plan: ContentPlan): ContentPlan {
  if (!plan.stories?.length) return plan;
  const a = planAssignment(state, plan, 'story');
  return { ...plan, stories: plan.stories.map((p, i) => ({ ...p, day: a[i] ? dayLabel(a[i]!.date) : p.day })) };
}

const stepsOf = (how?: string) => (how ?? '').split(/\n+/).map((x) => x.replace(/^\s*(\d+[.)]|[-•])\s*/, '').trim()).filter(Boolean);

const fieldsOf = (it: PlanItem): PlanFields => {
  const st = stepsOf(it.how);
  return {
    title: it.concept,
    format: it.format === 'Reel' ? 'Reel' : it.format === 'Estático' ? 'Estático' : 'Carrusel',
    pillar: it.pillar,
    idea: st.length ? `${it.description}\n\nCómo lo haremos:\n${st.map((x, i) => `${i + 1}. ${x}`).join('\n')}` : it.description,
  };
};
const packFields = (p: StoryPack): PlanFields => {
  const st = stepsOf(p.how);
  return {
    title: p.concept,
    format: '',
    pillar: p.pillar,
    idea: [
      p.description,
      p.pieces.length ? `Historias (${packSummary(p.pieces)}):\n${p.pieces.map((x, i) => `${i + 1}. ${x.kind}: ${x.desc}`).join('\n')}` : '',
      st.length ? `Cómo lo haremos:\n${st.map((x, i) => `${i + 1}. ${x}`).join('\n')}` : '',
    ].filter(Boolean).join('\n\n'),
  };
};

/** Quita de una ficha lo que escribió el plan, sin tocar lo que se haya cambiado a mano después. */
function restore(card: PostCard): PostCard {
  const fp = card.fromPlan;
  if (!fp) return card;
  const out: PostCard = { ...card };
  for (const f of FIELDS) if ((card[f] ?? '') === (fp.wrote[f] ?? '')) (out as any)[f] = fp.prev[f];
  delete out.fromPlan;
  return out;
}

/**
 * Lleva el plan al feed (idempotente): rellena las fichas asignadas, actualiza las que cambian
 * y devuelve a su estado anterior las que ya no le tocan. Lo editado a mano en la ficha se respeta.
 */
export function syncPlanToFeed(state: AppState, plan: ContentPlan): { posts: Record<string, PostCard>; placed: number; unplaced: number; storiesPlaced: number; storiesUnplaced: number } {
  const posts = { ...state.posts };
  const on = plan.status === 'aprobado';
  const assign = on ? planAssignment(state, plan) : [];
  const sAssign = on ? planAssignment(state, plan, 'story') : [];
  const target = new Map<string, { i: number; story: boolean }>();
  assign.forEach((t, i) => t && target.set(t.id, { i, story: false }));
  sAssign.forEach((t, i) => t && target.set(t.id, { i, story: true }));
  // 1) soltar las fichas de este plan que ya no le tocan
  for (const [id, card] of Object.entries(posts)) {
    if (card.fromPlan?.planId === plan.id && !target.has(id)) posts[id] = restore(card);
  }
  // 2) escribir las que sí
  for (const [id, { i, story }] of target) {
    const cur = posts[id] ?? { id, state: 'Idea' as const };
    const want = story ? packFields(plan.stories![i]) : fieldsOf(plan.items[i]);
    const fp = cur.fromPlan?.planId === plan.id ? cur.fromPlan : undefined;
    const prev: PlanFields = fp ? fp.prev : { title: cur.title, format: cur.format, pillar: cur.pillar, idea: cur.idea };
    const next: PostCard = { ...cur };
    for (const f of FIELDS) {
      const manual = fp && (cur[f] ?? '') !== (fp.wrote[f] ?? ''); // cambiado a mano en la ficha
      if (!manual) (next as any)[f] = want[f];
    }
    next.fromPlan = { planId: plan.id, idx: i, prev, wrote: want, ...(story ? { story: true } : {}) };
    // Sin cambios reales: conservar el mismo objeto (así no se reenvía a la nube)
    const same = FIELDS.every((f) => (next[f] ?? '') === (cur[f] ?? '')) && JSON.stringify(next.fromPlan) === JSON.stringify(cur.fromPlan);
    posts[id] = same ? cur : next;
  }
  const placed = assign.filter(Boolean).length;
  const sPlaced = sAssign.filter(Boolean).length;
  return { posts, placed, unplaced: plan.items.length - placed, storiesPlaced: sPlaced, storiesUnplaced: (plan.stories?.length ?? 0) - sPlaced };
}

/** Deshace todo lo que el plan escribió en el feed. */
export function unsyncPlan(state: AppState, planId: string): Record<string, PostCard> {
  const posts = { ...state.posts };
  for (const [id, card] of Object.entries(posts)) if (card.fromPlan?.planId === planId) posts[id] = restore(card);
  return posts;
}

/** Nombre que se ve en la tarea: «Reel · Soplamos las velas» si la ficha tiene título. */
export function pieceTitle(state: AppState, t: Task): string {
  const custom = customTitle(t);
  if (custom) return custom;
  const card = t.kind === 'post' || t.kind === 'story' ? state.posts[t.id] : undefined;
  if (card?.title) return t.kind === 'story' ? `Historia · ${card.title}` : `${card.format || 'Post'} · ${card.title}`;
  return t.title;
}

/** Pega cada pieza colocada a su post (salvo las elegidas a mano). Devuelve el mismo plan si no cambia nada. */
export function anchorPlan(state: AppState, plan: ContentPlan): ContentPlan {
  if (plan.status !== 'aprobado') return plan;
  const a = planAssignment(state, plan);
  const sa = plan.stories?.length ? planAssignment(state, plan, 'story') : [];
  let changed = false;
  const fix = <X extends { slot?: string; anchor?: string }>(it: X, t?: Task): X => {
    if (it.slot || !t || it.anchor === t.id) return it;
    changed = true;
    return { ...it, anchor: t.id };
  };
  const items = plan.items.map((it, i) => fix(it, a[i]));
  const stories = plan.stories?.map((p, i) => fix(p, sa[i]));
  return changed ? { ...plan, items, stories } : plan;
}
/** Quita los anclajes (al sacar el plan del calendario). */
export const unanchorPlan = (plan: ContentPlan): ContentPlan => ({
  ...plan,
  items: plan.items.map(({ anchor: _a, ...it }) => it),
  stories: plan.stories?.map(({ anchor: _a, ...p }) => p),
});

/** Vuelve a colocar los planes aprobados (p. ej. cuando el calendario ya tiene posts nuevos) y ancla lo que se coloca. */
export function resyncPlans(state: AppState): AppState {
  let s = state;
  for (const p0 of state.plans) {
    if (p0.status !== 'aprobado') continue;
    const p = anchorPlan(s, p0);
    if (p !== p0) s = { ...s, plans: s.plans.map((x) => (x.id === p.id ? p : x)) };
    const posts = syncPlanToFeed(s, p).posts;
    const changed = Object.keys(posts).some((k) => posts[k] !== s.posts[k]) || Object.keys(s.posts).length !== Object.keys(posts).length;
    if (changed) s = { ...s, posts };
  }
  return s;
}

/** El documento generado visto como un plan (para la vista previa y el PDF). */
export function draftAsPlan(plan: ContentPlan): ContentPlan {
  const d = plan.draft;
  if (!d) return plan;
  return { ...plan, items: d.items, stories: d.stories, shootingIntro: d.shootingIntro, shootingList: d.shootingList.filter((x) => x.trim()) };
}

/** Copia el documento al plan de contenido editable (conserva colores y fechas elegidas por posición). */
export function transferDraft(plan: ContentPlan, at = new Date().toISOString()): ContentPlan {
  const d = plan.draft;
  if (!d) return plan;
  return {
    ...plan,
    items: d.items.map((it, i) => ({ ...it, color: it.color ?? plan.items[i]?.color, slot: plan.items[i]?.slot })),
    stories: d.stories?.length ? d.stories.map((p, i) => ({ ...p, color: p.color ?? plan.stories?.[i]?.color, slot: plan.stories?.[i]?.slot })) : undefined,
    shootingIntro: d.shootingIntro,
    shootingList: [...d.shootingList],
    draft: { ...d, transferredAt: at },
  };
}

/** Texto para Banano con todo lo elegido. */
export function adsBrief(ads: MetaAdsPlan): string {
  return [
    ads.count ? `${ads.count} anuncio${ads.count > 1 ? 's' : ''}` : '',
    ads.objective ? `objetivo: ${ads.objective}` : '',
    ads.budget ? `presupuesto: ${ads.budget}` : '',
    ads.from || ads.to ? `fechas: ${ads.from ?? '?'} → ${ads.to ?? '?'}` : '',
    ads.audience ? `público: ${ads.audience}` : '',
    ads.promote ? `se promociona: ${ads.promote}` : '',
    ads.notes ? `notas del cliente: ${ads.notes}` : '',
  ].filter(Boolean).join(' · ');
}
