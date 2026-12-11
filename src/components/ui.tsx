import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, X } from 'lucide-react';
import { goBack, href, type Route } from '../router';
import type { Assignee, Client, Swatch } from '../domain/types';
import { WD_LETTER } from '../domain/dates';
import { ASSIGNEE_LABEL } from '../domain/selectors';

export function Modal({
  title, onClose, children, footer, wide, sub, cls,
}: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean; sub?: ReactNode; cls?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ref.current?.focus();
    return () => {
      window.removeEventListener('keydown', k);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  // Al <body>: así ningún tema (tarjetas con desenfoque o transformaciones) encierra la ventana dentro de una tarjeta
  return createPortal(
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`sheet${wide ? ' wide' : ''}${cls ? ` ${cls}` : ''}`} role="dialog" aria-modal="true" tabIndex={-1} ref={ref}>
        <div className="sheet-h">
          <div>
            <h2>{title}</h2>
            {sub && <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>{sub}</div>}
          </div>
          <button className="icon-btn ghost" onClick={onClose} aria-label="Cerrar">
            <X />
          </button>
        </div>
        <div className="sheet-b">{children}</div>
        {footer && <div className="sheet-f">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { v: T; l: ReactNode }[]; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.v} type="button" aria-pressed={value === o.v} onClick={() => onChange(o.v)}>
          {o.l}
        </button>
      ))}
    </div>
  );
}

const ORDER = [1, 2, 3, 4, 5, 6, 0];
export function DaysPicker({ value, onChange, label }: { value: number[]; onChange: (d: number[]) => void; label?: string }) {
  return (
    <div className="days" role="group" aria-label={label}>
      {ORDER.map((d) => {
        const on = value.includes(d);
        return (
          <button key={d} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== d) : [...value, d].sort())}>
            {WD_LETTER[d]}
          </button>
        );
      })}
    </div>
  );
}

export const SWATCHES: Swatch[] = ['peach', 'mint', 'butter', 'pink', 'lilac', 'sky', 'pistachio', 'sand'];
export function SwatchPicker({ value, onChange }: { value: Swatch; onChange: (s: Swatch) => void }) {
  return (
    <div className="swatches">
      {SWATCHES.map((s) => (
        <button key={s} type="button" className={`sw-${s}`} aria-pressed={value === s} aria-label={s} onClick={() => onChange(s)} />
      ))}
    </div>
  );
}

export function Avatar({ who, size }: { who: Assignee; size?: 'xs' }) {
  const t = who === 'ambos' ? 'J+S' : who === 'jenni' ? 'J' : 'S';
  return (
    <span className={`avatar ${who}${size ? ' ' + size : ''}`} title={ASSIGNEE_LABEL[who]} aria-label={ASSIGNEE_LABEL[who]}>
      {size === 'xs' && who === 'ambos' ? '·' : t}
    </span>
  );
}

export function AssigneeSeg({ value, onChange }: { value: Assignee; onChange: (a: Assignee) => void }) {
  return (
    <Seg
      value={value}
      onChange={onChange}
      label="Responsable"
      options={[
        { v: 'jenni', l: 'Jenni' },
        { v: 'sergio', l: 'Sergio' },
        { v: 'ambos', l: 'Ambos' },
      ]}
    />
  );
}

export function ClientChip({ client }: { client?: Client }) {
  if (!client) return null;
  return <span className={`chip sw-${client.swatch}`}>{client.name}</span>;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

let toastFn: ((msg: string, undo?: () => void) => void) | null = null;
export function toast(msg: string, undo?: () => void) {
  toastFn?.(msg, undo);
}
export function ToastHost() {
  const [t, setT] = useState<{ msg: string; undo?: () => void; k: number } | null>(null);
  useEffect(() => {
    toastFn = (msg, undo) => setT({ msg, undo, k: Date.now() });
    return () => {
      toastFn = null;
    };
  }, []);
  useEffect(() => {
    if (!t) return;
    const h = setTimeout(() => setT(null), 4500);
    return () => clearTimeout(h);
  }, [t]);
  if (!t) return null;
  return (
    <div className="toast" role="status">
      {t.msg}
      {t.undo && (
        <button
          onClick={() => {
            t.undo!();
            setT(null);
          }}
        >
          Deshacer
        </button>
      )}
    </div>
  );
}

/** Comprime una imagen en el navegador antes de guardarla (máx. 1080 px, JPEG). */
export function fileToDataURL(file: File, max = 1080): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onerror = () => reject(r.error);
    r.onload = () => {
      const src = String(r.result);
      if (!file.type.startsWith('image/') || file.type === 'image/svg+xml' || file.type === 'image/gif') return resolve(src);
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k);
        c.height = Math.round(img.height * k);
        c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = () => resolve(src);
      img.src = src;
    };
    r.readAsDataURL(file);
  });
}

export function SunMark() {
  return (
    <svg viewBox="-50 -50 100 100" aria-hidden="true">
      <circle r="30" fill="#ffb020" />
      <circle r="30" fill="none" stroke="#ffb020" strokeWidth="6" strokeDasharray="4.14 10.36" transform="scale(1.45)" strokeLinecap="round" />
    </svg>
  );
}

/** Flecha de volver: regresa a donde estabais (o a `to` si se entró directamente). */
export function BackLink({ to, children }: { to: Route; children: ReactNode }) {
  return (
    <a className="btn ghost sm back-link" style={{ marginBottom: 10 }} href={href(to)} onClick={(e) => { e.preventDefault(); goBack(to); }}>
      <ArrowLeft />{children}
    </a>
  );
}

export interface Tile { key: string; label: string; sub?: string; icon: ComponentType; c: string; onClick: () => void; on?: boolean }
/** Fila de botones grandes con icono (accesos rápidos o apartados de una página). */
export function TileRow({ tiles, compact, label }: { tiles: Tile[]; compact?: boolean; label?: string }) {
  return (
    <nav className={`qt${compact ? ' compact' : ''}`} aria-label={label} style={{ ['--n' as string]: tiles.length }}>
      {tiles.map((t) => {
        const I = t.icon;
        return (
          <button key={t.key} type="button" className={`pe-tile${t.on ? ' on' : ''}`} style={{ ['--tc' as string]: t.c }} aria-pressed={t.on} onClick={t.onClick}>
            <span className="pe-tile-ic"><I /></span>
            <b>{t.label}</b>
            {t.sub && <small>{t.sub}</small>}
          </button>
        );
      })}
    </nav>
  );
}
