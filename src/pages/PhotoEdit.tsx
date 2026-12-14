import { BackLink } from '../components/ui';
import { openComposer } from '../components/Composer';
import { useRef, useState } from 'react';
import { CalendarCheck, Check, Copy, ImagePlus, MessageCircle, Palette, X } from 'lucide-react';
import { useStore } from '../store/store';
import type { Client } from '../domain/types';
import { plannerUrl } from '../lib/metricool';
import { go } from '../router';
import { toast } from '../components/ui';

/** Convierte la foto a PNG (lo que acepta el portapapeles del iPhone). */
async function toPng(file: File): Promise<Blob> {
  if (file.type === 'image/png') return file;
  const bmp = await createImageBitmap(file);
  const max = 2560;
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('png'))), 'image/png'));
}

function BrandCard({ c }: { c: Client }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const pickFile = (f?: File | null) => {
    if (!f) return;
    if (preview) URL.revokeObjectURL(preview);
    setFile(f);
    setPreview(URL.createObjectURL(f));
    setCopied(false);
  };

  const missing = () => {
    toast(`Falta el enlace de la conversación de ${c.name}. Pégalo en Ajustes → Clientes: plantillas y enlaces.`);
    go({ name: 'ajustes' });
  };
  const copy = async () => {
    if (!file) return;
    try {
      // Safari necesita que la copia empiece dentro del toque: se le pasa la promesa
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': toPng(file) })]);
      setCopied(true);
      toast('Foto copiada. Ahora abre ChatGPT y pégala en el cuadro de texto.');
    } catch {
      setCopied(true);
      toast('No se ha podido copiar: en ChatGPT adjúntala con el +');
    }
  };

  return (
    <section className={`card photo-card sw-${c.swatch}`}>
      <div className="photo-h">
        <h2>{c.name}</h2>
        {c.chatgptPhotoUrl ? <span className="pill ok"><Check />Conversación enlazada</span> : <span className="pill warn">Falta el enlace</span>}
      </div>
      <div className="photo-body">
        <button className={`photo-drop${preview ? "" : " empty"}`} onClick={() => input.current?.click()} aria-label={`Elegir foto para ${c.name}`}>
          {preview ? <img src={preview} alt="" /> : <><ImagePlus /><span>Elegir foto</span></>}
        </button>
        {preview && (
          <button className="photo-x" aria-label="Quitar foto" onClick={() => { setFile(null); setPreview(null); setCopied(false); }}><X /></button>
        )}
        <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      <div className="photo-actions">
        {file && !copied ? (
          <button className="btn primary" onClick={copy}><Copy />1 · Copiar foto</button>
        ) : c.chatgptPhotoUrl ? (
          <a className="btn primary" href={c.chatgptPhotoUrl} target="_blank" rel="noopener noreferrer"><MessageCircle />{file ? '2 · Abrir ChatGPT y pegar' : 'Abrir el editor en ChatGPT'}</a>
        ) : (
          <button className="btn primary" onClick={missing}><MessageCircle />Enlazar conversación de ChatGPT</button>
        )}
        <div className="photo-row">
          {c.canvaFeed && <a className="btn sm canva" href={c.canvaFeed} target="_blank" rel="noopener noreferrer"><Palette />Canva</a>}
          <button type="button" className="btn sm mc-btn" onClick={() => openComposer({ clientId: c.id })}><CalendarCheck />Programar en Metricool</button>
        </div>
      </div>
    </section>
  );
}

export default function PhotoEdit() {
  const { state } = useStore();
  const clients = state.clients.filter((c) => !c.archived);
  return (
    <>
      <BackLink to={{ name: 'creador' }}>Creador</BackLink>
      <div className="page-head">
        <div>
          <h1>Edición de foto</h1>
        </div>
      </div>
      <ol className="photo-steps">
        <li><b>1</b><span>Elegid la foto en su marca y tocad <em>Copiar foto</em>.</span></li>
        <li><b>2</b><span><em>Abrir ChatGPT y pegar</em>: pedid los retoques («menos brillo»…) y descargadla.</span></li>
        <li><b>3</b><span>Volved aquí y tocad <em>Programar en Metricool</em>.</span></li>
      </ol>
      <div className="photo-grid">
        {clients.map((c) => <BrandCard key={c.id} c={c} />)}
      </div>
    </>
  );
}
