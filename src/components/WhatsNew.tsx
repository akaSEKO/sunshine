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
  // Las que no ha visto todavía (si no entró en varias actualizaciones, salen todas juntas)
  const [unseen, setUnseen] = useState(RELEASES.slice(0, 1));
  useEffect(() => {
    openFn = () => {
      setUnseen(RELEASES.slice(0, 1));
      setOpen(true);
    };
    return () => {
      openFn = null;
    };
  }, []);
  useEffect(() => {
    if (!ready || !latest) return;
    try {
      const seen = localStorage.getItem(KEY);
      if (seen === latest.v) return;
      const i = seen ? RELEASES.findIndex((r) => r.v === seen) : -1;
      setUnseen(i > 0 ? RELEASES.slice(0, i) : RELEASES.slice(0, 1));
      setOpen(true);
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
  const many = unseen.length > 1;
  return (
    <Modal
      title={<span className="wn-h"><Sparkles />{many ? `Sunshine ${latest.v} · ${unseen.length} actualizaciones` : `Sunshine ${latest.v} · ${latest.title}`}</span>}
      sub={many ? 'Lo nuevo desde la última vez que entraste' : `Novedades del ${new Date(latest.date + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}`}
      onClose={close}
      footer={<button className="btn primary" style={{ marginLeft: 'auto' }} onClick={close}>¡A probarlo!</button>}
    >
      {unseen.map((r) => (
        <div key={r.v} className="wn-rel">
          {many && <div className="wn-v">{r.v} · {r.title}</div>}
          <ul className="wn">
            {r.items.map((x) => (
              <li key={x.t}>
                <span className="wn-e" aria-hidden>{x.e}</span>
                <span><b>{x.t}</b><small>{x.d}</small></span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </Modal>
  );
}
