// Qué lleva un plan: tipo (Rodaje mensual / Campaña / Rodaje exprés), qué incluye (posts, posts + historias o solo Meta Ads),
// cuántas publicaciones (cualquier número), historias por semana y, si se quiere, la campaña de Meta Ads.
import type { ContentPlan, MetaAdsPlan, PlanItem, PlanKind, PlanLabel } from '../domain/types';
import { Field, Seg } from './ui';
export { adsBrief } from '../domain/plans';

export const PLAN_LABELS: PlanLabel[] = ['Rodaje mensual', 'Campaña', 'Rodaje exprés'];
const KINDS: { v: PlanKind; l: string }[] = [
  { v: 'posts', l: 'Solo posts' },
  { v: 'posts+historias', l: 'Posts + historias' },
  { v: 'ads', l: 'Solo Meta Ads' },
];
const OBJECTIVES = ['Mensajes', 'Tráfico', 'Reconocimiento', 'Interacción', 'Llamadas / reservas', 'Seguidores'];

export interface SetupVal {
  label: PlanLabel;
  kind: PlanKind;
  count: number;
  perWeek: number;
  ads?: MetaAdsPlan;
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
    kind,
    count: p.count ?? (p.items?.length || 9),
    perWeek: p.storyPerWeek ?? (sc ? Math.max(1, Math.round(sc / 4)) : 3),
    ads: p.ads,
  };
}

/** Lo que se guarda en el plan a partir de lo elegido. */
export function setupPatch(v: SetupVal, weeks: number): Partial<ContentPlan> {
  const ads = v.kind === 'ads' ? { count: 3, ...v.ads } : v.ads;
  return {
    label: v.label,
    kind: v.kind,
    count: v.kind === 'ads' ? ads?.count || 3 : v.count,
    storyPerWeek: v.kind === 'posts+historias' ? v.perWeek : undefined,
    storyCount: v.kind === 'posts+historias' ? v.perWeek * weeks : undefined,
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
    parts.push(`${posts} publicaciones`);
    if (packs) parts.push(`${packs} packs de historias`);
    if (p.ads) parts.push('Meta Ads');
  }
  return parts.join(' · ');
}

export function PlanSetup({ value, onChange, weeks }: { value: SetupVal; onChange: (v: SetupVal) => void; weeks: number }) {
  const set = (p: Partial<SetupVal>) => onChange({ ...value, ...p });
  const preset = ['3', '6', '9', '12'];
  const cs = String(value.count);
  const other = !preset.includes(cs);
  return (
    <div className="form psu">
      <Field label="Tipo de plan">
        <Seg value={value.label} onChange={(l) => set({ label: l })} options={PLAN_LABELS.map((l) => ({ v: l, l }))} />
      </Field>
      <Field label="Qué incluye">
        <Seg value={value.kind} onChange={(k) => set({ kind: k, ads: k === 'ads' ? { count: 3, ...value.ads } : value.ads })} options={KINDS} />
      </Field>
      {value.kind !== 'ads' && (
        <Field label="Publicaciones del feed">
          <div className="psu-count">
            <Seg value={other ? 'otro' : cs} onChange={(v) => set({ count: v === 'otro' ? (other ? value.count : 8) : Number(v) })} options={[...preset.map((v) => ({ v, l: v })), { v: 'otro', l: 'Otro' }]} />
            {other && <input className="input psu-n" type="number" min={1} max={31} inputMode="numeric" value={value.count} onChange={(e) => set({ count: Math.max(1, Math.min(31, Number(e.target.value) || 1)) })} aria-label="Número de publicaciones" />}
          </div>
        </Field>
      )}
      {value.kind === 'posts+historias' && (
        <Field label="Packs de historias por semana">
          <div className="psu-count">
            <Seg value={String(value.perWeek)} onChange={(v) => set({ perWeek: Number(v) })} options={['1', '2', '3', '4', '5'].map((v) => ({ v, l: v }))} />
            <span className="muted">≈ {value.perWeek * weeks} packs en el plan</span>
          </div>
        </Field>
      )}
      {value.kind === 'posts+historias' && <p className="muted psu-hint">Para historias sencillas de cada día (como las de Sabor a Colombia), mejor «Solo posts»: esas salen de las tareas de cada día.</p>}
      {value.kind !== 'ads' && (
        <label className="psu-check">
          <input type="checkbox" checked={!!value.ads} onChange={(e) => set({ ads: e.target.checked ? { count: 1 } : undefined })} />
          Añadir campaña de Meta Ads
        </label>
      )}
      {value.ads && <AdsFields ads={value.ads} onChange={(a) => set({ ads: a })} />}
    </div>
  );
}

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
