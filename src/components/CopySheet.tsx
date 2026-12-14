// «Copys y textos» de una publicación: se abre desde «Crear post» y desde «Subir post» (es la misma ficha),
// así el copy que se deja hecho al crearla está listo el día de subirla. Es una conversación con Claude.
import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { useStore } from '../store/store';
import { Modal } from './ui';
import { PieceStudio } from './PieceStudio';
import type { CopyPost } from '../lib/assistant';
import type { AppState } from '../domain/types';
import { fmtShort } from '../domain/dates';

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

/** «Copys y textos»: la conversación con Claude para el copy y los textos de las fotos. */
function CopySheet({ pieceId, onClose }: { pieceId: string; onClose: () => void }) {
  const { state } = useStore();
  const task = state.tasks[pieceId];
  const card = state.posts[pieceId];
  const client = state.clients.find((c) => c.id === task?.clientId);
  if (!task || !client) return null;
  const title = card?.title || task.title;
  return (
    <Modal title="Copys y textos" sub={`${client.name} · ${title} · ${fmtShort(task.date)}`} onClose={onClose}
      footer={<button className="btn primary" onClick={onClose}><Check />Listo</button>}>
      <PieceStudio pieceId={pieceId} />
    </Modal>
  );
}
