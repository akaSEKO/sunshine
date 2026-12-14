// «Hablar con Banano»: un chat de verdad para una pieza (como con ChatGPT). Se le cuenta (o se le dicta) lo que
// queréis, contesta, y su propuesta se pone en las fotos o en el copy con un toque. Se acuerda de toda la charla.
import { useEffect, useRef, useState } from 'react';
import { Check, Loader2, MessageCircle, RotateCcw, Send } from 'lucide-react';
import { emptyChat, pieceChatSend, type PieceChatState } from '../lib/assistant';
import { useStore } from '../store/store';
import { cloudEnabled } from '../lib/supabase';
import { DictTextarea } from './Mic';
import { toast } from './ui';

type Piece = Parameters<typeof pieceChatSend>[6];

// La charla sigue ahí si cerráis y volvéis a abrir la pieza (mientras la app esté abierta)
const memo = new Map<string, PieceChatState>();

export function PieceChat({ id, clientId, mode, piece, fromPlan, getPiece, onTexts, onCopy }: {
  id: string;
  clientId: string;
  mode: 'pro_chat' | 'copy_chat' | 'piece_chat';
  piece: Piece;
  /** La pieza sale del plan de contenido: se ofrece «Hazlo según el plan» para empezar */
  fromPlan?: boolean;
  /** Lo que hace falta en el momento de enviar (fotos en pequeño, textos actuales…) */
  getPiece?: () => Promise<Partial<Piece>>;
  onTexts?: (texts: string[]) => void;
  onCopy?: (copy: string) => void;
}) {
  const { state, today } = useStore();
  const key = `${mode}:${id}`;
  const [chat, setChat] = useState<PieceChatState>(() => memo.get(key) ?? emptyChat());
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { memo.set(key, chat); end.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [chat, key]);

  const send = async (said?: string) => {
    const t = (said ?? text).trim();
    if (!t || busy) return;
    if (!cloudEnabled) return toast('En la vista previa Banano no puede escribir.');
    setBusy(true);
    try {
      const extra = getPiece ? await getPiece() : {};
      const next = await pieceChatSend(state, today, clientId, mode, chat, t, { ...piece, ...extra });
      setChat(next);
      if (said === undefined) setText('');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pch">
      <div className="pch-h">
        <MessageCircle />
        <b>{mode === 'piece_chat' ? 'Habla con Claude' : 'Habla con Banano'}</b>
        <span className="muted">{mode === 'piece_chat' ? 'Pídele el copy o los textos del carrusel (escribiendo o con el micro), corrígele y se acuerda de todo' : 'como en ChatGPT: cuéntale qué quieres, corrígele, y se acuerda de todo'}</span>
        {chat.turns.length > 0 && <button type="button" className="linklike pch-new" onClick={() => { setChat(emptyChat()); memo.delete(key); }}><RotateCcw />Empezar de nuevo</button>}
      </div>
      {chat.turns.length > 0 && (
        <div className="pch-list">
          {chat.turns.map((m, i) => (
            <div key={i} className={`pch-m ${m.who}`}>
              <p>{m.text}</p>
              {m.texts && m.texts.length > 0 && (
                <div className="pch-prop">
                  {m.texts.map((x, k) => <p key={k}><i>{k + 1}</i>{x}</p>)}
                  <button type="button" className="btn sm primary" onClick={() => { onTexts?.(m.texts!); toast('Puestos en las fotos'); }}><Check />Poner en las fotos</button>
                </div>
              )}
              {m.copy && (
                <div className="pch-prop">
                  <p className="pch-copy">{m.copy}</p>
                  <button type="button" className="btn sm primary" onClick={() => { onCopy?.(m.copy!); toast('Puesto en el copy'); }}><Check />Usar este copy</button>
                </div>
              )}
            </div>
          ))}
          {busy && <div className="pch-m banano"><p className="muted"><Loader2 className="spin" /> {mode === 'piece_chat' ? 'Claude' : 'Banano'} está pensando…</p></div>}
          <div ref={end} />
        </div>
      )}
      {chat.turns.length === 0 && fromPlan && mode === 'piece_chat' && (
        <div className="pch-start">
          <span className="muted">Ya sabe de qué va por el plan: «{piece.title}»</span>
          <button type="button" className="btn sm" disabled={busy || !cloudEnabled}
            onClick={() => void send(`Hazme el copy y los textos de cada foto según lo que pone el plan de esta publicación.`)}>
            {busy ? <Loader2 className="spin" /> : <Send />}Hazlo según el plan
          </button>
        </div>
      )}
      <div className="pch-in">
        <DictTextarea value={text} onChange={setText} minHeight={64} disabled={busy}
          placeholder={chat.turns.length ? 'Respóndele o pídele un cambio…' : mode === 'piece_chat'
            ? 'p. ej. «Hazme el copy de este post» o «Carrusel de 5 fotos sobre…: la 1 el título, en la 2…»'
            : mode === 'pro_chat'
            ? 'p. ej. «La 1 es el título. En la 2: trabajas 8 horas de pie y te duele la espalda; puede venir de un pie plano. Dime si tiene base y qué hacemos en la marca…»'
            : 'p. ej. «Copy para este carrusel: que hable de…, más largo, como los nuestros»'} />
        <button type="button" className="btn primary" disabled={!text.trim() || busy || !cloudEnabled} onClick={() => void send()}>
          {busy ? <Loader2 className="spin" /> : <Send />}Enviar
        </button>
      </div>
    </div>
  );
}
