// «Copys» de una publicación: se abre desde «Crear post» y desde «Subir post» (es la misma ficha),
// así el copy que se deja hecho al crearla está listo el día de subirla.
import { CopyOptions } from './CopyOptions';
import { PieceChat } from './PieceChat';
import { useEffect, useState } from 'react';
import { Check, Copy, Loader2, Sparkles, Undo2, WandSparkles } from 'lucide-react';
import { useStore } from '../store/store';
import { Modal, toast } from './ui';
import { DictTextarea } from './Mic';
import { rewriteCopy, writeCopies, type CopyPost } from '../lib/assistant';
import type { AppState } from '../domain/types';
import { cloudEnabled } from '../lib/supabase';
import { fmtShort } from '../domain/dates';
import { useMedia } from '../lib/media';
import { withTags } from '../domain/copyStyle';

/** Copia al portapapeles con un clic. */
async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text.trim());
    toast('Copiado');
  } catch {
    toast('No se ha podido copiar. Prueba otra vez.');
  }
}

/** Lo que Banano necesita saber de una publicación para escribir su copy (sacado del plan si lo hay). */
export function copyPostFor(state: AppState, id: string): CopyPost | null {
  const task = state.tasks[id];
  if (!task) return null;
  const card = state.posts[id];
  const plan = card?.fromPlan ? state.plans.find((p) => p.id === card.fromPlan!.planId) : undefined;
  const item = plan && card?.fromPlan && !card.fromPlan.story ? plan.items[card.fromPlan.idx] : undefined;
  const idea = [
    item?.description || card?.idea,
    item?.how ? `Cómo se hizo (contexto, no lo describas plano a plano): ${item.how.replace(/\n+/g, ' / ')}` : '',
    item?.pillar ? `Pilar: ${item.pillar}` : '',
  ].filter(Boolean).join(' · ');
  return { id, kind: item?.format ?? card?.format ?? 'Post', date: fmtShort(task.date), title: item?.concept || card?.title || task.title, idea, thumbs: [] };
}
export const TOPIC_HINT = 'habla del tema de la publicación (el aniversario, el plato, el evento…), no de cada foto o plano';

let opener: ((id: string) => void) | null = null;
export const openCopys = (pieceId: string) => opener?.(pieceId);

export function CopysHost() {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    opener = setId;
    return () => {
      opener = null;
    };
  }, []);
  return id ? <CopySheet pieceId={id} onClose={() => setId(null)} /> : null;
}

const STYLES = ['Más cercano', 'Más corto', 'Con pregunta al final', 'Más SEO local', 'Más divertido'];

/** Miniatura de las fotos que ya tenga la ficha, para que Banano las vea (si no hay, escribe por el plan). */
function useThumbs(refs: string[]) {
  const a = useMedia(refs[0]);
  const b = useMedia(refs[1]);
  const c = useMedia(refs[2]);
  return [a, b, c].filter(Boolean) as string[];
}
async function toB64(url: string): Promise<string | null> {
  try {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.src = url;
    await im.decode();
    const k = Math.min(1, 360 / Math.max(im.naturalWidth, im.naturalHeight));
    const cv = document.createElement('canvas');
    cv.width = Math.round(im.naturalWidth * k);
    cv.height = Math.round(im.naturalHeight * k);
    cv.getContext('2d')!.drawImage(im, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/jpeg', 0.7).split(',')[1];
  } catch {
    return null;
  }
}

function CopySheet({ pieceId, onClose }: { pieceId: string; onClose: () => void }) {
  const { state, api, today } = useStore();
  const task = state.tasks[pieceId];
  const card = state.posts[pieceId];
  const client = state.clients.find((c) => c.id === task?.clientId);
  const plan = card?.fromPlan ? state.plans.find((p) => p.id === card.fromPlan!.planId) : undefined;
  const item = plan && card?.fromPlan && !card.fromPlan.story ? plan.items[card.fromPlan.idx] : undefined;
  // Los hashtags van dentro del copy, al final (si había hashtags aparte de antes, se juntan)
  const [copy, setCopy] = useState(withTags(card?.copy ?? '', card?.hashtagsText));
  const [opts, setOpts] = useState<string[]>([]);
  const [style, setStyle] = useState<string | null>(null);
  const [hint, setHint] = useState('');
  const [busy, setBusy] = useState(false);
  const [change, setChange] = useState('');
  const [changing, setChanging] = useState(false);
  const [prev, setPrev] = useState<string | null>(null);
  const imgs = useThumbs((card?.media ?? (card?.image ? [card.image] : [])).filter((m) => !/\.(mp4|mov|m4v|webm)(\?|$)/i.test(m)));
  if (!task || !client) return null;
  const title = item?.concept || card?.title || task.title;
  const kind = item?.format ?? card?.format ?? 'Post';

  const propose = async () => {
    if (!cloudEnabled) return toast('En la vista previa Banano no puede escribir.');
    setBusy(true);
    try {
      const thumbs = (await Promise.all(imgs.map(toB64))).filter(Boolean) as string[];
      const idea = [
        item?.description || card?.idea,
        item?.how ? `Cómo se hizo (contexto, no lo describas plano a plano): ${item.how.replace(/\n+/g, ' / ')}` : '',
        item?.pillar ? `Pilar: ${item.pillar}` : '',
      ].filter(Boolean).join(' · ');
      const want = [
        'habla del tema de la publicación (el aniversario, el plato, el evento…), no de cada foto o plano',
        style ? style.toLowerCase() : '',
        hint.trim(),
      ].filter(Boolean).join('; ');
      const r = await writeCopies(state, today, client.id, [{ id: pieceId, kind, date: fmtShort(task.date), title, idea, thumbs }], 3, want);
      if (!r[0]?.options?.length) throw new Error('Banano no ha podido escribir ahora. Prueba otra vez.');
      setOpts(r[0].options);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  /** Otra propuesta en lugar de una que no gusta (con el motivo). */
  const one = async (why: string) => {
    const thumbs = (await Promise.all(imgs.map(toB64))).filter(Boolean) as string[];
    const idea = [item?.description || card?.idea, item?.pillar ? `Pilar: ${item.pillar}` : ''].filter(Boolean).join(' · ');
    const r = await writeCopies(state, today, client.id, [{ id: pieceId, kind, date: fmtShort(task.date), title, idea, thumbs }], 1, `habla del tema de la publicación en general; no nos ha gustado una propuesta porque: ${why}. Que este no tenga ese fallo`);
    return r[0]?.options?.[0];
  };
  /** Banano cambia el copy de arriba como le digáis (más largo, más párrafos, más cercano…). */
  const reshape = async (what = change.trim()) => {
    if (!what || !copy.trim()) return;
    if (!cloudEnabled) return toast('En la vista previa Banano no puede escribir.');
    setChanging(true);
    try {
      const out = await rewriteCopy(state, today, client.id, copy, what, { kind, title, idea: item?.description || card?.idea });
      setPrev(copy);
      setCopy(out);
      setChange('');
      toast('Copy cambiado. Si no os gusta, «Deshacer».');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setChanging(false);
    }
  };
  const save = () => {
    api.patchPost(pieceId, { copy: copy.trim(), hashtagsText: '', copyBy: card?.copy === copy && card?.copyBy === 'banano' ? 'banano' : undefined });
    toast('Copy guardado: estará también el día de subirla.');
    onClose();
  };

  return (
    <Modal
      title="Copys"
      sub={`${client.name} · ${kind} · ${title} · ${fmtShort(task.date)}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost" onClick={() => void copyText(copy)} disabled={!copy.trim()}><Copy />Copiar</button>
          <button className="btn primary" onClick={save}><Check />Hecho</button>
        </>
      }
    >
      <div className="cs">
        <div className="cs-ask">
          <div className="up-chips">
            {STYLES.map((x) => <button key={x} className={`chip-btn${style === x ? ' on' : ''}`} onClick={() => setStyle((s) => (s === x ? null : x))}>{x}</button>)}
          </div>
          <input className="input" value={hint} onChange={(e) => setHint(e.target.value)} placeholder="Algo más que quieras (opcional): menciona el horario, habla de la abuela…" />
          <button className="btn" onClick={propose} disabled={busy}>{busy ? <Loader2 className="spin" /> : <Sparkles />}{opts.length ? 'Otras 3 propuestas' : 'Banano: 3 propuestas'}</button>
          <p className="muted" style={{ margin: 0, fontSize: 12 }}>Banano usa lo que pone el plan ({item ? 'título, idea y cómo se hizo' : 'título e idea'}){imgs.length ? ', las fotos de la ficha' : ''} y vuestra forma de escribir de {client.name}.</p>
        </div>
        {opts.length > 0 && (
          <CopyOptions client={client} options={opts} current={copy} onPick={setCopy} onReplace={(why) => one(why)} />
        )}
        <div className="cs-copy-head">
          <label className="ps2-lab">El copy con sus hashtags (elige una propuesta y retócala, o escríbelo tú)</label>
          <button className="btn sm" onClick={() => void copyText(copy)} disabled={!copy.trim()}><Copy />Copiar</button>
        </div>
        <DictTextarea value={copy} onChange={setCopy} minHeight={150} placeholder="El copy de la publicación…" />
        {(client.analysis?.hashtags?.length ?? 0) > 0 && (
          <button className="chip-btn" style={{ justifySelf: 'start' }} onClick={() => setCopy(withTags(copy, client.analysis!.hashtags.slice(0, 12)))}># Añadir SEO local de {client.name}</button>
        )}
        <PieceChat id={pieceId} clientId={client.id} mode="copy_chat"
          piece={{ kind, title, idea: [item?.description || card?.idea, item?.pillar ? `Pilar: ${item.pillar}` : ''].filter(Boolean).join(' · ') }}
          getPiece={async () => ({ current: copy, thumbs: (await Promise.all(imgs.map(toB64))).filter(Boolean) as string[] })}
          onCopy={(c) => setCopy(c)} />
        <div className="cs-change">
          <label className="ps2-lab">¿Qué quieres que cambie del copy?</label>
          <div className="up-chips">
            {['4 frases más largo', '2 párrafos más', 'Más largo', 'Más corto', 'Más cercano', 'Con más SEO local'].map((x) => (
              <button key={x} className="chip-btn" disabled={changing || !copy.trim()} onClick={() => void reshape(x)}>{x}</button>
            ))}
          </div>
          <div className="cs-change-in">
            <input className="input" value={change} onChange={(e) => setChange(e.target.value)} disabled={changing}
              placeholder="Dilo como quieras: «hazlo 3 frases más largo y habla del horario»"
              onKeyDown={(e) => e.key === 'Enter' && void reshape()} />
            <button className="btn" disabled={changing || !change.trim() || !copy.trim()} onClick={() => void reshape()}>{changing ? <Loader2 className="spin" /> : <WandSparkles />}Cambiar</button>
          </div>
          {prev !== null && <button className="btn sm ghost" style={{ justifySelf: 'start' }} onClick={() => { const cur = copy; setCopy(prev); setPrev(cur); }}><Undo2 />Deshacer</button>}
          {!copy.trim() && <small className="muted">Primero tiene que haber un copy (elige una propuesta o escríbelo).</small>}
        </div>
      </div>
    </Modal>
  );
}
