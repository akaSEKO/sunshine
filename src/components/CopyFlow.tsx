// Copys desde el chat de Banano: marca → cuántas publicaciones → cuántos copys de cada una.
import { useState } from 'react';
import { withTags } from '../domain/copyStyle';
import { Check, Copy, Loader2, Sparkles } from 'lucide-react';
import { useStore } from '../store/store';
import { toast } from './ui';
import { writeCopies } from '../lib/assistant';
import { cloudEnabled } from '../lib/supabase';
import { fmtShort } from '../domain/dates';
import { copyPostFor, TOPIC_HINT } from './CopySheet';

export function CopyFlow() {
  const { state, api, today } = useStore();
  const [brand, setBrand] = useState<string | null>(null);
  const [n, setN] = useState(1);
  const [per, setPer] = useState(2);
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<{ id: string; options: string[]; hashtags?: string[] }[]>([]);
  const brands = state.clients.filter((c) => !c.archived);
  const upcoming = (cid: string) =>
    Object.values(state.tasks)
      .filter((t) => t.clientId === cid && t.kind === 'post' && t.action === 'subir' && t.status === 'pendiente' && t.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date));
  const go = async () => {
    if (!brand) return;
    if (!cloudEnabled) return toast('En la vista previa Banano no puede escribir.');
    const posts = upcoming(brand).slice(0, n).map((t) => copyPostFor(state, t.id)).filter(Boolean) as NonNullable<ReturnType<typeof copyPostFor>>[];
    if (!posts.length) return toast('Esa marca no tiene publicaciones próximas.');
    setBusy(true);
    try {
      const r = await writeCopies(state, today, brand, posts, per, TOPIC_HINT);
      if (!r.length) throw new Error('Banano no ha podido escribirlos. Prueba otra vez.');
      setOut(r.map((x) => ({ id: x.id, options: x.options ?? [], hashtags: x.hashtags })));
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const save = (id: string, text: string, tags?: string[]) => {
    const prev = state.posts[id];
    if (prev?.copy?.trim() && prev.copyBy !== 'banano' && !confirm('Esa publicación ya tenía un copy vuestro. ¿Cambiarlo por este?')) return;
    api.patchPost(id, { copy: withTags(text, tags), hashtagsText: '', copyBy: 'banano' });
    toast('Guardado en la ficha: estará el día de subirla.');
  };
  return (
    <div className="cf">
      <div className="up-chips">
        {brands.map((c) => (
          <button key={c.id} className={`chip-btn${brand === c.id ? ' on' : ''}`} onClick={() => { setBrand(c.id); setOut([]); }}>{c.name}</button>
        ))}
      </div>
      {brand && (
        <>
          <div className="up-chips"><span className="muted">Publicaciones:</span>{[1, 2, 3].map((x) => <button key={x} className={`chip-btn${n === x ? ' on' : ''}`} onClick={() => setN(x)}>{x === 1 ? 'La próxima' : `Las ${x} próximas`}</button>)}</div>
          <div className="up-chips"><span className="muted">Copys de cada una:</span>{[1, 2, 3].map((x) => <button key={x} className={`chip-btn${per === x ? ' on' : ''}`} onClick={() => setPer(x)}>{x}</button>)}</div>
          <p className="muted" style={{ margin: 0, fontSize: 12 }}>
            {upcoming(brand).slice(0, n).map((t) => `${fmtShort(t.date)} · ${copyPostFor(state, t.id)?.title}`).join(' — ') || 'No hay publicaciones próximas'}
          </p>
          <button className="btn primary sm" style={{ justifySelf: 'start' }} disabled={busy} onClick={go}>{busy ? <Loader2 className="spin" /> : <Sparkles />}Escribir {n * per} copy{n * per === 1 ? '' : 's'}</button>
        </>
      )}
      {out.map((x) => {
        const t = state.tasks[x.id];
        return (
          <div key={x.id} className="cf-post">
            <b>{fmtShort(t?.date ?? '')} · {copyPostFor(state, x.id)?.title}</b>
            {x.options.map((o, i) => (
              <div key={i} className="cf-opt">
                <p>{o}</p>
                <div className="up-chips">
                  <button className="btn sm ghost" onClick={async () => { await navigator.clipboard?.writeText(o).catch(() => undefined); toast('Copy copiado'); }}><Copy />Copiar</button>
                  <button className="btn sm" onClick={() => save(x.id, o, x.hashtags)}><Check />Guardar en la ficha</button>
                </div>
              </div>
            ))}
            {x.hashtags?.length ? <small className="muted">{x.hashtags.join(' ')}</small> : null}
          </div>
        );
      })}
    </div>
  );
}
