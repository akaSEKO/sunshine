// Plan ⇄ guion técnico, siempre a la par y sin volver a generar:
// - cada publicación tiene una clave fija; el guion recuerda cómo estaba el plan la última vez,
// - al cambiar el plan (una publicación nueva, cambiada por una de la biblioteca, movida, quitada, un plano
//   reescrito…), el guion cambia solo: los planos nuevos entran donde estaban los de esa publicación, sin marcar.
import type { PlanItem, PieceRef, ShootBlock, ShootScript, ShootShot } from './types';
import { shotOf } from './script';

const rnd = () => Math.random().toString(36).slice(2, 10);

/** Pone clave a las publicaciones que no la tienen (conservando la de la misma posición en `prev`). */
export function ensureKeys(items: PlanItem[], prev?: PlanItem[]): PlanItem[] {
  const used = new Set<string>();
  let changed = false;
  const out = items.map((it, i) => {
    let key = it.key;
    if (!key || used.has(key)) {
      const p = prev?.[i]?.key;
      key = p && !used.has(p) && !items.some((x) => x.key === p) ? p : rnd();
      changed = true;
    }
    used.add(key);
    return key === it.key ? it : { ...it, key };
  });
  return changed ? out : items;
}

const clean = (s: string) => s.replace(/^\s*(\d+[.)]|[-•])\s*/, '').trim();
const norm = (s: string) => clean(s).toLowerCase().replace(/\s+/g, ' ');

/** Los planos de una publicación: «Cómo lo haremos», una línea cada uno (o la idea, por frases). */
export function howLines(it: PlanItem): string[] {
  const how = (it.how ?? '').split('\n').map(clean).filter(Boolean);
  if (how.length) return how;
  return (it.description ?? '').replace(/([.!?])\s+/g, '$1\u0000').split('\u0000').map(clean).filter((x) => x.length > 3).slice(0, 4);
}

const refN = (r: PieceRef) => Number(r.slice(1).split('.')[0]);
const isP = (r: PieceRef) => r[0] === 'P';

/** Recuerda el plan tal y como está (sin tocar los planos). */
export function stampScript(s: ShootScript, items: PlanItem[]): ShootScript {
  return {
    ...s,
    keys: items.map((i) => i.key!),
    concepts: Object.fromEntries(items.map((i) => [i.key!, i.concept])),
    lines: Object.fromEntries(items.map((i) => [i.key!, howLines(i)])),
  };
}

/** Pasa las marcas antiguas («día.bloque.plano») a cada plano. */
function migrateDone(s: ShootScript): ShootScript {
  if (!s.done || !Object.keys(s.done).length) return s.done ? { ...s, done: undefined } : s;
  const done = s.done;
  return {
    ...s,
    done: undefined,
    days: s.days.map((d, di) => ({ ...d, blocks: d.blocks.map((b, bi) => ({ ...b, shots: b.shots.map((x, si) => { const sh = shotOf(x); const m = done[`${di}.${bi}.${si}`]; return m && !sh.done ? { ...sh, done: m } : sh; }) })) })),
  };
}

type Loc = { d: number; b: number; s: number };

/**
 * Ajusta el guion al plan actual. `items` son las publicaciones de las que sale el guion
 * (las del plan, o las del documento si todavía no se ha traspasado).
 */
export function reconcileScript(script: ShootScript, items: PlanItem[]): ShootScript {
  let s = migrateDone(script);
  if (!items.every((i) => i.key)) return s;
  // Primera vez: el guion se hizo con el plan tal y como está ahora
  if (!s.keys) return stampScript(s, items);

  const prevKeys = s.keys;
  const nowIdx = new Map(items.map((it, i) => [it.key!, i]));
  const sameOrder = prevKeys.length === items.length && prevKeys.every((k, i) => items[i].key === k);
  const anyChange = !sameOrder || items.some((it) => s.concepts?.[it.key!] !== it.concept || (s.lines?.[it.key!] ?? []).join('\n') !== howLines(it).join('\n'));
  if (!anyChange) return s;

  // 1) Referencias por posición antigua → nueva (las de publicaciones quitadas desaparecen)
  const remap = (r: PieceRef): PieceRef | null => {
    if (!isP(r)) return r;
    const k = prevKeys[refN(r) - 1];
    if (k === undefined) return r; // no la conocíamos: se queda como está
    const j = nowIdx.get(k);
    return j === undefined ? null : `P${j + 1}` + (r.includes('.') ? r.slice(r.indexOf('.')) : '');
  };
  const fixRefs = (refs?: PieceRef[]) => (refs ? (refs.map(remap).filter(Boolean) as PieceRef[]) : refs);
  let days = s.days.map((d) => ({
    ...d,
    blocks: d.blocks
      .map((b) => {
        const hadP = b.refs.some(isP) || b.shots.some((x) => shotOf(x).refs?.some(isP));
        const shots = b.shots
          .map((x) => {
            const sh = shotOf(x);
            const had = sh.refs?.length ?? 0;
            const refs = fixRefs(sh.refs);
            // Un plano que solo servía para publicaciones quitadas, fuera
            if (had && refs && refs.length === 0) return null;
            return { ...sh, refs };
          })
          .filter(Boolean) as ShootShot[];
        const refs = fixRefs(b.refs) ?? [];
        return hadP && !shots.length ? null : { ...b, refs, shots };
      })
      .filter(Boolean) as ShootBlock[],
  }));
  const noFilm = s.noFilm.map((x) => ({ ...x, ref: remap(x.ref) })).filter((x): x is { ref: PieceRef; why: string } => !!x.ref);

  // Dónde están los planos de cada publicación
  const shotsOf = (ref: PieceRef): Loc[] => {
    const out: Loc[] = [];
    days.forEach((d, di) => d.blocks.forEach((b, bi) => b.shots.forEach((x, si) => { if (shotOf(x).refs?.includes(ref)) out.push({ d: di, b: bi, s: si }); })));
    return out;
  };
  const setShots = (d: number, b: number, fn: (shots: ShootShot[]) => ShootShot[]) => {
    days = days.map((dd, di) => (di !== d ? dd : { ...dd, blocks: dd.blocks.map((bb, bi) => (bi !== b ? bb : { ...bb, shots: fn(bb.shots.map(shotOf)) })) }));
  };
  const fresh = (text: string, ref: PieceRef): ShootShot => ({ text, refs: [ref], fresh: true });

  // 2) Cada publicación: nueva, sustituida o con planos cambiados
  items.forEach((it, j) => {
    const k = it.key!;
    const ref: PieceRef = `P${j + 1}`;
    const now = howLines(it);
    const before = s.lines?.[k];
    const known = prevKeys.includes(k);
    const locs = shotsOf(ref);
    if (!it.concept && !now.length) return;

    if (!known || !locs.length) {
      if (locs.length || !now.length) return;
      // Publicación nueva (o sin planos en el guion): un bloque al final del último día
      const last = days.length - 1;
      if (last < 0) return;
      days = days.map((dd, di) => (di !== last ? dd : {
        ...dd,
        blocks: [...dd.blocks, { title: it.concept || `${it.format} ${j + 1}`, why: 'Añadida al plan después de hacer el guion: movedla donde os venga mejor.', refs: [ref], shots: now.map((t) => fresh(t, ref)) }],
      }));
      return;
    }
    const old = before ?? [];
    if (old.join('\n') === now.join('\n')) {
      // Mismos planos; si cambia el nombre, el título del bloque que es solo suyo también
      if (s.concepts?.[k] !== undefined && s.concepts[k] !== it.concept) renameBlocks(ref, s.concepts[k], it.concept);
      return;
    }
    const changedCount = now.filter((l) => !old.some((o) => norm(o) === norm(l))).length;
    const replaced = s.concepts?.[k] !== it.concept && changedCount >= Math.max(1, Math.ceil(now.length / 2));
    if (replaced) {
      // Otra publicación distinta: fuera sus planos de antes y los nuevos donde estaba el primero
      const first = locs[0];
      const own = locs.filter((l) => (shotOf(days[l.d].blocks[l.b].shots[l.s]).refs ?? []).length === 1);
      // Quitar (de atrás hacia delante) los que eran solo suyos; en los compartidos, quitar la referencia
      for (const l of [...locs].reverse()) {
        setShots(l.d, l.b, (shots) => {
          const sh = shots[l.s];
          if (!sh) return shots;
          const rest = (sh.refs ?? []).filter((r) => r !== ref);
          return rest.length ? shots.map((x, i) => (i === l.s ? { ...x, refs: rest } : x)) : shots.filter((_, i) => i !== l.s);
        });
      }
      const at = own.length ? own[0] : first;
      const before = own.filter((l) => l.d === at.d && l.b === at.b && l.s < at.s).length;
      setShots(at.d, at.b, (shots) => {
        const pos = Math.min(at.s - before, shots.length);
        return [...shots.slice(0, pos), ...now.map((t) => fresh(t, ref)), ...shots.slice(pos)];
      });
      renameBlocks(ref, s.concepts?.[k] ?? '', it.concept, true);
      return;
    }
    // Planos retocados: los que desaparecen se cambian por los nuevos (en su sitio) o se quitan; los que sobran se añaden
    const oldSet = new Set(old.map(norm));
    const nowSet = new Set(now.map(norm));
    const gone = old.filter((o) => !nowSet.has(norm(o)));
    const added = now.map((t, i) => ({ t, i })).filter(({ t }) => !oldSet.has(norm(t)));
    const find = (t: string) => shotsOf(ref).find((l) => norm(shotOf(days[l.d].blocks[l.b].shots[l.s]).text) === norm(t));
    const removeAt = (l: Loc) =>
      setShots(l.d, l.b, (shots) => {
        const sh = shots[l.s];
        const rest = (sh.refs ?? []).filter((r) => r !== ref);
        return rest.length ? shots.map((x, q) => (q === l.s ? { ...x, refs: rest } : x)) : shots.filter((_, q) => q !== l.s);
      });
    const pending = [...gone];
    // ¿El plano nuevo ocupa el sitio del que se fue? (mismo vecino de antes o de después) → es el mismo, retocado
    const sameSpot = (o: string, i: number) => {
      const oi = old.findIndex((x) => x === o);
      const prevSame = i === 0 ? oi === 0 : oi > 0 && norm(old[oi - 1]) === norm(now[i - 1]);
      const nextSame = i === now.length - 1 ? oi === old.length - 1 : oi >= 0 && oi < old.length - 1 && norm(old[oi + 1]) === norm(now[i + 1]);
      return prevSame || nextSame;
    };
    for (const { t, i } of added) {
      const pi = pending.findIndex((o) => sameSpot(o, i));
      if (find(t)) {
        if (pi >= 0) pending.splice(pi, 1); // ya cambiado desde el guion
        continue;
      }
      const o = pi >= 0 ? pending.splice(pi, 1)[0] : undefined;
      const hit = o !== undefined ? find(o) : undefined;
      if (hit) setShots(hit.d, hit.b, (shots) => shots.map((x, q) => (q === hit.s ? { ...x, text: t, done: undefined, fresh: true } : x)));
      else {
        const prevLine = i > 0 ? find(now[i - 1]) : undefined;
        const nextLine = i < now.length - 1 ? find(now[i + 1]) : undefined;
        if (prevLine) setShots(prevLine.d, prevLine.b, (shots) => [...shots.slice(0, prevLine.s + 1), fresh(t, ref), ...shots.slice(prevLine.s + 1)]);
        else if (nextLine) setShots(nextLine.d, nextLine.b, (shots) => [...shots.slice(0, nextLine.s), fresh(t, ref), ...shots.slice(nextLine.s)]);
        else {
          const at = shotsOf(ref).slice(-1)[0];
          if (at) setShots(at.d, at.b, (shots) => [...shots.slice(0, at.s + 1), fresh(t, ref), ...shots.slice(at.s + 1)]);
        }
      }
    }
    for (const o of pending) {
      const hit = find(o);
      if (hit) removeAt(hit);
    }
    if (s.concepts?.[k] !== it.concept) renameBlocks(ref, s.concepts?.[k] ?? '', it.concept);
  });

  /** El título de los bloques que son solo de esa publicación sigue al nombre de la publicación. */
  function renameBlocks(ref: PieceRef, from: string, to: string, force = false) {
    if (!to) return;
    days = days.map((dd) => ({
      ...dd,
      blocks: dd.blocks.map((b) => {
        const refs = new Set([...b.refs, ...b.shots.flatMap((x) => shotOf(x).refs ?? [])].filter(isP));
        if (refs.size !== 1 || !refs.has(ref)) return b;
        if (!force && norm(b.title) !== norm(from)) return b;
        return { ...b, title: to };
      }),
    }));
  }

  return stampScript({ ...s, days, noFilm }, items);
}
