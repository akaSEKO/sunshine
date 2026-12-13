// Las 3 propuestas de copy de Banano: «Usar este» lo pone en el cuadro de abajo; «No me gusta» pregunta por qué,
// lo guarda en la marca (Banano lo tiene en cuenta en los siguientes) y escribe otra en su lugar.
import { useState } from 'react';
import { Check, Copy, Loader2, ThumbsDown } from 'lucide-react';
import type { Client } from '../domain/types';
import { useStore } from '../store/store';
import { toast } from './ui';

const WHY = ['Muy corto', 'No es nuestro tono', 'Suena a anuncio o a IA', 'Demasiados emojis', 'Pocos emojis', 'No habla de lo que sale', 'Frases muy hechas'];

export function CopyOptions({ client, options, current, onPick, onReplace }: {
  client: Client;
  options: string[];
  current?: string;
  onPick: (copy: string) => void;
  /** Escribe una nueva teniendo en cuenta lo que no gusta; devuelve el copy nuevo */
  onReplace: (reason: string) => Promise<string | undefined>;
}) {
  const { api } = useStore();
  const [list, setList] = useState(options);
  const [seed, setSeed] = useState(options);
  if (seed !== options) { setSeed(options); setList(options); }
  const [ask, setAsk] = useState<number | null>(null);
  const [chips, setChips] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<number | null>(null);

  const pick = (o: string) => {
    onPick(o);
    toast('Puesto abajo: retócalo si quieres');
    setTimeout(() => document.querySelector<HTMLElement>('.cs .mic-wrap textarea, .ps2 textarea')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
  };
  const dislike = async (i: number) => {
    const reason = [...chips, text.trim()].filter(Boolean).join('; ');
    if (!reason) return toast('Decid en pocas palabras por qué no os gusta');
    const bad = list[i];
    api.updateClient(client.id, { copyFeedback: [...(client.copyFeedback ?? []), { at: new Date().toISOString(), text: reason, copy: bad }].slice(-30) });
    setAsk(null);
    setChips([]);
    setText('');
    setBusy(i);
    try {
      const fresh = await onReplace(reason);
      setList((l) => (fresh ? l.map((x, z) => (z === i ? fresh : x)) : l.filter((_, z) => z !== i)));
      toast(fresh ? 'Apuntado. Aquí tenéis otra.' : 'Apuntado: Banano lo tendrá en cuenta.');
    } catch (e) {
      setList((l) => l.filter((_, z) => z !== i));
      toast((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  if (!list.length) return null;
  return (
    <div className="cpo">
      <p className="cpo-h">«Usar este» lo pone en el cuadro de abajo · «Copiar» lo copia tal cual</p>
      {list.map((o, i) => (
        <div key={i} className={`cpo-i${current === o ? ' on' : ''}`}>
          {busy === i ? <p className="cpo-t muted"><Loader2 className="spin" /> Banano escribe otro…</p> : <p className="cpo-t">{o}</p>}
          {ask === i ? (
            <div className="cpo-why">
              <b>¿Por qué no os gusta?</b>
              <div className="up-chips">
                {WHY.map((w) => <button key={w} type="button" className={`chip-btn${chips.includes(w) ? ' on' : ''}`} onClick={() => setChips((c) => (c.includes(w) ? c.filter((x) => x !== w) : [...c, w]))}>{w}</button>)}
              </div>
              <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Dilo con vuestras palabras (opcional)" onKeyDown={(e) => e.key === 'Enter' && void dislike(i)} />
              <div className="cpo-b">
                <button type="button" className="btn sm ghost" onClick={() => setAsk(null)}>Cancelar</button>
                <button type="button" className="btn sm primary" onClick={() => void dislike(i)}>Guardar y escribir otro</button>
              </div>
            </div>
          ) : (
            <div className="cpo-b">
              <button type="button" className="btn sm ghost" disabled={busy !== null} onClick={() => { setAsk(i); setChips([]); setText(''); }}><ThumbsDown />No me gusta</button>
              <button type="button" className="btn sm ghost" onClick={async () => { try { await navigator.clipboard.writeText(o.trim()); toast('Copiado'); } catch { toast('No se ha podido copiar. Prueba otra vez.'); } }}><Copy />Copiar</button>
              <button type="button" className="btn sm primary" disabled={busy === i} onClick={() => pick(o)}><Check />{current === o ? 'Puesto' : 'Usar este'}</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
