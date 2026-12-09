import { useRef, useState } from 'react';
import { FileText, Image as ImageIcon, Link2, X } from 'lucide-react';
import type { Attachment } from '../domain/types';
import { uid, useStore } from '../store/store';
import { Modal, toast } from './ui';
import { Media, openMedia, uploadMedia } from '../lib/media';
import { notifyPartner } from '../lib/notify';

export function AttachmentChips({ items, onRemove }: { items: Attachment[]; onRemove?: (id: string) => void }) {
  if (!items.length) return null;
  return (
    <div className="atts">
      {items.map((a) => (
        <span className="att" key={a.id}>
          {a.kind === 'image' ? <Media src={a.url} alt="" /> : a.kind === 'link' ? <Link2 size={14} /> : <FileText size={14} />}
          {a.kind === 'link' ? (
            <a href={a.url} target="_blank" rel="noreferrer"><span>{a.name}</span></a>
          ) : (
            <button type="button" className="att-open" onClick={() => void openMedia(a.url)}><span>{a.name}</span></button>
          )}
          {onRemove && (
            <button onClick={() => onRemove(a.id)} aria-label={`Quitar ${a.name}`}>
              <X />
            </button>
          )}
        </span>
      ))}
    </div>
  );
}

export function AttachButtons({ onAdd }: { onAdd: (a: Attachment) => void }) {
  const img = useRef<HTMLInputElement>(null);
  const doc = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pick = async (files: FileList | null, kind: 'image' | 'pdf') => {
    setBusy(true);
    for (const f of Array.from(files ?? [])) {
      if (f.size > 10_000_000) {
        toast(`${f.name}: máximo 10 MB por archivo`);
        continue;
      }
      try {
        const url = await uploadMedia(f);
        onAdd({ id: uid(), name: f.name, kind: f.type === 'application/pdf' ? 'pdf' : f.type.startsWith('image/') ? 'image' : 'file', url });
      } catch {
        toast(`No se pudo subir ${f.name}`);
      }
    }
    setBusy(false);
    if (img.current) img.current.value = '';
    if (doc.current) doc.current.value = '';
  };
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
      <input ref={img} type="file" accept="image/*" multiple hidden onChange={(e) => pick(e.target.files, 'image')} />
      <input ref={doc} type="file" accept="application/pdf,.pdf,.doc,.docx,.txt" hidden onChange={(e) => pick(e.target.files, 'pdf')} />
      {busy && <span className="muted" style={{ fontSize: 13 }}>Subiendo…</span>}
      <button type="button" className="btn sm" disabled={busy} onClick={() => img.current?.click()}><ImageIcon />Foto</button>
      <button type="button" className="btn sm" onClick={() => doc.current?.click()}><FileText />PDF</button>
      {link === null ? (
        <button type="button" className="btn sm" onClick={() => setLink('')}><Link2 />Enlace</button>
      ) : (
        <form
          style={{ display: 'flex', gap: 6, flex: '1 1 220px' }}
          onSubmit={(e) => {
            e.preventDefault();
            const v = link.trim();
            if (!v) return setLink(null);
            const url = /^https?:\/\//i.test(v) ? v : `https://${v}`;
            let name = v;
            try { name = new URL(url).hostname.replace(/^www\./, ''); } catch { /* deja el texto */ }
            onAdd({ id: uid(), name, kind: 'link', url });
            setLink(null);
          }}
        >
          <input className="input" style={{ minHeight: 34, padding: '4px 12px' }} autoFocus placeholder="canva.com/…" value={link} onChange={(e) => setLink(e.target.value)} />
          <button className="btn sm primary">Añadir</button>
        </form>
      )}
    </div>
  );
}

export function FlashComposer({ onDone, autoFocus }: { onDone?: () => void; autoFocus?: boolean }) {
  const { api } = useStore();
  const [text, setText] = useState('');
  const [atts, setAtts] = useState<Attachment[]>([]);
  const save = () => {
    if (!text.trim() && !atts.length) return;
    api.addFlash(text.trim(), atts);
    if (text.trim()) notifyPartner({ type: 'idea', text: text.trim() });
    setText('');
    setAtts([]);
    toast('Idea guardada');
    onDone?.();
  };
  return (
    <div className="flash-compose">
      <textarea
        className="textarea"
        placeholder="Escribe la idea, el recordatorio o lo que no queráis olvidar…"
        value={text}
        autoFocus={autoFocus}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save();
        }}
      />
      <AttachmentChips items={atts} onRemove={(id) => setAtts(atts.filter((a) => a.id !== id))} />
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <AttachButtons onAdd={(a) => setAtts((x) => [...x, a])} />
        <button className="btn primary" onClick={save} disabled={!text.trim() && !atts.length}>Guardar</button>
      </div>
    </div>
  );
}

export function FlashSheet({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Idea Flash" sub="Se guarda sin clasificar; luego la convertís en tarea o idea." onClose={onClose}>
      <FlashComposer onDone={onClose} autoFocus />
    </Modal>
  );
}
