// Ajustes → Poesía: leer el PDF de la poesía completa y guardar sus poemas (para Foco y el poema del día).
import { useMemo, useRef, useState } from 'react';
import { BookOpen, FileUp, Trash2 } from 'lucide-react';
import { useStore } from '../store/store';
import { phrasesOf, shortPoems } from '../domain/poems';
import { readPoemsPdf } from '../lib/pdfPoems';
import { toast } from './ui';

export const PIZARNIK = 'Alejandra Pizarnik';

export function PoetryLibrary() {
  const { state, api } = useStore();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const poems = useMemo(() => state.library.filter((p) => p.author === PIZARNIK), [state.library]);
  const phrases = useMemo(() => phrasesOf(poems).length, [poems]);
  const daily = useMemo(() => shortPoems(poems).length, [poems]);
  const books = useMemo(() => {
    const m = new Map<string, { year?: string; n: number }>();
    for (const p of poems) m.set(p.book, { year: p.year, n: (m.get(p.book)?.n ?? 0) + 1 });
    return [...m];
  }, [poems]);

  const read = async (file?: File) => {
    if (!file) return;
    setBusy(0);
    try {
      const list = await readPoemsPdf(file, PIZARNIK, (p) => setBusy(p));
      if (list.length < 5) {
        toast('No he encontrado poemas en ese PDF');
        return;
      }
      api.setLibrary(PIZARNIK, list);
      toast(`Guardados ${list.length} poemas de Alejandra Pizarnik`);
    } catch {
      toast('No he podido leer el PDF');
    } finally {
      setBusy(null);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <>
      <p className="muted" style={{ marginTop: 0, fontSize: 13.5 }}>
        Sube el PDF de la <i>Poesía completa</i> de Alejandra Pizarnik. Sunshine lo lee en este dispositivo, separa los poemas y los guarda para los dos:
        de ahí salen las frases de Foco y el poema de cada mañana (8:30).
      </p>
      <input ref={input} type="file" accept="application/pdf" hidden onChange={(e) => void read(e.target.files?.[0])} />
      {busy !== null ? (
        <div className="lib-busy">
          <span>Leyendo el PDF… {Math.round(busy * 100)}%</span>
          <div className="bar"><i style={{ width: `${Math.round(busy * 100)}%` }} /></div>
        </div>
      ) : poems.length ? (
        <div className="lib-card">
          <BookOpen />
          <div>
            <b>{PIZARNIK}</b>
            <span>{poems.length} poemas · {phrases} frases para Foco · {daily} poemas para las mañanas</span>
          </div>
        </div>
      ) : null}
      {books.length > 0 && (
        <div className="lib-books">
          {books.map(([b, x]) => (
            <span key={b} className="chip">{b.charAt(0) + b.slice(1).toLowerCase()}{x.year ? ` · ${x.year}` : ''} · {x.n}</span>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn primary" disabled={busy !== null} onClick={() => input.current?.click()}><FileUp />{poems.length ? 'Volver a leer el PDF' : 'Subir el PDF'}</button>
        {poems.length > 0 && <button className="btn ghost danger" onClick={() => { api.clearLibrary(PIZARNIK); toast('Poemas quitados'); }}><Trash2 />Quitar</button>}
      </div>
    </>
  );
}
