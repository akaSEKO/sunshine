// Poemas de un libro en PDF (p. ej. la poesía completa de Alejandra Pizarnik que subís en Ajustes).
// El texto no va dentro de la app: se lee de vuestro PDF, en vuestro dispositivo, y se guarda en vuestros datos.

/** Una línea de una página del PDF (posición y tamaño de letra). */
export interface PdfLine { x: number; y: number; h: number; t: string }

export interface Poem {
  id: string;
  /** Libro del que sale */
  book: string;
  year?: string;
  title: string;
  /** Estrofas: cada una, sus versos */
  stanzas: string[][];
  /** Dedicatoria o epígrafe (no se usa para frases) */
  note?: string;
  page: number;
  /** Poema en prosa (cada «estrofa» es un párrafo) */
  prose?: boolean;
}

export interface LibraryPoem extends Poem {
  author: string;
}

const ROMAN = /^(?:[IVXL]+)\.?$/;
const YEAR = /^\(\s*\d{4}(?:\s*-\s*\d{4})?\s*\)$/;
const isUpperish = (s: string) => /[A-ZÁÉÍÓÚÑ]/.test(s) && s === s.toUpperCase();

/** Del PDF a poemas: títulos (letra más grande), libros (título + año), estrofas (saltos entre líneas). */
export function parsePoems(pages: PdfLine[][], author = 'Alejandra Pizarnik'): LibraryPoem[] {
  const all = pages.flatMap((lines, p) => lines.map((l) => ({ ...l, p: p + 1 })));
  const body = (h: number) => h >= 12 && h < 15.5;
  const heads = (h: number) => h >= 15.5;
  const out: LibraryPoem[] = [];
  let book = '';
  let year: string | undefined;
  let cur: LibraryPoem | null = null;
  let stanza: string[] = [];
  let lastY: number | null = null;
  let lastP = 0;
  let pendingHead: string[] = [];
  const close = () => {
    if (!cur) return;
    if (stanza.length) cur.stanzas.push(stanza);
    stanza = [];
    if (cur.stanzas.some((s) => s.length)) out.push(cur);
    cur = null;
  };
  // Nombres de libro: la letra más grande de la página (con su año, que a veces viene antes)
  const bookPages = new Map<number, { title: string[]; year?: string }>();
  for (const l of all) {
    if (l.h < 17.5) continue;
    const b = bookPages.get(l.p) ?? { title: [] };
    if (YEAR.test(l.t.trim())) b.year = l.t.replace(/[()\s]/g, '');
    else b.title.push(l.t.trim());
    bookPages.set(l.p, b);
  }
  for (let i = 0; i < all.length; i++) {
    const l = all[i];
    const t = l.t.trim();
    if (!t) continue;
    if (l.h < 11.5) continue; // números de página, notas
    if (l.h >= 17.5) {
      const b = bookPages.get(l.p);
      if (b?.title.length && b.year && b.title[0] === t) {
        close();
        book = b.title.join(' ');
        year = b.year;
      }
      continue;
    }
    // Poemas numerados (Árbol de Diana): un número solo, centrado
    const nx = all[i + 1];
    if (body(l.h) && /^\d{1,2}$/.test(t) && l.x > 230 && (!nx || nx.p !== l.p || l.y - nx.y > l.h * 3)) {
      close();
      cur = { id: '', author, book: book || 'Poemas', year, title: t, stanzas: [], page: l.p };
      lastY = null;
      continue;
    }
    if (heads(l.h)) {
      // ¿Es el nombre de un libro? (títulos seguidos de «(1962)»)
      const next = all[i + 1];
      if (YEAR.test(t)) {
        if (pendingHead.length && !pendingHead.every((x) => ROMAN.test(x))) {
          close();
          book = pendingHead.join(' ').replace(/\s+/g, ' ');
          year = t.replace(/[()\s]/g, '');
        }
        pendingHead = [];
        continue;
      }
      if (ROMAN.test(t) || t === '****') {
        pendingHead.push(t);
        continue;
      }
      if (next && heads(next.h) && YEAR.test(next.t.trim())) {
        pendingHead.push(t);
        continue;
      }
      if (next && heads(next.h) && !YEAR.test(next.t.trim()) && all[i + 2] && heads(all[i + 2].h) && YEAR.test(all[i + 2].t.trim())) {
        pendingHead.push(t);
        continue;
      }
      // Título de poema (puede ocupar dos líneas)
      if (cur && !cur.stanzas.length && !stanza.length && cur.page === l.p) {
        cur.title = `${cur.title} ${t}`;
        continue;
      }
      close();
      pendingHead = [];
      cur = { id: `p${out.length + 1}`, author, book: book || 'Poemas', year, title: t, stanzas: [], page: l.p };
      lastY = null;
      continue;
    }
    if (!body(l.h) || !cur) continue;
    if (YEAR.test(t)) continue;
    // Dedicatorias y epígrafes entre paréntesis justo debajo del título
    if (!cur.stanzas.length && !stanza.length && /^\(/.test(t)) {
      cur.note = t;
      continue;
    }
    if (cur.note && !cur.stanzas.length && !stanza.length && !cur.note.includes(')')) {
      cur.note += ` ${t}`;
      continue;
    }
    // Salto de estrofa: hueco grande entre líneas de la misma página
    if (lastY !== null && lastP === l.p && lastY - l.y > l.h * 1.9 && stanza.length) {
      cur.stanzas.push(stanza);
      stanza = [];
    }
    stanza.push(t);
    lastY = l.y;
    lastP = l.p;
  }
  close();
  const slug = author.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/\s+/).pop() || 'poema';
  return out.map((p, k) => ({ ...joinProse(p), id: `${slug}-${String(k + 1).padStart(3, '0')}`, title: p.title.replace(/\s+/g, ' ').trim() }));
}

/** Poemas en prosa: las líneas largas son párrafos cortados por el ancho de la página → se unen. */
function joinProse<P extends Poem>(p: P): P {
  const lines = p.stanzas.flat();
  const long = lines.filter((x) => x.length >= 48).length;
  if (lines.length < 4 || long / lines.length < 0.6) return p;
  const paras: string[] = [];
  for (const s of p.stanzas) {
    let cur = '';
    for (const line of s) {
      cur = cur ? (cur.endsWith('-') ? cur.slice(0, -1) + line : `${cur} ${line}`) : line;
      // Fin de párrafo: línea corta que acaba en punto
      if (line.length < 48 && /[.?!…:]["»”)]?$/.test(line)) {
        paras.push(cur);
        cur = '';
      }
    }
    if (cur) paras.push(cur);
  }
  return { ...p, prose: true, stanzas: paras.map((x) => [x]) };
}

const clean = (s: string) => s.replace(/\s+/g, ' ').replace(/\s([,.;:!?])/g, '$1').trim();
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

/**
 * Frases para Foco: oraciones completas de los poemas (empiezan con mayúscula y acaban en punto, ¿?, ¡!),
 * de 5 a 28 palabras; y estrofas cortas que son un poema entero.
 */
export function phrasesOf(poems: Poem[]): { text: string; poem: string; book: string }[] {
  const out: { text: string; poem: string; book: string }[] = [];
  const seen = new Set<string>();
  const per = new Map<string, number>();
  const add = (text: string, p: Poem) => {
    const k = text.toLowerCase();
    if (seen.has(k) || (per.get(p.id) ?? 0) >= 4) return;
    per.set(p.id, (per.get(p.id) ?? 0) + 1);
    seen.add(k);
    out.push({ text, poem: p.title, book: p.book });
  };
  for (const p of poems) {
    const lines = p.stanzas.flat();
    const all = clean(lines.join(' '));
    // Poema entero muy corto
    if (lines.length >= 2 && lines.length <= 4 && words(all) >= 5 && words(all) <= 30 && /[.?!…]$/.test(all)) {
      add(p.stanzas.map((s) => s.join(' / ')).join(' // ').replace(/\s+\/\s+/g, '\n').replace(/\n\/\/\n|\s\/\/\s/g, '\n'), p);
      continue;
    }
    // Oraciones completas (respetando los saltos de verso)
    for (const s of p.stanzas) {
      const text = s.join('\n');
      const parts = text.match(/[^.?!…]+(?:[.?!…]+["»”)]?|$)/g) ?? [];
      for (const raw of parts) {
        const sen = raw.replace(/^\s+/, '').replace(/\s+$/, '');
        if (!/[.?!…]["»”)]?$/.test(sen)) continue; // incompleta
        const first = sen.replace(/^[¿¡"«(—–-]+/, '');
        if (!/^[A-ZÁÉÍÓÚÑ]/.test(first)) continue; // empieza a mitad de frase
        const flat = clean(sen.replace(/\n/g, ' '));
        const n = words(flat);
        if (n < 5 || n > 24) continue;
        if (sen.split('\n').length > 4) continue;
        add(sen.split('\n').map((x) => x.trim()).join('\n'), p);
      }
    }
  }
  return out;
}

/** Poemas que caben bien en una notificación (cortos y completos). */
export function shortPoems<P extends Poem>(poems: P[], maxLines = 10, maxChars = 420): P[] {
  return poems.filter((p) => {
    const lines = p.stanzas.flat();
    const chars = lines.join(' ').length;
    return lines.length >= 2 && lines.length <= maxLines && chars <= maxChars && chars >= 40;
  });
}

/** Texto de un poema para mostrarlo (versos en líneas, estrofas separadas). */
export const poemText = (p: Pick<Poem, 'stanzas'>) => p.stanzas.map((s) => s.join('\n')).join('\n\n');
