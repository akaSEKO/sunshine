// Guion de rodaje: comprobar que no falta ninguna pieza del plan y saber dónde se graba cada una.
import type { ContentPlan, PieceRef, ShootBlock, ShootScript, ShootShot } from './types';

const steps = (how?: string) => (how ?? '').split(/\n+/).map((x) => x.replace(/^\s*(\d+[.)]|[-•])\s*/, '').trim()).filter(Boolean);
export const shotOf = (x: ShootShot | string): ShootShot => (typeof x === 'string' ? { text: x } : x);

/** Todas las piezas del plan: cada publicación y cada historia de cada pack. */
export function allPieces(plan: ContentPlan): PieceRef[] {
  return [
    ...plan.items.flatMap((i, k) => (i.concept || i.description ? [`P${k + 1}`] : [])),
    ...(plan.stories ?? []).flatMap((p, k) => p.pieces.map((_, j) => `H${k + 1}.${j + 1}`)),
  ];
}

/** Dónde sale cada pieza: números de bloque (seguidos en todo el guion) o el motivo por el que no se graba. */
export function whereIs(s: ShootScript) {
  const blocks = new Map<PieceRef, number[]>();
  const nofilm = new Map<PieceRef, string>();
  let n = 0;
  for (const d of s.days)
    for (const b of d.blocks) {
      n++;
      for (const r of b.shots.map(shotOf).flatMap((x) => x.refs ?? [])) {
        const arr = blocks.get(r) ?? [];
        if (!arr.includes(n)) arr.push(n);
        blocks.set(r, arr);
      }
    }
  for (const x of s.noFilm) nofilm.set(x.ref, x.why);
  /** Bloques de una pieza (la historia cuenta también si el plano dice solo el pack) */
  const of = (r: PieceRef) => blocks.get(r) ?? [];
  const why = (r: PieceRef) => nofilm.get(r) ?? (r.includes('.') ? nofilm.get(r.split('.')[0]) : undefined);
  return { of, why };
}

/** Si Banano se ha dejado alguna pieza, la añade: lo que se graba, en un bloque al final; lo que no, en «no se graba». */
export function completeScript(s: ShootScript, plan: ContentPlan): ShootScript {
  const w = whereIs(s);
  const missing = allPieces(plan).filter((r) => !w.of(r).length && !w.why(r));
  if (!missing.length) return { ...s, added: 0 };
  const shots: ShootShot[] = [];
  const noFilm = [...s.noFilm];
  for (const r of missing) {
    const [a, b] = r.slice(1).split('.').map(Number);
    if (r[0] === 'P') {
      const it = plan.items[a - 1];
      const st = steps(it.how);
      const label = `${it.format} «${it.concept}»`;
      if (st.length) st.forEach((x) => shots.push({ text: `${label}: ${x}`, refs: [r] }));
      else shots.push({ text: `${label}: ${it.description}`, refs: [r] });
    } else {
      const piece = plan.stories![a - 1].pieces[b - 1];
      if (piece.kind === 'Texto') noFilm.push({ ref: r, why: `Texto sobre una foto que ya tengamos: ${piece.desc}` });
      else if (piece.kind === 'Encuesta') noFilm.push({ ref: r, why: `Se hace en Instagram: ${piece.desc}` });
      else shots.push({ text: `${piece.kind}: ${piece.desc}`, refs: [r] });
    }
  }
  const days = s.days.map((d) => ({ ...d, blocks: [...d.blocks] }));
  if (shots.length) {
    const extra: ShootBlock = {
      title: 'Faltaba por colocar',
      why: 'Sunshine ha visto que estas piezas no estaban en el guion: grabadlas donde mejor os venga.',
      refs: [], shots,
    };
    days[days.length - 1].blocks.push(extra);
  }
  return { ...s, days, noFilm, added: missing.length };
}
