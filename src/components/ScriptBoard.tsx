// Guion técnico en la app: los planos de cada bloque para ir tachándolos durante la grabación
// (se ve igual en los dos móviles), con filtro de reels y vídeos y edición rápida (doble clic → «Hecho»).
// Los cambios de nombre de una pieza y de un plano llegan también al plan, al PDF y al calendario.
import { useState } from 'react';
import { Check, Clapperboard, Library, PenLine } from 'lucide-react';
import type { Client, ContentPlan, PieceRef, ShootScript, UserId } from '../domain/types';
import { itemColor, packColor } from '../domain/plans';
import { shotOf } from '../domain/script';
import { ideaTitle } from '../domain/ideas';
import { useStore } from '../store/store';
import { openIdea } from './Library';
import { Seg } from './ui';

export const shotKey = (d: number, b: number, s: number) => `${d}.${b}.${s}`;
type Filter = 'todo' | 'video' | 'foto';

/** ¿Es de vídeo (reel o historia en vídeo)? */
export function isVideoRef(r: PieceRef, plan: ContentPlan): boolean {
  const [a, b] = r.slice(1).split('.').map(Number);
  if (r[0] === 'P') return plan.items[a - 1]?.format === 'Reel';
  const p = plan.stories?.[a - 1];
  if (!p) return false;
  return b ? p.pieces[b - 1]?.kind === 'Vídeo' : p.pieces.some((x) => x.kind === 'Vídeo');
}

export function refName(r: PieceRef, plan: ContentPlan): string {
  const [a, b] = r.slice(1).split('.').map(Number);
  if (r[0] === 'P') {
    const it = plan.items[a - 1];
    return it ? `${it.format} ${a}${it.concept ? ` · ${it.concept}` : ''}` : r;
  }
  const p = plan.stories?.[a - 1];
  if (!p) return r;
  const x = b ? p.pieces[b - 1] : undefined;
  return `Pack ${a}${b ? ` · ${b}` : ''}${x ? ` · ${x.kind}` : p.concept ? ` · ${p.concept}` : ''}`;
}

function Editable({ text, onSave, className, multiline }: { text: string; onSave: (t: string) => void; className?: string; multiline?: boolean }) {
  const [v, setV] = useState<string | null>(null);
  if (v === null)
    return (
      <span className={`sb-ed ${className ?? ''}`} onDoubleClick={() => setV(text)} title="Doble clic para cambiarlo">
        {text}
        <button type="button" className="sb-pen" aria-label="Cambiar" onClick={(e) => { e.stopPropagation(); setV(text); }}><PenLine /></button>
      </span>
    );
  const done = () => {
    const t = v.trim();
    if (t && t !== text) onSave(t);
    setV(null);
  };
  return (
    <span className="sb-editing">
      {multiline ? (
        <textarea className="textarea" autoFocus value={v} rows={2} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); done(); } if (e.key === 'Escape') setV(null); }} />
      ) : (
        <input className="input" autoFocus value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') done(); if (e.key === 'Escape') setV(null); }} />
      )}
      <button type="button" className="btn sm primary" onMouseDown={(e) => e.preventDefault()} onClick={done}><Check />Hecho</button>
    </span>
  );
}

export function ScriptBoard({
  script, plan, client, onToggle, onShotText, onBlockTitle, onPieceName,
}: {
  script: ShootScript;
  plan: ContentPlan;
  client: Client;
  onToggle: (key: string) => void;
  onShotText: (d: number, b: number, s: number, text: string) => void;
  onBlockTitle: (d: number, b: number, title: string) => void;
  onPieceName: (r: PieceRef, name: string) => void;
}) {
  const { state } = useStore();
  const [filter, setFilter] = useState<Filter>('todo');
  const [hideDone, setHideDone] = useState(false);
  const done = script.done ?? {};
  const who = (u: UserId) => (u === 'jenni' ? 'J' : 'S');

  const ideaOf = (refs: PieceRef[]) => {
    for (const r of refs) {
      if (r[0] !== 'P') continue;
      const it = plan.items[Number(r.slice(1).split('.')[0]) - 1];
      const idea = it?.ideaId ? state.ideas.find((x) => x.id === it.ideaId) : undefined;
      if (idea) return idea;
    }
    return undefined;
  };
  const keep = (refs: PieceRef[]) => filter === 'todo' || (refs.length > 0 && refs.some((r) => isVideoRef(r, plan) === (filter === 'video')));

  let total = 0;
  let ticked = 0;
  script.days.forEach((d, di) => d.blocks.forEach((b, bi) => b.shots.forEach((x, si) => {
    const sh = shotOf(x);
    if (!keep(sh.refs?.length ? sh.refs : b.refs)) return;
    total++;
    if (done[shotKey(di, bi, si)]) ticked++;
  })));

  const color = (r: PieceRef) => {
    const n = Number(r.slice(1).split('.')[0]);
    if (r[0] === 'P') { const it = plan.items[n - 1]; return it ? itemColor(client, it, n, plan.items.length) : '#999'; }
    const p = plan.stories?.[n - 1];
    return p ? packColor(client, p, n) : '#999';
  };

  return (
    <div className="sb">
      <div className="sb-top">
        <div className="sb-prog">
          <b>{ticked}/{total}</b> planos grabados
          <span className="sb-bar"><i style={{ width: `${total ? (ticked / total) * 100 : 0}%` }} /></span>
        </div>
        <div className="sb-filters">
          <Seg value={filter} onChange={setFilter} options={[{ v: 'todo', l: 'Todo' }, { v: 'video', l: 'Reels y vídeos' }, { v: 'foto', l: 'Fotos y carruseles' }]} label="Qué planos" />
          <button type="button" className="chip-btn" aria-pressed={hideDone} onClick={() => setHideDone((v) => !v)}>Ocultar grabados</button>
        </div>
      </div>
      {script.days.map((d, di) => {
        const blocks = d.blocks.map((b, bi) => ({ b, bi })).filter(({ b }) => b.shots.some((x) => keep(shotOf(x).refs?.length ? shotOf(x).refs! : b.refs)));
        if (!blocks.length) return null;
        return (
          <div className="sb-day" key={di}>
            {script.days.length > 1 && <h3 className="sb-day-h">{d.title}<small>{d.when}</small></h3>}
            {blocks.map(({ b, bi }) => {
              const n = script.days.slice(0, di).reduce((s, x) => s + x.blocks.length, 0) + bi + 1;
              const shots = b.shots.map((x, si) => ({ sh: shotOf(x), si })).filter(({ sh, si }) => keep(sh.refs?.length ? sh.refs : b.refs) && !(hideDone && done[shotKey(di, bi, si)]));
              const allDone = b.shots.every((_, si) => done[shotKey(di, bi, si)]);
              const blockIdeas = [...new Map(b.shots.map((x) => ideaOf(shotOf(x).refs ?? [])).filter((x): x is NonNullable<typeof x> => !!x).map((x) => [x.id, x])).values()];
              return (
                <section className={`sb-block${allDone ? ' done' : ''}`} key={bi}>
                  <div className="sb-block-h">
                    <span className="sb-n">{n}</span>
                    <div className="sb-block-t">
                      <Editable text={b.title} onSave={(t) => onBlockTitle(di, bi, t)} className="sb-title" />
                      {(b.time || b.dur) && <small>{[b.time, b.dur].filter(Boolean).join(' · ')}</small>}
                    </div>
                  </div>
                  {blockIdeas.map((idea) => (
                    <button key={idea.id} type="button" className="sb-lib" onClick={() => openIdea(idea.id)} title="Abrir la referencia en la biblioteca">
                      <Library />Referencia: {ideaTitle(idea)}
                    </button>
                  ))}
                  {shots.length === 0 && <p className="muted sb-all">Todo grabado ✓</p>}
                  <ul className="sb-shots">
                    {shots.map(({ sh, si }) => {
                      const key = shotKey(di, bi, si);
                      const d0 = done[key];
                      const refs = sh.refs?.length ? sh.refs : [];
                      const idea = ideaOf(refs);
                      return (
                        <li key={si} className={`sb-shot${d0 ? ' done' : ''}`}>
                          <button type="button" className={`sb-tick${d0 ? ' on' : ''}`} role="checkbox" aria-checked={!!d0} aria-label={d0 ? 'Marcar como no grabado' : 'Marcar como grabado'} onClick={() => onToggle(key)}>
                            {d0 ? who(d0.by) : ''}
                          </button>
                          <div className="sb-shot-b">
                            <span className={idea ? 'sb-linktext' : undefined}>
                              <Editable text={sh.text} onSave={(t) => onShotText(di, bi, si, t)} multiline />
                              {idea && (
                                <button type="button" className="sb-libicon" onClick={() => openIdea(idea.id)} aria-label={`Ver la referencia «${ideaTitle(idea)}»`} title={`Referencia: ${ideaTitle(idea)}`}>
                                  <Library />
                                </button>
                              )}
                            </span>
                            {refs.length > 0 && (
                              <span className="sb-refs">
                                {refs.map((r) => (
                                  <span key={r} className="sb-ref" style={{ ['--c' as string]: color(r) }}>
                                    {r[0] === 'P' ? <Editable text={refName(r, plan)} onSave={(t) => onPieceName(r, t)} /> : refName(r, plan)}
                                  </span>
                                ))}
                              </span>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  {b.need && <p className="sb-need"><Clapperboard />{b.need}</p>}
                </section>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
