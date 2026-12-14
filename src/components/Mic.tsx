// Botón de micrófono: graba y lo pasa a texto con Whisper en el servidor (como ChatGPT).
// Sin servidor (vista previa), el reconocimiento de voz del navegador.
import { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, MicOff, Square } from 'lucide-react';
import { cloudEnabled } from '../lib/supabase';
import { apiFetch } from '../lib/notify';
import { toast } from './ui';

type Rec = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};

const Ctor = (): (new () => Rec) | undefined => {
  const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};
export const canDictate = () => typeof window !== 'undefined' && !!Ctor();

/** Graba y lo pasa a texto en el servidor (Whisper): como el dictado de ChatGPT. Sin conexión, el del navegador. */
export function MicButton({ value, onText, label = 'Dictar' }: { value: string; onText: (v: string) => void; label?: string }) {
  if (cloudEnabled && typeof MediaRecorder !== 'undefined') return <RecMic value={value} onText={onText} label={label} />;
  return <SpeechMic value={value} onText={onText} label={label} />;
}

/** Audio grabado → WAV mono de 16 kHz (lo que mejor entiende Whisper; funciona igual en iPhone y Android). */
async function toWav16k(blob: Blob): Promise<string> {
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AC();
  const src = await ctx.decodeAudioData(await blob.arrayBuffer());
  void ctx.close();
  const rate = 16000;
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(src.duration * rate)), rate);
  const node = off.createBufferSource();
  node.buffer = src;
  node.connect(off.destination);
  node.start();
  const pcm = (await off.startRendering()).getChannelData(0);
  const buf = new ArrayBuffer(44 + pcm.length * 2);
  const v = new DataView(buf);
  const w = (o: number, t: string) => { for (let k = 0; k < t.length; k++) v.setUint8(o + k, t.charCodeAt(k)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  for (let k = 0; k < pcm.length; k++) v.setInt16(44 + k * 2, Math.max(-1, Math.min(1, pcm[k])) * 0x7fff, true);
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let k = 0; k < bytes.length; k += 0x8000) bin += String.fromCharCode(...bytes.subarray(k, k + 0x8000));
  return btoa(bin);
}

function RecMic({ value, onText, label }: { value: string; onText: (v: string) => void; label: string }) {
  const [st, setSt] = useState<'' | 'rec' | 'busy'>('');
  const [secs, setSecs] = useState(0);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<number>();
  const latest = useRef(value);
  latest.current = value;
  useEffect(() => () => { window.clearInterval(timer.current); rec.current?.stream.getTracks().forEach((t) => t.stop()); }, []);

  const start = async () => {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      toast('Sin permiso para el micrófono. Dadle permiso en los ajustes del móvil (o usad el micro del teclado).');
      return;
    }
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported?.(t));
    const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    chunks.current = [];
    r.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data); };
    r.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      window.clearInterval(timer.current);
      const blob = new Blob(chunks.current, { type: r.mimeType || 'audio/mp4' });
      if (blob.size < 1500) { setSt(''); return; }
      setSt('busy');
      try {
        const audio = await toWav16k(blob);
        const res = await apiFetch('/api/transcribe', { audio });
        const j = res ? await res.json().catch(() => ({})) : { error: 'Inicia sesión para dictar.' };
        if (!res?.ok || !j.text) throw new Error(j.error || 'No he entendido nada; prueba otra vez más cerca del micro.');
        const base = latest.current ? latest.current.replace(/\s*$/, ' ') : '';
        onText(base + j.text);
      } catch (e) {
        toast((e as Error).message);
      } finally {
        setSt('');
      }
    };
    rec.current = r;
    r.start(1000);
    setSecs(0);
    timer.current = window.setInterval(() => setSecs((x) => { if (x >= 599) rec.current?.stop(); return x + 1; }), 1000);
    setSt('rec');
  };
  const stop = () => { if (rec.current?.state === 'recording') rec.current.stop(); };

  if (st === 'busy') return <button type="button" className="mic-btn busy" disabled aria-label="Pasando a texto"><Loader2 className="spin" /></button>;
  return (
    <span className="mic-rec">
      {st === 'rec' && <span className="mic-time">{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</span>}
      <button type="button" className={`mic-btn${st === 'rec' ? ' on' : ''}`} onClick={st === 'rec' ? stop : () => void start()} aria-label={st === 'rec' ? 'Parar y pasar a texto' : label} title={st === 'rec' ? 'Parar' : label}>
        {st === 'rec' ? <Square /> : <Mic />}
        {st === 'rec' && <span className="mic-dot" aria-hidden />}
      </button>
    </span>
  );
}

/** El dictado del navegador (de antes): solo si no hay conexión con el servidor. */
function SpeechMic({ value, onText, label = 'Dictar' }: { value: string; onText: (v: string) => void; label?: string }) {
  const [on, setOn] = useState(false);
  const rec = useRef<Rec | null>(null);
  const base = useRef('');
  const latest = useRef(value);
  latest.current = value;
  useEffect(() => () => rec.current?.stop(), []);

  const start = () => {
    const C = Ctor();
    if (!C) {
      toast('Este navegador no deja dictar aquí: toca el micrófono del teclado del móvil para dictarlo.');
      return;
    }
    const r = new C();
    r.lang = 'es-ES';
    r.continuous = true;
    r.interimResults = true;
    base.current = latest.current ? latest.current.replace(/\s*$/, ' ') : '';
    let final = '';
    r.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) final += t;
        else interim += t;
      }
      const txt = (final + interim).trim();
      onText(base.current + (txt ? txt.charAt(0).toUpperCase() + txt.slice(1) : ''));
    };
    r.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast('Sin permiso para el micrófono: dictadlo con el micro del teclado.');
      setOn(false);
    };
    r.onend = () => setOn(false);
    rec.current = r;
    try {
      r.start();
      setOn(true);
    } catch {
      setOn(false);
    }
  };
  const stop = () => {
    rec.current?.stop();
    setOn(false);
  };
  return (
    <button type="button" className={`mic-btn${on ? ' on' : ''}`} onClick={on ? stop : start} aria-label={on ? 'Parar de dictar' : label} title={on ? 'Parar' : label}>
      {on ? <MicOff /> : <Mic />}
      {on && <span className="mic-dot" aria-hidden />}
    </button>
  );
}

/** Un textarea con el micro en la esquina. */
export function DictTextarea({ value, onChange, placeholder, minHeight = 80, disabled }: { value: string; onChange: (v: string) => void; placeholder?: string; minHeight?: number; disabled?: boolean }) {
  return (
    <div className="mic-wrap">
      <textarea className="textarea" style={{ minHeight }} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      {!disabled && <MicButton value={value} onText={onChange} />}
    </div>
  );
}
