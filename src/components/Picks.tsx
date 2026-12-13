// Piezas de formulario con el estilo del nuevo plan: tarjetas, botones grandes y sin cajas alargadas.
import { useState, type ReactNode } from 'react';
import { CalendarDays, Camera, CheckSquare, Clock, FolderKanban, Image as ImageIcon, Megaphone, Smartphone, Users, X } from 'lucide-react';
import type { Assignee, Client, TaskKind } from '../domain/types';
import { addDays, fmtShort, weekday, type ISODate } from '../domain/dates';
import { planMain } from '../domain/plans';
import { ui } from '../lib/uisound';

/** Tarjeta de un bloque del formulario (con número opcional, como los pasos del nuevo plan). */
export function Box({ title, n, sub, children, tone }: { title: string; n?: number; sub?: string; children: ReactNode; tone?: 'yellow' }) {
  return (
    <section className={`pk-box${tone ? ` ${tone}` : ''}`}>
      <div className="pk-box-h">
        {n ? <span className="pk-n">{n}</span> : null}
        <div><h3>{title}</h3>{sub && <p>{sub}</p>}</div>
      </div>
      {children}
    </section>
  );
}

const WHO: { v: Assignee; l: string; i: string; c: string }[] = [
  { v: 'jenni', l: 'Jenni', i: 'J', c: '#f6d2e1' },
  { v: 'sergio', l: 'Sergio', i: 'S', c: '#d2e3f4' },
  { v: 'ambos', l: 'Los dos', i: '2', c: '#e2ecc4' },
];
/** Quién: Jenni, Sergio o los dos («los dos» es una sola tarea: la hace quien la coja). */
export function WhoPick({ value, onChange }: { value: Assignee; onChange: (a: Assignee) => void }) {
  return (
    <div className="pk-who" role="group" aria-label="Quién">
      {WHO.map((w) => (
        <button key={w.v} type="button" aria-pressed={value === w.v} onClick={() => { ui('tap'); onChange(w.v); }}>
          <span className="pk-av" style={{ background: w.c }}>{w.i}</span>{w.l}
        </button>
      ))}
    </div>
  );
}

const WD = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
/** Día: Hoy, Mañana, el lunes que viene u otro día (con calendario). */
export function DayPick({ value, onChange, today }: { value: ISODate; onChange: (d: ISODate) => void; today: ISODate }) {
  const tomorrow = addDays(today, 1);
  let monday = addDays(today, ((8 - weekday(today)) % 7) || 7);
  if (monday === tomorrow) monday = addDays(monday, 7);
  const chips = [
    { v: today, l: 'Hoy' },
    { v: tomorrow, l: 'Mañana' },
    { v: monday, l: WD[weekday(monday)] },
  ];
  const other = !chips.some((c) => c.v === value);
  const [open, setOpen] = useState(false);
  return (
    <div className="pk-day">
      <div className="pk-chips" role="group" aria-label="Día">
        {chips.map((c) => <button key={c.v} type="button" aria-pressed={!other && value === c.v} onClick={() => { ui('tap'); onChange(c.v); setOpen(false); }}>{c.l}</button>)}
        <button type="button" className={`soft${other ? ' sel' : ''}`} aria-pressed={other} onClick={() => setOpen((o) => !o)}>
          <CalendarDays />{other ? fmtShort(value) : 'Otro día…'}
        </button>
      </div>
      {open && <input className="input pk-date" type="date" value={value} autoFocus onChange={(e) => { if (e.target.value) { onChange(e.target.value); setOpen(false); } }} />}
      <p className="pk-when">{fmtShort(value)}</p>
    </div>
  );
}

/** Hora opcional: «+ Hora» y, si se pone, la hora grande con su cruz para quitarla. */
export function TimePick({ value, onChange, label = 'Hora', optional = true }: { value: string; onChange: (t: string) => void; label?: string; optional?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!value && optional && !open) return <button type="button" className="pk-add" onClick={() => setOpen(true)}><Clock />+ {label}</button>;
  return (
    <label className="pk-time">
      <small>{label}</small>
      <input type="time" value={value} autoFocus={open && !value} onChange={(e) => onChange(e.target.value)} />
      {optional && <button type="button" aria-label={`Quitar ${label.toLowerCase()}`} onClick={(e) => { e.preventDefault(); onChange(''); setOpen(false); }}><X /></button>}
    </label>
  );
}

/** Marca con sus colores (y «Interna» para lo que no es de ningún cliente). */
export function BrandPick({ value, onChange, clients, none = 'Interna' }: { value: string; onChange: (id: string) => void; clients: Client[]; none?: string | false }) {
  return (
    <div className="pk-brands" role="group" aria-label="Marca">
      {clients.map((c) => (
        <button key={c.id} type="button" aria-pressed={value === c.id} style={{ ['--bc' as string]: planMain(c) }} onClick={() => { ui('tap'); onChange(c.id); }}>{c.name}</button>
      ))}
      {none !== false && <button type="button" className="none" aria-pressed={!value} onClick={() => { ui('tap'); onChange(''); }}>{none}</button>}
    </div>
  );
}

const KIND_IC: Record<TaskKind, typeof ImageIcon> = {
  post: ImageIcon, story: Smartphone, meta_ad: Megaphone, rodaje: Camera, reunion: Users, planificar: CalendarDays, proyecto: FolderKanban, otra: CheckSquare,
};
const KIND_C: Record<TaskKind, string> = {
  post: '#ffe3d6', story: '#f6d2e1', meta_ad: '#fff0c8', rodaje: '#ffe0e3', reunion: '#ddf0ff', planificar: '#e3f5ea', proyecto: '#ece5da', otra: '#e9e4ff',
};
/** Tipo de tarea en botones grandes con icono. */
export function KindPick({ value, onChange, options }: { value: TaskKind; onChange: (k: TaskKind) => void; options: { v: TaskKind; l: string }[] }) {
  return (
    <div className="pk-kinds" role="group" aria-label="Tipo">
      {options.map((o) => {
        const Ic = KIND_IC[o.v];
        return (
          <button key={o.v} type="button" aria-pressed={value === o.v} onClick={() => { ui('tap'); onChange(o.v); }}>
            <span className="pk-ic" style={{ background: KIND_C[o.v] }}><Ic /></span>{o.l}
          </button>
        );
      })}
    </div>
  );
}

/** Botones grandes para elegir entre pocas opciones (Una vez / Cada semana, Crear / Subir…). */
export function Pills<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { v: T; l: string }[]; label: string }) {
  return (
    <div className="pk-chips" role="group" aria-label={label}>
      {options.map((o) => <button key={o.v} type="button" aria-pressed={value === o.v} onClick={() => { ui('tap'); onChange(o.v); }}>{o.l}</button>)}
    </div>
  );
}
