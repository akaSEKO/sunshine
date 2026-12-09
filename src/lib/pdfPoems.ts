// Lee un PDF de poesía en el propio dispositivo (pdf.js) y lo convierte en poemas.
import type { LibraryPoem, PdfLine } from '../domain/poems';
import { parsePoems } from '../domain/poems';

export async function readPoemsPdf(file: File, author: string, onProgress?: (p: number) => void): Promise<LibraryPoem[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const workerUrl = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages: PdfLine[][] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    const lines: PdfLine[] = [];
    let cur: PdfLine | null = null;
    for (const it of tc.items as any[]) {
      if (!('str' in it)) continue;
      const y = Math.round(it.transform[5]);
      const x = Math.round(it.transform[4]);
      const h = Math.round(it.height || Math.abs(it.transform[3]));
      if (cur && Math.abs(cur.y - y) <= 2) cur.t += it.str;
      else {
        if (cur) lines.push(cur);
        cur = { y, x, h, t: it.str };
      }
      if (it.hasEOL) {
        if (cur) lines.push(cur);
        cur = null;
      }
    }
    if (cur) lines.push(cur);
    pages.push(lines.map((l) => ({ ...l, t: l.t.replace(/\s+/g, ' ').trim() })).filter((l) => l.t));
    onProgress?.(i / doc.numPages);
  }
  return parsePoems(pages, author);
}
