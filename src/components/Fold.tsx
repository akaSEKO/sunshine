// Sección plegable de Inicio: lo de siempre, igual, pero se puede cerrar. Recuerda cómo la dejasteis.
import { useEffect, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { ui } from '../lib/uisound';

const KEY = 'sunshine.fold';
const read = (): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };

/** Abre una sección plegada (p. ej. al tocar «Sin programar» arriba) y baja hasta ella. */
export function openFold(id: string) {
  window.dispatchEvent(new CustomEvent('sunshine:fold', { detail: id }));
  setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
}

export function Fold({ id, title, count, hot, sub, defaultOpen = true, className = '', children }: {
  id: string; title: ReactNode; count?: number; hot?: boolean; sub?: ReactNode; defaultOpen?: boolean; className?: string; children: ReactNode;
}) {
  const [open, setOpen] = useState(() => read()[id] ?? defaultOpen);
  useEffect(() => {
    const on = (e: Event) => { if ((e as CustomEvent).detail === id) setOpen(true); };
    window.addEventListener('sunshine:fold', on);
    return () => window.removeEventListener('sunshine:fold', on);
  }, [id]);
  const toggle = () => {
    const v = !open;
    setOpen(v);
    ui('tap');
    try { localStorage.setItem(KEY, JSON.stringify({ ...read(), [id]: v })); } catch { /* sin almacenamiento */ }
  };
  return (
    <section className={`card fold${open ? ' open' : ''} ${className}`} id={id}>
      <div className="card-h fold-h" role="button" tabIndex={0} aria-expanded={open} onClick={toggle} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), toggle())}>
        <h2>{title}</h2>
        {count !== undefined && <span className={`fold-n${hot && count ? ' hot' : ''}`}>{count}</span>}
        {sub && <span className="sub" onClick={(e) => (e.target as HTMLElement).closest('a,button') && e.stopPropagation()}>{sub}</span>}
        <ChevronDown className="fold-chev" />
      </div>
      {open && <div className="fold-b">{children}</div>}
    </section>
  );
}
