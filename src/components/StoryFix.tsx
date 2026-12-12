// «Esta no me gusta»: se tocan las partes que fallan (salen números amarillos), se dice qué pasa en cada una
// y Banano la rehace. Se repite hasta «Ya me gusta». Lo que aprende sirve para las siguientes.
import { useEffect, useRef, useState } from 'react';
import { Check, Loader2, RotateCcw, Sparkles, X } from 'lucide-react';
import type { StoryDesign, StoryTemplate } from '../domain/types';
import { useStore } from '../store/store';
import { Modal, toast } from './ui';
import { useStoryImage } from './StoryCanvas';
import { drawStory, loadStoryFonts } from '../lib/storyRender';
import { fixStory } from '../lib/assistant';
import { applyTemplateFix } from '../lib/storySchedule';
import { cloudEnabled } from '../lib/supabase';
import { ui } from '../lib/uisound';

interface Pin { n: number; x: number; y: number; text: string }
type Logo = Parameters<typeof drawStory>[4];

const W = 540;
const H = 960;

export function StoryFix({ clientId, file, t, logo, design, lessons, onClose, onApply, onLike }: {
  clientId: string;
  file: File | Blob;
  t: StoryTemplate;
  logo: Logo;
  design: StoryDesign;
  lessons: string[];
  onClose: () => void;
  /** Banano la ha rehecho: el diseño nuevo, y la plantilla si el fallo era de todas, y lo aprendido */
  onApply: (d: StoryDesign, tpl: StoryTemplate | null, lesson?: string) => void;
  onLike: (d: StoryDesign) => void;
}) {
  const { state, today } = useStore();
  const img = useStoryImage(file, 1400);
  const cv = useRef<HTMLCanvasElement>(null);
  const [d, setD] = useState(design);
  const [tpl, setTpl] = useState(t);
  const [pins, setPins] = useState<Pin[]>([]);
  const [general, setGeneral] = useState('');
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(1);
  const [said, setSaid] = useState<string[]>([]);
  const [prev, setPrev] = useState<{ d: StoryDesign; tpl: StoryTemplate } | null>(null);

  useEffect(() => {
    if (!img || !cv.current) return;
    let alive = true;
    void loadStoryFonts(tpl).then(() => {
      if (alive && cv.current) drawStory(cv.current, img as any, tpl, d, logo, W / 1080);
    });
    return () => { alive = false; };
  }, [img, tpl, d, logo]);

  const addPin = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('.sfx-pin')) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    ui('tap');
    setPins((p) => [...p, { n: (p[p.length - 1]?.n ?? 0) + 1, x, y, text: '' }]);
    setTimeout(() => document.querySelector<HTMLInputElement>('.sfx-list li:last-child input')?.focus(), 30);
  };

  /** La imagen con los números encima, tal como la ven ellos, para Banano. */
  const shot = () => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d')!;
    g.drawImage(cv.current!, 0, 0, W, H);
    for (const p of pins) {
      const x = p.x * W;
      const y = p.y * H;
      g.beginPath();
      g.arc(x, y, 17, 0, Math.PI * 2);
      g.fillStyle = '#ffd60a';
      g.fill();
      g.lineWidth = 3;
      g.strokeStyle = '#111';
      g.stroke();
      g.fillStyle = '#111';
      g.font = '700 18px Montserrat, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(p.n), x, y + 1);
    }
    return c.toDataURL('image/jpeg', 0.82).split(',')[1];
  };

  const redo = async () => {
    if (!pins.length && !general.trim()) return toast('Toca la imagen donde falla algo y di qué pasa.');
    if (!cv.current) return;
    setBusy(true);
    try {
      const r = await fixStory(state, today, clientId, shot(), d, tpl, pins, general.trim(), lessons);
      const nd: StoryDesign = { ...d, top: r.top, bottom: r.bottom, logo: r.logo ?? d.logo };
      const nt = r.template && Object.keys(r.template).length ? applyTemplateFix(tpl, r.template) : null;
      setPrev({ d, tpl });
      setD(nd);
      if (nt) setTpl(nt);
      setSaid((s) => [...s, r.changes]);
      setPins([]);
      setGeneral('');
      setRound((n) => n + 1);
      onApply(nd, nt, r.lesson?.trim() || undefined);
      ui('pick');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={round > 1 ? `Esta no me gusta · vuelta ${round}` : 'Esta no me gusta'}
      sub="Toca donde falla algo: sale un número. Di qué pasa y Banano la rehace."
      onClose={onClose}
      cls="sc-modal sfx-modal"
      footer={
        <>
          {prev && <button className="btn ghost left" disabled={busy} onClick={() => { setD(prev.d); setTpl(prev.tpl); setPrev(null); onApply(prev.d, prev.tpl === t ? null : prev.tpl); }}><RotateCcw />Como estaba</button>}
          <button className="btn" onClick={onClose}>Cerrar</button>
          <button className="btn" disabled={busy || !cloudEnabled} title={cloudEnabled ? undefined : 'En la vista previa Banano no puede rehacerla'} onClick={() => void redo()}>
            {busy ? <Loader2 className="spin" /> : <Sparkles />}Rehazla
          </button>
          <button className="btn primary" disabled={busy} onClick={() => { ui('pick'); onLike(d); }}><Check />Ya me gusta</button>
        </>
      }
    >
      <div className="sfx">
        <div className="sfx-stage" onClick={addPin}>
          <canvas ref={cv} width={W} height={H} />
          {!img && <span className="sfx-load"><Loader2 className="spin" /></span>}
          {pins.map((p) => (
            <span key={p.n} className="sfx-pin" style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}>{p.n}</span>
          ))}
          {busy && <span className="sfx-busy"><Loader2 className="spin" />Banano la está rehaciendo…</span>}
        </div>
        <div className="sfx-side">
          {said.length > 0 && (
            <div className="sfx-said">
              {said.map((s, i) => <p key={i}><b>Vuelta {i + 1}:</b> {s}</p>)}
            </div>
          )}
          {pins.length ? (
            <ol className="sfx-list">
              {pins.map((p) => (
                <li key={p.n}>
                  <span className="sfx-n">{p.n}</span>
                  <input className="input" value={p.text} placeholder="Qué pasa aquí (p. ej. texto demasiado pequeño)" onChange={(e) => setPins((l) => l.map((x) => (x.n === p.n ? { ...x, text: e.target.value } : x)))} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
                  <button className="icon-btn" aria-label="Quitar" onClick={() => setPins((l) => l.filter((x) => x.n !== p.n))}><X /></button>
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted sfx-empty">Toca en la imagen lo que no os gusta: el logo, un texto, una línea…</p>
          )}
          <textarea className="textarea" rows={2} value={general} onChange={(e) => setGeneral(e.target.value)} placeholder="Algo general (opcional): «más aire arriba», «otra frase»…" />
          {!cloudEnabled && <p className="note warn" style={{ margin: 0 }}>En la vista previa Banano no puede rehacerla.</p>}
        </div>
      </div>
    </Modal>
  );
}
