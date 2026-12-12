// Pegar un plan hecho fuera (en una conversación con Claude): un bloque JSON «sunshinePlan».
// Se crea como propuesta (igual que si lo hubiera hecho Banano): se revisa, se edita y se pasa al plan.
import type { Client, ContentPlan, MetaAdsPlan, PlanItem, PlanLabel, StoryPack, StoryPiece } from './types';

export interface ImportedPlan {
  clientId?: string;
  month?: string;
  label?: PlanLabel;
  posts: boolean;
  stories: boolean;
  perWeek?: number;
  startFrom?: string;
  ads?: MetaAdsPlan;
  prompt?: string;
  items: PlanItem[];
  packs: StoryPack[];
  shootingIntro: string;
  shootingList: string[];
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
const lines = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean).join('\n') : str(v));

function format(v: unknown): PlanItem['format'] {
  const n = norm(str(v));
  if (n.includes('mixto')) return 'Carrusel mixto';
  if (n.includes('carru')) return 'Carrusel';
  if (n.includes('estat') || n.includes('foto') || n.includes('imagen') || n.includes('post')) return 'Estático';
  return 'Reel';
}
function pieceKind(v: unknown): StoryPiece['kind'] {
  const n = norm(str(v));
  if (n.includes('encuesta') || n.includes('pregunta') || n.includes('quiz')) return 'Encuesta';
  if (n.includes('texto')) return 'Texto';
  if (n.includes('foto') || n.includes('imagen')) return 'Foto';
  return 'Vídeo';
}
function label(v: unknown): PlanLabel | undefined {
  const n = norm(str(v));
  if (!n) return undefined;
  if (n.includes('campa')) return 'Campaña';
  if (n.includes('expres') || n.includes('expre')) return 'Rodaje exprés';
  return 'Rodaje mensual';
}

/** Saca el primer objeto JSON del texto (aunque venga con explicaciones o dentro de ```json). */
function firstJson(text: string): any {
  const t = text.replace(/```(?:json)?/gi, '');
  const a = t.indexOf('{');
  if (a < 0) throw new Error('No encuentro el plan: pegad el bloque que empieza por «{» y termina por «}».');
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = a; i < t.length; i++) {
    const ch = t[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) {
      try {
        return JSON.parse(t.slice(a, i + 1));
      } catch {
        throw new Error('El bloque del plan está incompleto o mal copiado. Copiadlo entero otra vez.');
      }
    }
  }
  throw new Error('El bloque del plan está cortado: falta el final («}»). Copiadlo entero.');
}

export function parsePlanImport(text: string, clients: Pick<Client, 'id' | 'name'>[]): ImportedPlan {
  const raw = firstJson(text);
  const j = raw.sunshinePlan && typeof raw.sunshinePlan === 'object' ? raw.sunshinePlan : raw;
  const brand = norm(str(j.brand ?? j.marca ?? j.clientId));
  const client = brand ? clients.find((c) => norm(c.id) === brand || norm(c.name) === brand) ?? clients.find((c) => norm(c.name).includes(brand) || brand.includes(norm(c.name))) : undefined;
  const month = /^\d{4}-\d{2}$/.test(str(j.month ?? j.mes)) ? str(j.month ?? j.mes) : undefined;
  const inc = (Array.isArray(j.includes ?? j.incluye) ? (j.includes ?? j.incluye) : []).map((x: unknown) => norm(str(x)));
  const items: PlanItem[] = (Array.isArray(j.items ?? j.posts ?? j.publicaciones) ? (j.items ?? j.posts ?? j.publicaciones) : [])
    .map((x: any) => ({
      format: format(x.format ?? x.formato),
      concept: str(x.concept ?? x.titulo ?? x.title).slice(0, 80),
      pillar: str(x.pillar ?? x.pilar),
      description: str(x.description ?? x.descripcion ?? x.idea),
      how: lines(x.how ?? x.como ?? x.pasos) || undefined,
    }))
    .filter((x: PlanItem) => x.concept || x.description)
    .slice(0, 31);
  const packs: StoryPack[] = (Array.isArray(j.stories ?? j.historias ?? j.packs) ? (j.stories ?? j.historias ?? j.packs) : [])
    .map((x: any) => ({
      concept: str(x.concept ?? x.titulo ?? x.title).slice(0, 60),
      pillar: str(x.pillar ?? x.pilar),
      description: str(x.description ?? x.descripcion),
      pieces: (Array.isArray(x.pieces ?? x.historias) ? (x.pieces ?? x.historias) : [])
        .map((p: any) => (typeof p === 'string' ? { kind: pieceKind(p), desc: p } : { kind: pieceKind(p.kind ?? p.tipo), desc: str(p.desc ?? p.descripcion ?? p.text) }))
        .filter((p: StoryPiece) => p.desc)
        .slice(0, 5),
      how: lines(x.how ?? x.como) || undefined,
    }))
    .filter((x: StoryPack) => x.concept || x.pieces.length)
    .slice(0, 40);
  const a = j.ads ?? j.metaAds ?? j.meta_ads;
  const ads: MetaAdsPlan | undefined = a && typeof a === 'object'
    ? {
        count: Math.max(1, Math.min(12, Number(a.count ?? a.anuncios) || 1)),
        budget: str(a.budget ?? a.presupuesto) || undefined,
        from: /^\d{4}-\d{2}-\d{2}$/.test(str(a.from ?? a.desde)) ? str(a.from ?? a.desde) : undefined,
        to: /^\d{4}-\d{2}-\d{2}$/.test(str(a.to ?? a.hasta)) ? str(a.to ?? a.hasta) : undefined,
        objective: str(a.objective ?? a.objetivo) || undefined,
        audience: str(a.audience ?? a.publico) || undefined,
        promote: str(a.promote ?? a.promocionar) || undefined,
        notes: str(a.notes ?? a.notas) || undefined,
      }
    : inc.some((x: string) => x.includes('meta') || x.includes('ads')) ? { count: 1 } : undefined;
  if (!items.length && !packs.length && !ads) throw new Error('El plan no trae publicaciones ni historias.');
  const posts = inc.length ? inc.some((x: string) => x.includes('post') || x.includes('feed') || x.includes('publica')) || items.length > 0 : items.length > 0;
  const stories = inc.length ? inc.some((x: string) => x.includes('histor') || x.includes('stor')) || packs.length > 0 : packs.length > 0;
  return {
    clientId: client?.id,
    month,
    label: label(j.label ?? j.tipo ?? j.type),
    posts: posts || (!stories && !ads),
    stories,
    perWeek: Number(j.perWeek ?? j.packsPorSemana) || undefined,
    startFrom: /^\d{4}-\d{2}-\d{2}$/.test(str(j.startFrom ?? j.desde)) ? str(j.startFrom ?? j.desde) : undefined,
    ads,
    prompt: str(j.prompt ?? j.pistas) || undefined,
    items,
    packs,
    shootingIntro: lines(j.shootingIntro ?? j.necesidades),
    shootingList: (Array.isArray(j.shootingList ?? j.lista) ? (j.shootingList ?? j.lista) : []).map(str).filter(Boolean),
  };
}

/** El plan listo para guardar: la propuesta va en «draft» para revisarla antes de usarla. */
export function importedToPlan(im: ImportedPlan, base: Pick<ContentPlan, 'id' | 'clientId' | 'month' | 'createdAt' | 'createdBy' | 'startFrom'> & Partial<ContentPlan>): ContentPlan {
  const kind = im.posts ? (im.stories ? 'posts+historias' : 'posts') : im.stories ? 'historias' : 'ads';
  return {
    status: 'borrador',
    items: [],
    shootingIntro: '',
    shootingList: [],
    ...base,
    label: im.label ?? base.label ?? 'Rodaje mensual',
    kind,
    count: kind === 'ads' ? im.ads?.count || im.items.length || 3 : im.items.length,
    storyPerWeek: im.stories ? im.perWeek ?? base.storyPerWeek ?? 3 : undefined,
    storyCount: im.packs.length || undefined,
    ads: im.ads ?? base.ads,
    hints: im.prompt ?? base.hints,
    draft: { items: im.items, stories: im.packs.length ? im.packs : undefined, shootingIntro: im.shootingIntro, shootingList: im.shootingList, at: new Date().toISOString() },
  } as ContentPlan;
}
