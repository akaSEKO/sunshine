// «Copys y textos» de una publicación: una conversación con Claude (como en ChatGPT o aquí) para el copy y
// los textos de dentro de las fotos. Debajo, lo que queda guardado, para retocarlo o copiarlo.
import { Copy } from 'lucide-react';
import { useStore } from '../store/store';
import type { PostCard } from '../domain/types';
import { defaultFormat, detectTopic, MAX_COUNT } from '../domain/proTexts';
import { withTags } from '../domain/copyStyle';
import { resolveMedia } from '../lib/media';
import { thumbB64 } from '../lib/storyRender';
import { PieceChat } from './PieceChat';
import { toast } from './ui';

async function copyText(text: string, what = 'Copiado') {
  try {
    await navigator.clipboard.writeText(text.trim());
    toast(what);
  } catch {
    toast('No se ha podido copiar. Prueba otra vez.');
  }
}

export function PieceStudio({ pieceId }: { pieceId: string }) {
  const { state, api } = useStore();
  const task = state.tasks[pieceId];
  const card = state.posts[pieceId];
  const client = state.clients.find((c) => c.id === task?.clientId);
  const plan = card?.fromPlan ? state.plans.find((p) => p.id === card.fromPlan!.planId) : undefined;
  const item = plan && card?.fromPlan && !card.fromPlan.story ? plan.items[card.fromPlan.idx] : undefined;
  const pack = plan && card?.fromPlan?.story ? plan.stories?.[card.fromPlan.idx] : undefined;
  if (!task || !client) return null;

  const pro = card?.pro ?? {};
  const media = (card?.media ?? (card?.image ? [card.image] : [])) as string[];
  const format = pro.format ?? defaultFormat(task, card);
  const texts = (pro.texts ?? []).filter((_, i) => i < MAX_COUNT[format]);
  const count = Math.min(MAX_COUNT[format], pro.count ?? (texts.length || media.length || (format === 'story' ? 1 : 0)));
  const copy = withTags(card?.copy ?? '', card?.hashtagsText);
  const kind = item?.format ?? card?.format ?? (task.kind === 'story' ? 'Story' : 'Post');
  const title = item?.concept || pack?.concept || card?.title || task.title;
  const topic = pro.topic ?? detectTopic(task, card, item);
  // Lo que pone el plan de contenido de esta pieza, para que Claude sepa de qué va sin tener que contárselo
  const idea = [
    item?.description || pack?.description || card?.idea,
    (item?.pillar || pack?.pillar) ? `Pilar: ${item?.pillar || pack?.pillar}` : '',
    pack?.pieces?.length ? `Historias del pack:\n${pack.pieces.map((x, i) => `${i + 1}. ${x.kind}: ${x.desc}`).join('\n')}` : '',
    (item?.how || pack?.how)?.trim() ? `Cómo lo haremos (del plan):\n${(item?.how || pack?.how)!.trim()}` : '',
  ].filter(Boolean).join('\n');

  const savePro = (p: Partial<NonNullable<PostCard['pro']>>) => api.patchPost(pieceId, { pro: { ...pro, ...p } });
  const setText = (i: number, v: string) => {
    const arr = [...texts];
    arr[i] = v;
    savePro({ texts: arr, by: undefined });
  };
  const thumbs = async () => {
    const out: string[] = [];
    for (const m of media.slice(0, 10)) {
      if (/\.(mp4|mov|m4v|webm)(\?|$)/i.test(m)) continue;
      try { const u = await resolveMedia(m); if (u) out.push(await thumbB64(u, 480)); } catch { /* sin foto */ }
    }
    return out;
  };

  return (
    <div className="pst">
      <PieceChat id={pieceId} clientId={client.id} mode="piece_chat"
        piece={{ kind, format, count, title, topic, idea }} fromPlan={!!(item || pack)}
        getPiece={async () => ({ current: texts, currentCopy: copy, thumbs: await thumbs() })}
        onCopy={(c) => api.patchPost(pieceId, { copy: c, hashtagsText: '', copyBy: 'banano' })}
        onTexts={(t) => {
          const f = format === 'story' ? 'story' : 'carrusel';
          const k = Math.max(1, Math.min(MAX_COUNT[f], t.length));
          savePro({ texts: t.slice(0, k), count: k, format: f, prev: texts.length ? texts : undefined, by: 'banano' });
        }} />

      <div className="pst-saved">
        <div className="pst-h">
          <b>Copy</b>
          <button type="button" className="btn sm" disabled={!copy.trim()} onClick={() => void copyText(copy, 'Copy copiado')}><Copy />Copiar</button>
        </div>
        <textarea className="textarea" value={copy} placeholder="Aquí queda el copy (pídeselo a Claude arriba o escríbelo tú)"
          onChange={(e) => api.patchPost(pieceId, { copy: e.target.value, hashtagsText: '', copyBy: undefined })} style={{ minHeight: 120 }} />

        {(texts.length > 0 || format === 'carrusel') && (
          <>
            <div className="pst-h">
              <b>Textos de dentro de las fotos</b>
              {texts.some((x) => x.trim()) && <button type="button" className="btn sm" onClick={() => void copyText(texts.map((x, i) => `${i + 1}. ${x}`).join('\n\n'), 'Copiados todos, numerados')}><Copy />Copiar todos</button>}
            </div>
            {texts.length === 0 && <p className="muted pst-empty">Si es un carrusel, pídele a Claude los textos de cada foto y tocad «Poner en las fotos».</p>}
            {texts.map((v, i) => (
              <div key={i} className="pst-row">
                <i>{i + 1}</i>
                <textarea className="textarea" value={v} onChange={(e) => setText(i, e.target.value)} />
                <button type="button" className="icon-btn ghost sm" aria-label={`Copiar el texto ${i + 1}`} disabled={!v.trim()} onClick={() => void copyText(v)}><Copy /></button>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
