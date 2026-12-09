// Botón de micrófono: dictado gratis con el reconocimiento de voz del navegador (Chrome, Safari 14.1+).
// Si el navegador no lo tiene (o no da permiso), avisa de que se puede dictar con el micro del teclado.
import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff } from 'lucide-react';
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

/** Añade al texto lo que se dicta. `onText` recibe el texto completo nuevo. */
export function MicButton({ value, onText, label = 'Dictar' }: { value: string; onText: (v: string) => void; label?: string }) {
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
