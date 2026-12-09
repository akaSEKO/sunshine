// La ventanita de novedades: sale una vez al abrir la app cuando hay una actualización importante.
import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { RELEASES } from '../domain/releases';
import { Modal } from './ui';

const KEY = 'sunshine.novedades';
let openFn: (() => void) | null = null;
/** Volver a ver las novedades (desde Ajustes). */
export const openWhatsNew = () => openFn?.();

export function WhatsNewHost({ ready }: { ready: boolean }) {
  const latest = RELEASES[0];
  const [open, setOpen] = useState(false);
  useEffect(() => {
    openFn = () => setOpen(true);
    return () => {
      openFn = null;
    };
  }, []);
  useEffect(() => {
    if (!ready || !latest) return;
    try {
      if (localStorage.getItem(KEY) !== latest.v) setOpen(true);
    } catch {
      /* nada */
    }
  }, [ready, latest]);
  if (!open || !latest) return null;
  const close = () => {
    try {
      localStorage.setItem(KEY, latest.v);
    } catch {
      /* nada */
    }
    setOpen(false);
  };
  return (
    <Modal
      title={<span className="wn-h"><Sparkles />Sunshine {latest.v} · {latest.title}</span>}
      sub={`Novedades del ${new Date(latest.date + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}`}
      onClose={close}
      footer={<button className="btn primary" style={{ marginLeft: 'auto' }} onClick={close}>¡A probarlo!</button>}
    >
      <ul className="wn">
        {latest.items.map((x) => (
          <li key={x.t}>
            <span className="wn-e" aria-hidden>{x.e}</span>
            <span><b>{x.t}</b><small>{x.d}</small></span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
