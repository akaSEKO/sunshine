// Qué lleva un plan: tipo (Rodaje mensual / Campaña / Rodaje exprés), qué incluye (posts, historias y/o Meta Ads,
// cualquier combinación), cuántas publicaciones y packs de historias (cualquier número) y la campaña de Meta Ads.
import type { ContentPlan, MetaAdsPlan, PlanItem, PlanKind, PlanLabel } from '../domain/types';
import type { ReactNode } from 'react';
import { Field } from './ui';
export { adsBrief } from '../domain/plans';

export const PLAN_LABELS: PlanLabel[] = ['Rodaje mensual', 'Campaña', 'Rodaje exprés'];
const LABEL_INFO: Record<PlanLabel, { e: string; d: string }> = {
  'Rodaje mensual': { e: '📅', d: 'El plan de todo el mes' },
  Campaña: { e: '🎯', d: 'Todo gira en torno a una fecha o una oferta' },
  'Rodaje exprés': { e: '⚡', d: 'Pocas piezas, una sesión corta' },
};
const OBJECTIVES = ['Mensajes', 'Tráfico', 'Reconocimiento', 'Interacción', 'Llamadas / reservas', 'Seguidores'];

export interface SetupVal {
  label: PlanLabel;
  /** Qué incluye: se pueden elegir una, dos o las tres */
  posts: boolean;
  stories: boolean;
  /** Campaña de Meta Ads (si está, el plan la incluye) */
  ads?: MetaAdsPlan;
  count: number;
  perWeek: number;
}

/** Semanas que cubre el plan (desde el día de inicio hasta fin de mes). */
export function planWeeks(month: string, start?: string): number {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  const from = start && start.startsWith(month) ? Number(start.slice(8, 10)) : 1;
  return Math.max(1, Math.round((last - from + 1) / 7));
}

export function setupOf(p: Partial<ContentPlan>): SetupVal {
  const sc = p.storyCount ?? 0;
  const kind: PlanKind = p.kind ?? (sc > 0 ? 'posts+historias' : 'posts');
  return {
    label: p.label ?? 'Rodaje mensual',
    posts: kind === 'posts' || kind === 'posts+historias',
    stories: kind === 'posts+historias' || kind === 'historias',
    ads: kind === 'ads' ? { count: 3, ...p.ads } : p.ads,
    count: (kind === 'ads' || kind === 'historias' ? 0 : p.count) || p.items?.length || 9,
    perWeek: p.storyPerWeek ?? (sc ? Math.max(1, Math.round(sc / 4)) : 3),
  };
}

export const kindOf = (v: Pick<SetupVal, 'posts' | 'stories'>): PlanKind => (v.posts ? (v.stories ? 'posts+historias' : 'posts') : v.stories ? 'historias' : 'ads');

/** Lo que se guarda en el plan a partir de lo elegido. */
export function setupPatch(v: SetupVal, weeks: number): Partial<ContentPlan> {
  const kind = kindOf(v);
  const ads = kind === 'ads' ? { count: 3, ...v.ads } : v.ads;
  return {
    label: v.label,
    kind,
    count: kind === 'ads' ? ads?.count || 3 : v.posts ? v.count : 0,
    storyPerWeek: v.stories ? v.perWeek : undefined,
    storyCount: v.stories ? v.perWeek * weeks : undefined,
    ads,
  };
}

/** Texto corto para cabeceras: «Rodaje exprés · 6 publicaciones · 2 packs/semana · Meta Ads». */
export function setupSummary(p: ContentPlan, posts: number, packs: number): string {
  const kind = p.kind ?? (packs ? 'posts+historias' : 'posts');
  const parts: string[] = [];
  if (p.label) parts.push(p.label);
  if (kind === 'ads') parts.push(`${posts || p.ads?.count || 3} anuncios de Meta Ads`);
  else {
    if (kind !== 'historias') parts.push(`${posts} ${posts === 1 ? 'publicación' : 'publicaciones'}`);
    if (packs) parts.push(`${packs} ${packs === 1 ? 'pack' : 'packs'} de historias`);
    if (p.ads) parts.push('Meta Ads');
  }
  return parts.join(' · ');
}

/** Elegir con números grandes, y «Otro» para poner cualquier cantidad. */
function Count({ value, presets, max, onChange, label }: { value: number; presets: number[]; max: number; onChange: (n: number) => void; label: string }) {
  const other = !presets.includes(value);
  return (
    <div className="psu-nums" role="group" aria-label={label}>
      {presets.map((n) => <button key={n} type="button" aria-pressed={!other && value === n} onClick={() => onChange(n)}>{n}</button>)}
      <button type="button" className="other" aria-pressed={other} onClick={() => !other && onChange(presets[presets.length - 1] + 1)}>Otro</button>
      {other && <input className="input psu-n" type="number" min={1} max={max} inputMode="numeric" autoFocus value={value} onChange={(e) => onChange(Math.max(1, Math.min(max, Number(e.target.value) || 1)))} aria-label={label} />}
    </div>
  );
}

/** Tipo de plan + qué incluye (posts, historias, Meta Ads: una, dos o las tres) + cuántas. */
export function PlanSetup({ value, onChange, weeks, numbered = 0 }: { value: SetupVal; onChange: (v: SetupVal) => void; weeks: number; numbered?: number }) {
  const set = (p: Partial<SetupVal>) => onChange({ ...value, ...p });
  const n = (k: number) => (numbered ? numbered + k : 0);
  const toggle = (k: 'posts' | 'stories' | 'ads') => {
    const next = { posts: value.posts, stories: value.stories, ads: !!value.ads, [k]: !(k === 'ads' ? !!value.ads : value[k]) };
    if (!next.posts && !next.stories && !next.ads) return; // siempre al menos una
    set({ posts: next.posts, stories: next.stories, ads: next.ads ? value.ads ?? { count: next.posts || next.stories ? 1 : 3 } : undefined });
  };
  const inc = [
    { k: 'posts' as const, on: value.posts, e: '🖼️', l: 'Posts', d: 'Reels y carruseles del feed' },
    { k: 'stories' as const, on: value.stories, e: '📱', l: 'Historias', d: 'Packs de historias elaboradas' },
    { k: 'ads' as const, on: !!value.ads, e: '📣', l: 'Meta Ads', d: 'Anuncios con presupuesto' },
  ];
  return (
    <div className="psu">
      <Step n={n(0)} title="Tipo de plan">
        <div className="psu-cards">
          {PLAN_LABELS.map((l) => (
            <button key={l} type="button" className="psu-card" aria-pressed={value.label === l} onClick={() => set({ label: l })}>
              <span className="e">{LABEL_INFO[l].e}</span><b>{l}</b><small>{LABEL_INFO[l].d}</small>
            </button>
          ))}
        </div>
      </Step>
      <Step n={n(1)} title="Qué incluye" sub="Elegid uno, dos o los tres">
        <div className="psu-cards">
          {inc.map((x) => (
            <button key={x.k} type="button" className="psu-card check" aria-pressed={x.on} onClick={() => toggle(x.k)}>
              <span className="tick">{x.on ? '✓' : ''}</span>
              <span className="e">{x.e}</span><b>{x.l}</b><small>{x.d}</small>
            </button>
          ))}
        </div>
      </Step>
      <Step n={n(2)} title="Cuántas">
        <div className="psu-qty">
          {value.posts && (
            <Field label="Publicaciones del feed">
              <Count value={value.count} presets={[3, 6, 9, 12]} max={31} onChange={(c) => set({ count: c })} label="Número de publicaciones" />
            </Field>
          )}
          {value.stories && (
            <Field label="Packs de historias por semana">
              <Count value={value.perWeek} presets={[1, 2, 3, 4, 5]} max={14} onChange={(c) => set({ perWeek: c })} label="Packs de historias por semana" />
              <span className="muted psu-hint">≈ {value.perWeek * weeks} packs en el plan · cada pack, de 1 a 4 historias</span>
            </Field>
          )}
          {value.stories && <p className="muted psu-hint">Las historias sencillas de cada día (como las de Sabor a Colombia) no hacen falta aquí: salen solas de las tareas de cada día.</p>}
          {value.ads && (
            <Field label="Meta Ads">
              <AdsFields ads={value.ads} onChange={(a) => set({ ads: a })} />
            </Field>
          )}
        </div>
      </Step>
    </div>
  );
}

function Step({ n, title, sub, children }: { n: number; title: string; sub?: string; children: ReactNode }) {
  return (
    <section className="psu-step">
      <div className="psu-step-h">
        {n > 0 && <span className="psu-step-n">{n}</span>}
        <div><h3>{title}</h3>{sub && <p>{sub}</p>}</div>
      </div>
      {children}
    </section>
  );
}

export { Step as SetupStep };

export function AdsFields({ ads, onChange, items }: { ads: MetaAdsPlan; onChange: (a: MetaAdsPlan) => void; items?: PlanItem[] }) {
  const set = (p: Partial<MetaAdsPlan>) => onChange({ ...ads, ...p });
  const txt = (v: string) => v.trim() ? v : undefined;
  return (
    <div className="psu-ads">
      <div className="row2">
        <Field label="Anuncios">
          <input className="input" type="number" min={1} max={12} inputMode="numeric" value={ads.count ?? 1} onChange={(e) => set({ count: Math.max(1, Math.min(12, Number(e.target.value) || 1)) })} />
        </Field>
        <Field label="Presupuesto">
          <input className="input" value={ads.budget ?? ''} onChange={(e) => set({ budget: txt(e.target.value) })} placeholder="150 € en total · 5 €/día" />
        </Field>
      </div>
      <div className="row2">
        <Field label="Desde"><input className="input" type="date" value={ads.from ?? ''} onChange={(e) => set({ from: e.target.value || undefined })} /></Field>
        <Field label="Hasta"><input className="input" type="date" value={ads.to ?? ''} onChange={(e) => set({ to: e.target.value || undefined })} /></Field>
      </div>
      <Field label="Objetivo">
        <div className="chips-row">
          {OBJECTIVES.map((o) => (
            <button key={o} type="button" className="chip-btn" aria-pressed={ads.objective === o} onClick={() => set({ objective: ads.objective === o ? undefined : o })}>{o}</button>
          ))}
        </div>
      </Field>
      <Field label="Público">
        <input className="input" value={ads.audience ?? ''} onChange={(e) => set({ audience: txt(e.target.value) })} placeholder="25-45 años, 15 km alrededor de Onda, interés en comer fuera…" />
      </Field>
      <Field label="Pieza que se promociona">
        {items?.length ? (
          <select className="select" value={ads.promote ?? ''} onChange={(e) => set({ promote: e.target.value || undefined })}>
            <option value="">Que la elija Banano / la elegimos luego</option>
            {items.map((it, i) => <option key={i} value={`P${i + 1} · ${it.concept}`}>{`P${i + 1} · ${it.format || 'Post'} · ${it.concept || 'sin título'}`}</option>)}
            {ads.promote && !items.some((it, i) => ads.promote === `P${i + 1} · ${it.concept}`) && <option value={ads.promote}>{ads.promote}</option>}
          </select>
        ) : (
          <input className="input" value={ads.promote ?? ''} onChange={(e) => set({ promote: txt(e.target.value) })} placeholder="El reel del menú de Navidad · o vacío para que lo proponga Banano" />
        )}
      </Field>
      <Field label="Notas del cliente">
        <textarea className="textarea" style={{ minHeight: 56 }} value={ads.notes ?? ''} onChange={(e) => set({ notes: txt(e.target.value) })} placeholder="Lo que nos han pedido para los anuncios: oferta, fechas clave, a quién no enseñarlo…" />
      </Field>
    </div>
  );
}
