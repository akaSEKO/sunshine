// Herramientas del plan aprobado: copys de todo el plan de una vez y montajes que se colocan solos en su post.
import { useMemo, useRef, useState } from 'react';
import { Check, FileVideo, Loader2, Sparkles, Upload } from 'lucide-react';
import { useStore } from '../store/store';
import type { Client, ContentPlan, PostCard, Task } from '../domain/types';
import { planAssignment } from '../domain/plans';
import { fmtShort } from '../domain/dates';
import { planCopies, type PlanCopy } from '../lib/assistant';
import { uploadMedia } from '../lib/media';
import { marksOf, toggleMark } from '../lib/marks';
import { MAX_MB, isVideo } from './Publisher';
import { Modal, toast } from './ui';

const cardOf = (posts: Record<string, PostCard>, id: string): PostCard => posts[id] ?? { id, state: 'Idea' };

/* ---------------- Copys de todo el plan ---------------- */
interface Draft { i: number; on: boolean; copy: string; tags: string; task?: Task; had: boolean }

export function PlanCopies({ plan, client }: { plan: ContentPlan; client: Client }) {
  const { state, api, today } = useStore();
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const assign = useMemo(() => planAssignment(state, plan), [state, plan]);
  const withCopy = assign.filter((t) => t && state.posts[t.id]?.copy?.trim()).length;

  const write = async () => {
    setBusy(true);
    try {
      const list: PlanCopy[] = await planCopies(state, today, plan);
      if (!list.length) throw new Error('Banano no ha devuelto copys');
      setDrafts(
        plan.items.map((_, k) => {
          const c = list.find((x) => Number(x.i) === k + 1);
          const task = assign[k];
          const had = !!(task && state.posts[task.id]?.copy?.trim());
          const tags = (c?.hashtags ?? []).map((h) => (h.startsWith('#') ? h : `#${h}`).replace(/\s+/g, '')).join(' ');
          return { i: k + 1, on: !!c && !!task && !had, copy: c?.copy ?? '', tags, task, had };
        }),
      );
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const save = () => {
    if (!drafts) return;
    let n = 0;
    for (const d of drafts) {
      if (!d.on || !d.task || !d.copy.trim()) continue;
      const card = cardOf(state.posts, d.task.id);
      api.upsertPost({ ...card, copy: d.copy.trim(), hashtagsText: d.tags.trim(), copyBy: 'banano' });
      n++;
    }
    toast(n ? `${n} ${n === 1 ? 'copy guardado' : 'copys guardados'} en sus fichas` : 'No se ha guardado ninguno');
    setDrafts(null);
  };
  const set = (k: number, p: Partial<Draft>) => setDrafts((ds) => ds && ds.map((d, j) => (j === k ? { ...d, ...p } : d)));

  return (
    <section className="card plan-step">
      <div className="plan-step-h">
        <span className="plan-step-n">5</span>
        <div>
          <h2>Copys de todo el plan</h2>
          <p>Banano escribe el copy y los hashtags de cada publicación con el tono de {client.name}. Los revisáis y se guardan en cada ficha, listos para programar.</p>
        </div>
      </div>
      {plan.status !== 'aprobado' ? (
        <p className="muted" style={{ fontSize: 13, margin: 0 }}>Primero exportad el plan al calendario (paso 3): así cada copy sabe a qué post va.</p>
      ) : (
        <div className="plan-step-foot" style={{ marginTop: 0 }}>
          <span className="muted" style={{ fontSize: 13 }}>{withCopy} de {plan.items.length} publicaciones ya tienen copy.</span>
          <button className="btn primary" disabled={busy} onClick={write}>{busy ? <Loader2 className="spin" /> : <Sparkles />}{busy ? 'Escribiendo…' : 'Escribir los copys'}</button>
        </div>
      )}
      {drafts && (
        <Modal
          wide
          title={`Copys del plan · ${client.name}`}
          sub="Marcad los que queréis guardar. Los que ya tenían copy escrito a mano vienen sin marcar."
          onClose={() => setDrafts(null)}
          footer={
            <>
              <button className="btn" onClick={() => setDrafts(null)}>Cancelar</button>
              <button className="btn primary" onClick={save}><Check />Guardar {drafts.filter((d) => d.on).length}</button>
            </>
          }
        >
          <div className="pc-list">
            {drafts.map((d, k) => {
              const it = plan.items[k];
              return (
                <div className={`pc-item${d.on ? ' on' : ''}`} key={k}>
                  <label className="pc-h">
                    <input type="checkbox" checked={d.on} disabled={!d.task} onChange={(e) => set(k, { on: e.target.checked })} />
                    <b>P{d.i} · {it.format} · {it.concept}</b>
                    <span>{d.task ? fmtShort(d.task.date) : 'sin hueco en el calendario'}{d.had ? ' · ya tenía copy' : ''}</span>
                  </label>
                  <textarea className="textarea" value={d.copy} onChange={(e) => set(k, { copy: e.target.value, on: !!d.task })} rows={5} />
                  <input className="input" value={d.tags} onChange={(e) => set(k, { tags: e.target.value })} placeholder="#hashtags" />
                </div>
              );
            })}
          </div>
        </Modal>
      )}
    </section>
  );
}

/* ---------------- Montajes que se colocan solos ---------------- */
/** «P3_masa.mp4» → publicación 3 · «H2.1 harina.jpg» → pack 2, historia 1 */
export function refOfName(name: string): { kind: 'P' | 'H'; n: number; sub?: number } | null {
  const m = /^\s*([PH])\s*0*(\d{1,2})(?:[.,](\d{1,2}))?(?=$|[\s_\-.(])/i.exec(name.replace(/\.[a-z0-9]+$/i, '') + ' ');
  if (!m) return null;
  return { kind: m[1].toUpperCase() as 'P' | 'H', n: Number(m[2]), sub: m[3] ? Number(m[3]) : undefined };
}

interface Match { file: File; ref: string; task?: Task; label: string; order: number }

export function PlanMedia({ plan, client }: { plan: ContentPlan; client: Client }) {
  const { state, api } = useStore();
  const input = useRef<HTMLInputElement>(null);
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [done, setDone] = useState(true);
  const [busy, setBusy] = useState<number | null>(null);
  const assign = useMemo(() => planAssignment(state, plan), [state, plan]);
  const sAssign = useMemo(() => (plan.stories?.length ? planAssignment(state, plan, 'story') : []), [state, plan]);

  const pick = (files: FileList | null) => {
    if (!files?.length) return;
    const list: Match[] = [...files].map((file) => {
      const r = refOfName(file.name);
      if (!r) return { file, ref: '', label: 'No sé de qué pieza es', order: 9999 };
      if (r.kind === 'P') {
        const it = plan.items[r.n - 1];
        const task = assign[r.n - 1];
        return { file, ref: `P${r.n}`, task, label: it ? `${it.format} · ${it.concept}` : 'Esa publicación no existe en el plan', order: r.n * 100 };
      }
      const p = plan.stories?.[r.n - 1];
      const task = sAssign[r.n - 1];
      return { file, ref: `H${r.n}${r.sub ? `.${r.sub}` : ''}`, task, label: p ? `Historias · ${p.concept}${r.sub ? ` (historia ${r.sub})` : ''}` : 'Ese pack no existe en el plan', order: 5000 + r.n * 100 + (r.sub ?? 0) };
    });
    setMatches(list.sort((a, b) => a.order - b.order || a.file.name.localeCompare(b.file.name)));
  };

  const go = async () => {
    if (!matches) return;
    const ok = matches.filter((m) => m.task);
    const big = ok.find((m) => m.file.size > MAX_MB * 1024 * 1024);
    if (big) return toast(`«${big.file.name}» pesa más de ${MAX_MB} MB. Expórtalo más ligero.`);
    setBusy(0);
    const added = new Map<string, string[]>();
    let n = 0;
    for (const m of ok) {
      try {
        const ref = await uploadMedia(m.file, 2160, true);
        added.set(m.task!.id, [...(added.get(m.task!.id) ?? []), ref]);
      } catch {
        toast(`No se pudo subir ${m.file.name}`);
      }
      setBusy(++n / ok.length);
    }
    // Guardar en cada ficha (sin repetir) y marcar terminadas
    const s = state;
    for (const [id, refs] of added) {
      const card = cardOf(s.posts, id);
      const media = [...(card.media ?? []), ...refs.filter((r) => !(card.media ?? []).includes(r))];
      api.upsertPost({ ...card, media, image: card.image ?? media.find((x) => !isVideo(x)) });
      const t = s.tasks[id];
      if (done && t && !marksOf(t).terminado) toggleMark(api, s, t, 'terminado');
    }
    toast(`${[...added.values()].flat().length} archivos colocados en ${added.size} ${added.size === 1 ? 'pieza' : 'piezas'}`);
    setBusy(null);
    setMatches(null);
    if (input.current) input.current.value = '';
  };

  return (
    <section className="card plan-step">
      <div className="plan-step-h">
        <span className="plan-step-n">6</span>
        <div>
          <h2>Montajes: cada vídeo a su post</h2>
          <p>Exportad los montajes con la referencia del guion delante del nombre: <code>P3_masa.mp4</code> (publicación 3), <code>H2.1_harina.jpg</code> (pack 2, historia 1). Los subís todos juntos y cada uno va solo a su ficha.</p>
        </div>
      </div>
      <input ref={input} type="file" multiple accept="video/*,image/*" hidden onChange={(e) => pick(e.target.files)} />
      {plan.status !== 'aprobado' ? (
        <p className="muted" style={{ fontSize: 13, margin: 0 }}>Primero exportad el plan al calendario (paso 3).</p>
      ) : (
        <div className="plan-step-foot" style={{ marginTop: 0 }}>
          <span className="muted" style={{ fontSize: 13 }}>Vale para vídeos y fotos, de {client.name} y de este plan.</span>
          <button className="btn primary" onClick={() => input.current?.click()}><Upload />Elegir los archivos</button>
        </div>
      )}
      {matches && (
        <Modal
          title="Dónde va cada archivo"
          sub="Revisad que cada archivo va a su pieza antes de subirlos."
          onClose={() => busy === null && setMatches(null)}
          footer={
            busy !== null ? (
              <span className="left" style={{ fontSize: 13.5 }}><Loader2 className="spin" /> Subiendo… {Math.round(busy * 100)}%</span>
            ) : (
              <>
                <label className="check-line left" style={{ margin: 0 }}><input type="checkbox" checked={done} onChange={(e) => setDone(e.target.checked)} />Marcar como terminadas</label>
                <button className="btn" onClick={() => setMatches(null)}>Cancelar</button>
                <button className="btn primary" disabled={!matches.some((m) => m.task)} onClick={go}><Upload />Subir {matches.filter((m) => m.task).length}</button>
              </>
            )
          }
        >
          <div className="list">
            {matches.map((m, k) => (
              <div className="trow" key={k}>
                <FileVideo style={{ width: 18, height: 18, color: m.task ? 'var(--ok)' : 'var(--bad)', flex: 'none' }} />
                <div className="body" style={{ cursor: 'default' }}>
                  <div className="title" style={{ fontWeight: 500 }}>{m.file.name}</div>
                  <div className="meta">
                    {m.ref && <span className="tag"><b>{m.ref}</b></span>}
                    <span className="tag">{m.task ? `${m.label} · ${fmtShort(m.task.date)}` : m.ref ? `${m.label}${m.ref && !m.label.includes('no existe') ? ' · sin hueco en el calendario' : ''}` : 'No sé de qué pieza es: llamadlo P3_… o H2.1_…'}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Modal>
      )}
    </section>
  );
}
