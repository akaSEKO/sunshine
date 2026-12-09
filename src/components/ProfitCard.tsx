// Cobros → Rentabilidad por marca: horas aproximadas frente a la cuota.
import { useMemo, useState } from 'react';
import { Settings2 } from 'lucide-react';
import { useStore } from '../store/store';
import { addMonths, capitalize, fmtMonthYear } from '../domain/dates';
import { DEFAULT_HOURS, HOURS_LABEL, profitByClient, type Hours } from '../domain/profit';
import { eur } from '../domain/finance';
import { Field, Modal, Seg } from './ui';

const KEY = 'sunshine.rentabilidad';
function load(): { hours: Hours; target: number } {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return { hours: { ...DEFAULT_HOURS, ...(j.hours ?? {}) }, target: Number(j.target) > 0 ? Number(j.target) : 25 };
  } catch {
    return { hours: DEFAULT_HOURS, target: 25 };
  }
}

export function ProfitCard() {
  const { state, today } = useStore();
  const [cfg, setCfg] = useState(load);
  const [which, setWhich] = useState<'este' | 'pasado'>('este');
  const [edit, setEdit] = useState(false);
  const month = which === 'este' ? today : addMonths(today, -1);
  const rows = useMemo(() => profitByClient(state, month, cfg.hours), [state, month, cfg.hours]);
  const max = Math.max(cfg.target * 2, ...rows.map((r) => r.perHour ?? 0));
  const save = (c: typeof cfg) => {
    setCfg(c);
    try {
      localStorage.setItem(KEY, JSON.stringify(c));
    } catch {
      /* nada */
    }
  };
  const totalH = rows.reduce((n, r) => n + r.hours, 0);
  const totalFee = rows.reduce((n, r) => n + r.fee, 0);
  return (
    <section className="card">
      <div className="card-h">
        <h2>Rentabilidad por marca</h2>
        <button className="icon-btn ghost" aria-label="Tiempos medios" onClick={() => setEdit(true)}><Settings2 /></button>
      </div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
        <Seg value={which} onChange={setWhich} options={[{ v: 'este', l: 'Este mes' }, { v: 'pasado', l: 'Mes pasado' }]} label="Mes" />
        <span className="muted" style={{ fontSize: 13 }}>{capitalize(fmtMonthYear(month))} · {Math.round(totalH)} h · {totalH ? eur(Math.round(totalFee / totalH)) : '—'}/h de media</span>
      </div>
      <div className="pf-list">
        {rows.map((r) => {
          const low = r.perHour !== null && r.perHour < cfg.target;
          return (
            <div className={`pf-row sw-${r.swatch}`} key={r.clientId}>
              <div className="pf-t">
                <b>{r.name}</b>
                <span>{r.hours ? `${r.hours.toFixed(1).replace('.', ',')} h · ${r.tasks} tareas` : 'Sin tareas hechas'}{r.fee ? ` · ${eur(r.fee)}/mes` : ' · sin cuota apuntada'}</span>
              </div>
              <div className="pf-bar"><i className={low ? 'low' : ''} style={{ width: `${Math.min(100, ((r.perHour ?? 0) / max) * 100)}%` }} /><em style={{ left: `${(cfg.target / max) * 100}%` }} /></div>
              <div className={`pf-v${low ? ' low' : ''}`}>{r.perHour !== null ? `${eur(Math.round(r.perHour))}/h` : '—'}</div>
            </div>
          );
        })}
      </div>
      <p className="muted" style={{ fontSize: 12.5, margin: '10px 0 0' }}>
        Horas aproximadas con tiempos medios por tipo de tarea (solo las hechas). La rayita marca vuestro objetivo de {eur(cfg.target)}/h; en rojo, las que quedan por debajo.
      </p>
      {edit && (
        <Modal title="Tiempos medios" sub="Cuánto os lleva cada cosa, más o menos. Se guarda en este dispositivo." onClose={() => setEdit(false)}>
          <div className="form">
            <Field label="Objetivo (€ por hora)">
              <input className="input" type="number" min={1} value={cfg.target} onChange={(e) => save({ ...cfg, target: Math.max(1, Number(e.target.value) || 25) })} />
            </Field>
            {(Object.keys(DEFAULT_HOURS) as (keyof Hours)[]).map((k) => (
              <Field key={k} label={`${HOURS_LABEL[k]} (horas)`}>
                <input className="input" type="number" min={0} step={0.05} value={cfg.hours[k]} onChange={(e) => save({ ...cfg, hours: { ...cfg.hours, [k]: Math.max(0, Number(e.target.value) || 0) } })} />
              </Field>
            ))}
            <button className="btn ghost" onClick={() => save({ hours: DEFAULT_HOURS, target: 25 })}>Volver a los tiempos de serie</button>
          </div>
        </Modal>
      )}
    </section>
  );
}
