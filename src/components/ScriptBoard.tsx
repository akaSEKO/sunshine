// Guion técnico en la app: los planos de cada bloque para ir tachándolos durante la grabación
// (se ve igual en los dos móviles), con filtro de reels y vídeos y edición rápida (doble clic → «Hecho»).
// Los cambios de nombre de una pieza y de un plano llegan también al plan, al PDF y al calendario.
import { useEffect, useRef, useState } from 'react';
import { Check, Clapperboard, Library, PenLine, Smartphone, Undo2, X } from 'lucide-react';
import { lockScreenSupported, startLockScreen, stopLockScreen, updateLockScreen, type ShotNow } from '../lib/lockScreen';
import type { Client, ContentPlan, PieceRef, ShootScript, UserId } from '../domain/types';
import { itemColor, packColor } from '../domain/plans';
import { shotOf } from '../domain/script';
import { ideaTitle } from '../domain/ideas';
import { useStore } from '../store/store';
import { openIdea } from './Library';
import { Seg } from './ui';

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

function Editable({ text, onSave, className, multiline, allowEmpty }: { text: string; onSave: (t: string) => void; className?: string; multiline?: boolean; allowEmpty?: boolean }) {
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
    if (t !== text.trim() && (t || allowEmpty)) {
      if (!t && !confirm('¿Quitarlo? (lo habéis dejado vacío)')) return;
      onSave(t);
    }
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
  script, plan, client, onToggle, onShotText, onBlockTitle, onPieceName, onRefTitle,
}: {
  script: ShootScript;
  plan: ContentPlan;
  client: Client;
  onToggle: (d: number, b: number, s: number) => void;
  /** Texto vacío = quitar el plano */
  onShotText: (d: number, b: number, s: number, text: string) => void;
  onBlockTitle: (d: number, b: number, title: string) => void;
  onPieceName: (r: PieceRef, name: string) => void;
  /** Nombre de la referencia de una publicación: cambiarlo cambia el título; vaciarlo quita la referencia */
  onRefTitle: (r: PieceRef, title: string) => void;
}) {
  const { state } = useStore();
  const [filter, setFilter] = useState<Filter>('todo');
  const [hideDone, setHideDone] = useState(false);
  const who = (u: UserId) => (u === 'jenni' ? 'J' : 'S');

  const ideaOf = (refs: PieceRef[]) => {
    for (const r of refs) {
      if (r[0] !== 'P') continue;
      const it = plan.items[Number(r.slice(1).split('.')[0]) - 1];
      const idea = it?.ideaId ? state.ideas.find((x) => x.id === it.ideaId) : undefined;
      if (idea) return { idea, ref: r.split('.')[0], item: it };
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
    if (sh.done) ticked++;
  })));

  // Modo rodaje: el plano que toca, en la app y en la pantalla de bloqueo
  const [lock, setLock] = useState(false);
  const marked = useRef<[number, number, number][]>([]);
  const queue: { d: number; b: number; s: number; text: string; block: string; done: boolean }[] = [];
  script.days.forEach((d, di) => d.blocks.forEach((b, bi) => b.shots.forEach((x, si) => {
    const sh = shotOf(x);
    if (keep(sh.refs?.length ? sh.refs : b.refs)) queue.push({ d: di, b: bi, s: si, text: sh.text, block: b.title, done: !!sh.done });
  })));
  const curIdx = queue.findIndex((q) => !q.done);
  const cur = curIdx >= 0 ? queue[curIdx] : undefined;
  const nowMeta = (): ShotNow | null => (cur ? { title: cur.text, artist: `Plano ${curIdx + 1} de ${queue.length} · ${cur.block}`, album: `${client.name} · Sunshine` } : null);
  const api = useRef({ next: () => {}, prev: () => {} });
  api.current.next = () => {
    if (!cur) return;
    marked.current.push([cur.d, cur.b, cur.s]);
    onToggle(cur.d, cur.b, cur.s);
  };
  api.current.prev = () => {
    const last = marked.current.pop();
    if (last) onToggle(...last);
  };
  useEffect(() => {
    if (lock) updateLockScreen(nowMeta());
  });
  useEffect(() => () => stopLockScreen(), []);
  const startLock = async () => {
    const ok = await startLockScreen(nowMeta(), { next: () => api.current.next(), prev: () => api.current.prev(), stop: () => { stopLockScreen(); setLock(false); } });
    if (ok) setLock(true);
  };
  const stopLock = () => {
    stopLockScreen();
    setLock(false);
  };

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
          {lockScreenSupported() && !lock && <button type="button" className="chip-btn" onClick={startLock}><Smartphone />Modo rodaje</button>}
          <Seg value={filter} onChange={setFilter} options={[{ v: 'todo', l: 'Todo' }, { v: 'video', l: 'Reels y vídeos' }, { v: 'foto', l: 'Fotos y carruseles' }]} label="Qué planos" />
          <button type="button" className="chip-btn" aria-pressed={hideDone} onClick={() => setHideDone((v) => !v)}>Ocultar grabados</button>
        </div>
      </div>
      {lock && (
        <div className="sb-live">
          <div className="sb-live-h">
            <small>Plano que toca{cur ? ` · ${curIdx + 1} de ${queue.length}` : ''}</small>
            <button type="button" className="icon-btn ghost sm" aria-label="Salir del modo rodaje" onClick={stopLock}><X /></button>
          </div>
          <b>{cur ? cur.text : '¡Todo grabado! 🎉'}</b>
          {cur && <span className="muted">{cur.block}</span>}
          <div className="sb-live-b">
            <button type="button" className="btn ghost sm" disabled={!marked.current.length} onClick={() => api.current.prev()}><Undo2 />Deshacer</button>
            <button type="button" className="btn primary" disabled={!cur} onClick={() => api.current.next()}><Check />Hecho, siguiente</button>
          </div>
          <p className="muted sb-live-tip">Bloquea el móvil: el plano sale en la pantalla de bloqueo (y en el reloj). ⏭ lo tacha y pasa al siguiente; ⏮ deshace.</p>
        </div>
      )}
      {script.days.map((d, di) => {
        const blocks = d.blocks.map((b, bi) => ({ b, bi })).filter(({ b }) => b.shots.some((x) => keep(shotOf(x).refs?.length ? shotOf(x).refs! : b.refs)));
        if (!blocks.length) return null;
        return (
          <div className="sb-day" key={di}>
            {script.days.length > 1 && <h3 className="sb-day-h">{d.title}<small>{d.when}</small></h3>}
            {blocks.map(({ b, bi }) => {
              const n = script.days.slice(0, di).reduce((s, x) => s + x.blocks.length, 0) + bi + 1;
              const shots = b.shots.map((x, si) => ({ sh: shotOf(x), si })).filter(({ sh }) => keep(sh.refs?.length ? sh.refs : b.refs) && !(hideDone && sh.done));
              const allDone = b.shots.length > 0 && b.shots.every((x) => shotOf(x).done);
              const pieceRefs = [...new Set([...b.refs, ...b.shots.flatMap((x) => shotOf(x).refs ?? [])])];
              const single = pieceRefs.length === 1 ? pieceRefs[0] : undefined;
              const blockIdeas = [...new Map(b.shots.map((x) => ideaOf(shotOf(x).refs ?? [])).filter((x): x is NonNullable<typeof x> => !!x).map((x) => [x.ref, x])).values()];
              return (
                <section className={`sb-block${allDone ? ' done' : ''}`} key={bi}>
                  <div className="sb-block-h">
                    <span className="sb-n">{n}</span>
                    <div className="sb-block-t">
                      <Editable text={b.title} onSave={(t) => { onBlockTitle(di, bi, t); if (single?.[0] === 'P' && !blockIdeas.length) onPieceName(single, t); }} className="sb-title" />
                      <small>
                        {single && <span className="sb-ref sm" style={{ ['--c' as string]: color(single) }}>{refName(single, plan).split(' · ')[0]}</span>}
                        {[b.time, b.dur].filter(Boolean).join(' · ')}
                      </small>
                    </div>
                  </div>
                  {blockIdeas.map(({ idea, ref, item }) => (
                    <div key={ref} className="sb-lib">
                      <button type="button" className="sb-lib-open" onClick={() => openIdea(idea.id)} aria-label="Abrir la referencia en la biblioteca"><Library /></button>
                      <span>Referencia:</span>
                      <Editable text={item.concept || ideaTitle(idea)} allowEmpty onSave={(t) => onRefTitle(ref, t)} />
                    </div>
                  ))}
                  {shots.length === 0 && <p className="muted sb-all">Todo grabado ✓</p>}
                  <ul className="sb-shots">
                    {shots.map(({ sh, si }) => {
                      const d0 = sh.done;
                      const refs = sh.refs?.length ? sh.refs : [];
                      const idea = ideaOf(refs)?.idea;
                      return (
                        <li key={si} className={`sb-shot${d0 ? ' done' : ''}`}>
                          <button type="button" className={`sb-tick${d0 ? ' on' : ''}`} role="checkbox" aria-checked={!!d0} aria-label={d0 ? 'Marcar como no grabado' : 'Marcar como grabado'} onClick={() => onToggle(di, bi, si)}>
                            {d0 ? who(d0.by) : ''}
                          </button>
                          <div className="sb-shot-b">
                            <span className={idea ? 'sb-linktext' : undefined}>
                              {sh.fresh && !d0 && <span className="sb-new">Nuevo</span>}
                              <Editable text={sh.text} onSave={(t) => onShotText(di, bi, si, t)} multiline allowEmpty />
                              {idea && (
                                <button type="button" className="sb-libicon" onClick={() => openIdea(idea.id)} aria-label={`Ver la referencia «${ideaTitle(idea)}»`} title={`Referencia: ${ideaTitle(idea)}`}>
                                  <Library />
                                </button>
                              )}
                            </span>
                            {refs.length > 0 && !(single && refs.length === 1 && refs[0] === single) && (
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
