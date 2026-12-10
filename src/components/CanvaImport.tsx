// Coger fotos de Canva para el Creador: las páginas sin texto (sin usar) van a crear historias,
// y las ya hechas se guardan como ejemplos para que Banano aprenda (solo las que no había visto).
import { useEffect, useRef, useState } from 'react';
import { Check, ExternalLink, FileArchive, Link2, Loader2, Search } from 'lucide-react';
import type { AppState, Client, StoryKit } from '../domain/types';
import { apiFetch } from '../lib/notify';
import { cloudEnabled } from '../lib/supabase';
import { uploadMedia } from '../lib/media';
import { sortStoryPages } from '../lib/assistant';
import { thumbB64 } from '../lib/storyRender';
import { Modal, toast } from './ui';

interface Page { file: File; url: string; hash: string; done: boolean; known: boolean; n: number }
interface Design { id: string; title: string; pages?: number; thumb?: string }

async function post<T>(path: string, body?: unknown): Promise<T> {
  const r = await apiFetch(path, body ?? {});
  if (!r) throw new Error('Inicia sesión para usar Canva.');
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `Error ${r.status}`);
  return j as T;
}

export const canvaStatus = () => (cloudEnabled ? post<{ configured: boolean; connected: boolean }>('/api/canva/status').catch(() => ({ configured: false, connected: false })) : Promise.resolve({ configured: false, connected: false }));
export const canvaDesignInfo = (id: string) => post<{ id: string; title: string; pages?: number }>('/api/canva/design', { link: id });

/** Huella de una imagen (8×8 en grises): igual para la misma foto aunque cambie el tamaño o la compresión. */
async function imageHash(src: Blob): Promise<string> {
  const bmp = await createImageBitmap(src);
  const c = document.createElement('canvas');
  c.width = 9;
  c.height = 8;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(bmp, 0, 0, 9, 8);
  bmp.close();
  const d = x.getImageData(0, 0, 9, 8).data;
  let bits = '';
  for (let y = 0; y < 8; y++)
    for (let i = 0; i < 8; i++) {
      const a = (y * 9 + i) * 4;
      const b = a + 4;
      bits += d[a] + d[a + 1] + d[a + 2] > d[b] + d[b + 1] + d[b + 2] ? '1' : '0';
    }
  let hex = '';
  for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  return hex;
}
const near = (a: string, b: string) => {
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    let v = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (v) { diff += v & 1; v >>= 1; }
  }
  return diff <= 4;
};

/** Saca las imágenes de lo subido (ZIP exportado de Canva o imágenes sueltas), en orden. */
async function filesFrom(list: FileList | File[]): Promise<File[]> {
  const out: File[] = [];
  for (const f of Array.from(list)) {
    if (/\.zip$/i.test(f.name) || f.type === 'application/zip') {
      const { unzipSync } = await import('fflate');
      const z = unzipSync(new Uint8Array(await f.arrayBuffer()));
      for (const [name, data] of Object.entries(z)) {
        if (!/\.(jpe?g|png|webp)$/i.test(name) || name.startsWith('__MACOSX')) continue;
        const type = /\.png$/i.test(name) ? 'image/png' : /\.webp$/i.test(name) ? 'image/webp' : 'image/jpeg';
        out.push(new File([data], name.split('/').pop() ?? name, { type }));
      }
    } else if (f.type.startsWith('image/')) out.push(f);
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true }));
}

export function CanvaImport({ client, kit, setKit, state, today, onAdd, onClose, onlyNew }: {
  client: Client; kit: StoryKit; setKit: (p: Partial<StoryKit>) => void; state: AppState; today: string;
  onAdd: (files: File[]) => void; onClose: () => void; onlyNew?: boolean;
}) {
  const [st, setSt] = useState<{ configured: boolean; connected: boolean } | null>(null);
  const [link, setLink] = useState(kit.canva?.id ? `https://www.canva.com/design/${kit.canva.id}/` : '');
  const [query, setQuery] = useState(client.name);
  const [designs, setDesigns] = useState<Design[] | null>(null);
  const [busy, setBusy] = useState('');
  const [pages, setPages] = useState<Page[] | null>(null);
  const [design, setDesign] = useState<{ id: string; title?: string; pages?: number } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => { void canvaStatus().then(setSt); }, []);
  useEffect(() => () => pages?.forEach((p) => URL.revokeObjectURL(p.url)), [pages]);
  // Si se abre para las páginas nuevas, se traen solas
  useEffect(() => {
    if (onlyNew && st?.connected && kit.canva?.id && !pages && !busy) void fromCanva(kit.canva.id, true);
  }, [onlyNew, st?.connected]); // eslint-disable-line react-hooks/exhaustive-deps

  const sort = async (files: File[]) => {
    if (!files.length) throw new Error('No hay imágenes.');
    const seen = kit.seen ?? [];
    const list: Page[] = [];
    for (let i = 0; i < files.length; i++) {
      setBusy(`Mirando las fotos… ${i + 1}/${files.length}`);
      const hash = await imageHash(files[i]).catch(() => `x${i}${Date.now()}`);
      list.push({ file: files[i], url: URL.createObjectURL(files[i]), hash, done: false, known: seen.some((s) => near(s, hash)), n: i + 1 });
    }
    if (cloudEnabled) {
      setBusy('Banano está separando las hechas de las vacías…');
      const thumbs: string[] = [];
      for (const p of list) thumbs.push(await thumbB64(p.url, 300));
      const done = await sortStoryPages(state, today, thumbs).catch((e) => { toast('Banano no ha podido separarlas: marcadlas vosotros. (' + (e as Error).message + ')'); return list.map(() => false); });
      done.forEach((d, i) => { list[i].done = d; });
    }
    setPages(list);
  };

  const run = async (fn: () => Promise<void>) => {
    try { await fn(); } catch (e) { toast((e as Error).message); } finally { setBusy(''); }
  };
  const fromFiles = (fl: FileList | null) => fl?.length && run(async () => { setBusy('Abriendo…'); await sort(await filesFrom(fl)); });
  const fromCanva = (idOrLink: string, newOnly = false) => run(async () => {
    setBusy('Buscando el diseño en Canva…');
    const d = await canvaDesignInfo(idOrLink);
    setDesign(d);
    const from = newOnly && kit.canva?.id === d.id ? (kit.canva.pages ?? 0) + 1 : 1;
    const want = d.pages && from > 1 ? Array.from({ length: Math.max(0, d.pages - from + 1) }, (_, i) => from + i) : undefined;
    if (want && !want.length) { toast('No hay páginas nuevas en Canva.'); return; }
    setBusy(`Canva está exportando ${want ? want.length : d.pages ?? ''} páginas… (puede tardar un poco)`);
    const { urls } = await post<{ urls: string[] }>('/api/canva/export', { id: d.id, pages: want });
    const files: File[] = [];
    for (let i = 0; i < urls.length; i++) {
      setBusy(`Descargando ${i + 1}/${urls.length}…`);
      const r = await apiFetch('/api/canva/file', { url: urls[i] });
      if (!r?.ok) throw new Error('No se ha podido descargar una página de Canva.');
      files.push(new File([await r.blob()], `canva-${String((want?.[i] ?? i + 1)).padStart(3, '0')}.jpg`, { type: 'image/jpeg' }));
    }
    await sort(files);
  });
  const search = () => run(async () => {
    setBusy('Buscando…');
    setDesigns((await post<{ designs: Design[] }>('/api/canva/designs', { query })).designs);
  });
  const connect = () => run(async () => {
    const { url } = await post<{ url: string }>('/api/canva/connect');
    location.href = url;
  });

  const finish = () => run(async () => {
    if (!pages) return;
    const empty = pages.filter((p) => !p.done && !p.known);
    const fresh = pages.filter((p) => p.done && !p.known);
    const refs = [...kit.refs];
    for (let i = 0; i < fresh.length; i++) {
      setBusy(`Guardando las hechas como ejemplos… ${i + 1}/${fresh.length}`);
      refs.push(await uploadMedia(fresh[i].file, 1080));
    }
    const seen = [...(kit.seen ?? []), ...pages.filter((p) => !p.known).map((p) => p.hash)].slice(-600);
    setKit({
      refs: refs.slice(-120), seen, fresh: (kit.fresh ?? 0) + fresh.length,
      ...(design ? { canva: { id: design.id, title: design.title, pages: Math.max(design.pages ?? 0, kit.canva?.id === design.id ? kit.canva.pages ?? 0 : 0), at: new Date().toISOString() } } : {}),
    });
    if (empty.length) onAdd(empty.map((p) => p.file));
    toast([empty.length ? `${empty.length} fotos sin usar al Creador` : '', fresh.length ? `${fresh.length} hechas nuevas guardadas como ejemplos` : ''].filter(Boolean).join(' · ') || 'Nada nuevo.');
    onClose();
  });

  const nEmpty = pages?.filter((p) => !p.done && !p.known).length ?? 0;
  const nFresh = pages?.filter((p) => p.done && !p.known).length ?? 0;
  const nKnown = pages?.filter((p) => p.known).length ?? 0;

  return (
    <Modal title="Coger fotos de Canva" onClose={onClose} wide
      footer={pages ? (
        <>
          <button className="btn" onClick={() => setPages(null)} disabled={!!busy}>Atrás</button>
          <button className="btn primary" disabled={!!busy || (!nEmpty && !nFresh)} onClick={finish}>
            {busy ? <Loader2 className="spin" /> : <Check />}
            {[nEmpty ? `Crear con ${nEmpty} sin usar` : '', nFresh ? `guardar ${nFresh} hechas` : ''].filter(Boolean).join(' y ') || 'Nada nuevo'}
          </button>
        </>
      ) : undefined}
    >
      {busy && <p className="note" style={{ marginTop: 0 }}><Loader2 className="spin" /> {busy}</p>}
      {!pages ? (
        <div className="form cv-src">
          <section className="cv-box">
            <h3><Link2 /> Desde Canva</h3>
            {!cloudEnabled ? (
              <p className="muted">En la vista previa no se puede conectar Canva.</p>
            ) : !st ? (
              <p className="muted"><Loader2 className="spin" /> Comprobando…</p>
            ) : !st.configured ? (
              <p className="muted">Falta dejar Canva preparado una vez (lo hacemos juntos). Mientras, subid lo exportado de Canva aquí al lado.</p>
            ) : !st.connected ? (
              <button className="btn primary" onClick={connect} disabled={!!busy}><ExternalLink />Conectar Canva</button>
            ) : (
              <>
                <div className="cv-row">
                  <input className="input" value={link} onChange={(e) => setLink(e.target.value)} placeholder="Pega el enlace del diseño de historias" />
                  <button className="btn primary" disabled={!link.trim() || !!busy} onClick={() => fromCanva(link)}>Traer</button>
                </div>
                {kit.canva?.id && <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>Enlazado: {kit.canva.title ?? 'diseño de historias'} · {kit.canva.pages ?? '?'} páginas la última vez. Con «Traer» se separan solas las nuevas.</p>}
                <div className="cv-row">
                  <input className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar diseño" onKeyDown={(e) => e.key === 'Enter' && search()} />
                  <button className="btn" onClick={search} disabled={!!busy}><Search />Buscar</button>
                </div>
                {designs && (
                  <div className="cv-designs">
                    {designs.length ? designs.map((d) => (
                      <button key={d.id} className="cv-design" onClick={() => { setLink(`https://www.canva.com/design/${d.id}/`); void fromCanva(d.id); }} disabled={!!busy}>
                        {d.thumb ? <img src={d.thumb} alt="" /> : <span />}
                        <b>{d.title}</b><small>{d.pages ? `${d.pages} páginas` : ''}</small>
                      </button>
                    )) : <p className="muted">No sale nada con ese nombre.</p>}
                  </div>
                )}
              </>
            )}
          </section>
          <section className="cv-box">
            <h3><FileArchive /> Lo exportado de Canva</h3>
            <p className="muted" style={{ marginTop: 0 }}>En Canva: Compartir → Descargar → JPG, todas las páginas. Soltad aquí el ZIP (o las fotos).</p>
            <button className="btn" onClick={() => input.current?.click()} disabled={!!busy}><FileArchive />Elegir ZIP o fotos</button>
            <input ref={input} type="file" accept=".zip,application/zip,image/*" multiple hidden onChange={(e) => { void fromFiles(e.target.files); e.target.value = ''; }} />
          </section>
        </div>
      ) : (
        <>
          <p className="muted" style={{ marginTop: 0 }}>
            {pages.length} páginas: <b>{nEmpty} sin usar</b> (para crear) · <b>{nFresh} hechas nuevas</b> (ejemplos para Banano){nKnown ? ` · ${nKnown} ya las teníamos` : ''}. Tocad una para cambiarla de grupo.
            {!cloudEnabled && ' En la vista previa Banano no las separa: marcad vosotros las hechas.'}
          </p>
          <div className="cv-grid">
            {pages.map((p, i) => (
              <button key={p.hash + i} className={`cv-page${p.known ? ' known' : p.done ? ' done' : ' empty'}`} onClick={() => setPages(pages.map((x, j) => (j === i ? (x.known ? { ...x, known: false } : { ...x, done: !x.done }) : x)))}>
                <img src={p.url} alt="" />
                <small>{p.known ? 'Ya la teníamos' : p.done ? 'Hecha · ejemplo' : 'Sin usar · crear'}</small>
              </button>
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}
