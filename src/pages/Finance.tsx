import { ProfitCard } from '../components/ProfitCard';
import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useStore, uid } from '../store/store';
import type { Expense, Fee, FinanceDoc, Payment } from '../domain/types';
import { eur, feeStatus, monthTotals, monthlyOfExpense, paymentsOf } from '../domain/finance';
import { capitalize, fmtDayMonth, fmtMonthYear, fmtShort, monthName } from '../domain/dates';
import { ClientChip, Field, Modal, Seg, toast } from '../components/ui';

const FREQ: Fee['frequency'][] = ['mensual', 'trimestral', 'anual', 'puntual'];

export default function Finance() {
  const { state, today, api } = useStore();
  const [fee, setFee] = useState<Fee | null>(null);
  const [pay, setPay] = useState<Payment | null>(null);
  const [exp, setExp] = useState<Expense | null>(null);
  const [hist, setHist] = useState<string | null>(null);
  const fin = state.finance;
  const fees = fin.filter((d): d is Fee => d.kind === 'tarifa');
  const expenses = fin.filter((d): d is Expense => d.kind === 'gasto').sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
  const tot = monthTotals(fin, today);
  const clients = state.clients.filter((c) => !c.archived);
  const newPay = (clientId: string, amount = 0): Payment => ({ id: uid(), kind: 'pago', clientId, date: today, amount });

  return (
    <>
      <div className="page-head">
        <div>
          <p className="kicker">{capitalize(fmtMonthYear(today))}</p>
          <h1>Cobros y gastos</h1>
        </div>
      </div>

      <div className="grid g4 stats">
        <div className="card stat"><span className="muted">Cobrado este mes</span><b>{eur(tot.received)}</b></div>
        <div className="card stat"><span className="muted">Previsto al mes</span><b>{eur(tot.expected)}</b></div>
        <div className="card stat"><span className="muted">Gastos al mes</span><b>{eur(tot.spend)}</b></div>
        <div className="card stat"><span className="muted">Queda (previsto)</span><b>{eur(tot.expectedProfit)}</b></div>
      </div>

      <div style={{ marginTop: 16 }}><ProfitCard /></div>

      <div className="home" style={{ marginTop: 16 }}>
        <section className="card">
          <div className="card-h"><h2>Clientes</h2><span className="sub">Lo que paga cada uno</span></div>
          <div className="list">
            {clients.map((c) => {
              const f = fees.find((x) => x.clientId === c.id);
              const st = f ? feeStatus(f, fin, today) : undefined;
              const last = paymentsOf(fin, c.id)[0];
              return (
                <div className="trow" key={c.id} style={{ flexWrap: 'wrap' }}>
                  <div className="body" onClick={() => setHist(c.id)} style={{ minWidth: 180 }}>
                    <div className="title" style={{ display: 'flex', gap: 8, alignItems: 'center' }}><ClientChip client={c} /></div>
                    <div className="meta">
                      {f ? <span className="tag">{eur(f.amount)} · {f.frequency}{f.frequency !== 'puntual' ? ` · día ${f.day}` : ''}</span> : <span className="tag">Sin tarifa</span>}
                      {st?.pending && <span className="pill bad">Pendiente{st.daysLate ? ` · ${st.daysLate} d` : ''}</span>}
                      {st && !st.pending && st.nextDue && <span className="tag">Próximo: {fmtDayMonth(st.nextDue)}</span>}
                      {last && <span className="tag">Último pago: {fmtShort(last.date)} · {eur(last.amount)}</span>}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button className="btn sm" onClick={() => setPay(newPay(c.id, f?.amount ?? 0))}><Plus />Cobro</button>
                    <button className="icon-btn ghost" aria-label="Tarifa" onClick={() => setFee(f ?? { id: uid(), kind: 'tarifa', clientId: c.id, amount: 0, frequency: 'mensual', day: 1, active: true })}><Pencil /></button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="card">
          <div className="card-h">
            <h2>Gastos</h2>
            <button className="btn sm" onClick={() => setExp({ id: uid(), kind: 'gasto', name: '', amount: 0, period: 'mensual', day: 1, active: true })}><Plus />Gasto</button>
          </div>
          <div className="list">
            {expenses.length === 0 && <div className="empty">Apunta aquí las apps y suscripciones (Metricool, Canva, CapCut…).</div>}
            {expenses.map((e) => (
              <div className={`trow${e.active ? '' : ' is-omit'}`} key={e.id}>
                <div className="body" onClick={() => setExp(e)}>
                  <div className="title">{e.name}</div>
                  <div className="meta">
                    <span className="tag">{eur(e.amount)} / {e.period === 'anual' ? 'año' : 'mes'}</span>
                    {e.period === 'anual' && <span className="tag">{eur(monthlyOfExpense(e))} / mes</span>}
                    {e.day && <span className="tag">Se renueva el {e.day}{e.period === 'anual' && e.startMonth ? ` de ${monthName(e.startMonth - 1)}` : ''}</span>}
                    {e.category && <span className="tag">{e.category}</span>}
                  </div>
                </div>
                <button className="icon-btn ghost" aria-label="Editar" onClick={() => setExp(e)}><Pencil /></button>
              </div>
            ))}
          </div>
          <p className="muted" style={{ fontSize: 12.5, marginBottom: 0 }}>Os aviso a las 10:00 de los cobros pendientes y el día antes de cada renovación.</p>
        </section>
      </div>

      {fee && <FeeSheet fee={fee} onClose={() => setFee(null)} />}
      {pay && <PaySheet pay={pay} onClose={() => setPay(null)} />}
      {exp && <ExpenseSheet exp={exp} onClose={() => setExp(null)} />}
      {hist && (
        <Modal title={`Pagos · ${state.clients.find((c) => c.id === hist)?.name}`} onClose={() => setHist(null)} footer={<button className="btn" onClick={() => { setPay(newPay(hist, fees.find((x) => x.clientId === hist)?.amount)); setHist(null); }}><Plus />Apuntar cobro</button>}>
          <div className="list">
            {paymentsOf(fin, hist).length === 0 && <div className="empty">Todavía no hay pagos apuntados.</div>}
            {paymentsOf(fin, hist).map((p) => (
              <div className="trow" key={p.id}>
                <div className="body" onClick={() => { setPay(p); setHist(null); }}>
                  <div className="title">{eur(p.amount)}</div>
                  <div className="meta"><span className="tag">{fmtShort(p.date)}</span>{p.note && <span className="tag">{p.note}</span>}</div>
                </div>
                <button className="icon-btn ghost" aria-label="Borrar pago" onClick={() => { api.removeFinance(p.id); toast('Pago borrado', () => api.upsertFinance(p)); }}><Trash2 /></button>
              </div>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}

function Money({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const [txt, setTxt] = useState(value ? String(value).replace('.', ',') : '');
  return (
    <input
      className="input" inputMode="decimal" value={txt} placeholder="0"
      onChange={(e) => {
        setTxt(e.target.value);
        const n = Number(e.target.value.replace(/\./g, '').replace(',', '.'));
        if (!Number.isNaN(n)) onChange(n);
      }}
    />
  );
}

function Sheet<T extends FinanceDoc>({ title, doc, onClose, children, valid }: { title: string; doc: T; onClose: () => void; children: React.ReactNode; valid: boolean }) {
  const { api, state } = useStore();
  const exists = state.finance.some((d) => d.id === doc.id);
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          {exists && <button className="btn ghost danger" onClick={() => { api.removeFinance(doc.id); onClose(); toast('Eliminado', () => api.upsertFinance(doc)); }}><Trash2 />Eliminar</button>}
          <span style={{ flex: 1 }} />
          <button className="btn primary" disabled={!valid} onClick={() => { api.upsertFinance(doc); onClose(); toast('Guardado'); }}>Guardar</button>
        </>
      }
    >
      <div className="form">{children}</div>
    </Modal>
  );
}

function FeeSheet({ fee, onClose }: { fee: Fee; onClose: () => void }) {
  const { state } = useStore();
  const [f, setF] = useState(fee);
  return (
    <Sheet title={`Tarifa · ${state.clients.find((c) => c.id === f.clientId)?.name}`} doc={f} onClose={onClose} valid={f.amount > 0}>
      <Field label="Importe (€)"><Money value={f.amount} onChange={(amount) => setF({ ...f, amount })} /></Field>
      <Field label="Cada cuánto"><Seg value={f.frequency} onChange={(frequency) => setF({ ...f, frequency })} options={FREQ.map((v) => ({ v, l: capitalize(v) }))} /></Field>
      {f.frequency !== 'puntual' && (
        <div className="row2">
          <Field label="Día del mes que paga"><input className="input" type="number" min={1} max={31} value={f.day} onChange={(e) => setF({ ...f, day: Math.max(1, Math.min(31, Number(e.target.value) || 1)) })} /></Field>
          {(f.frequency === 'trimestral' || f.frequency === 'anual') && (
            <Field label={f.frequency === 'anual' ? 'Mes' : 'Primer mes'}>
              <select className="select" value={f.startMonth ?? 1} onChange={(e) => setF({ ...f, startMonth: Number(e.target.value) })}>
                {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{capitalize(monthName(i))}</option>)}
              </select>
            </Field>
          )}
        </div>
      )}
      <label className="check-line"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Activa</label>
      <Field label="Notas"><input className="input" value={f.notes ?? ''} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Factura con IVA, paga por Bizum…" /></Field>
    </Sheet>
  );
}

function PaySheet({ pay, onClose }: { pay: Payment; onClose: () => void }) {
  const { state } = useStore();
  const [p, setP] = useState(pay);
  return (
    <Sheet title={`Cobro · ${state.clients.find((c) => c.id === p.clientId)?.name}`} doc={p} onClose={onClose} valid={p.amount > 0 && !!p.date}>
      <div className="row2">
        <Field label="Importe (€)"><Money value={p.amount} onChange={(amount) => setP({ ...p, amount })} /></Field>
        <Field label="Fecha"><input className="input" type="date" value={p.date} onChange={(e) => setP({ ...p, date: e.target.value })} /></Field>
      </div>
      <Field label="Nota"><input className="input" value={p.note ?? ''} onChange={(e) => setP({ ...p, note: e.target.value })} placeholder="Transferencia, efectivo…" /></Field>
    </Sheet>
  );
}

function ExpenseSheet({ exp, onClose }: { exp: Expense; onClose: () => void }) {
  const [e, setE] = useState(exp);
  return (
    <Sheet title={e.name || 'Nuevo gasto'} doc={e} onClose={onClose} valid={!!e.name.trim() && e.amount > 0}>
      <Field label="Nombre"><input className="input" autoFocus value={e.name} onChange={(x) => setE({ ...e, name: x.target.value })} placeholder="Metricool, Canva Pro…" /></Field>
      <div className="row2">
        <Field label="Importe (€)"><Money value={e.amount} onChange={(amount) => setE({ ...e, amount })} /></Field>
        <Field label="Periodo"><Seg value={e.period} onChange={(period) => setE({ ...e, period })} options={[{ v: 'mensual', l: 'Mensual' }, { v: 'anual', l: 'Anual' }]} /></Field>
      </div>
      <div className="row2">
        <Field label="Día de renovación"><input className="input" type="number" min={1} max={31} value={e.day ?? ''} onChange={(x) => setE({ ...e, day: x.target.value ? Math.max(1, Math.min(31, Number(x.target.value))) : undefined })} /></Field>
        {e.period === 'anual' ? (
          <Field label="Mes">
            <select className="select" value={e.startMonth ?? 1} onChange={(x) => setE({ ...e, startMonth: Number(x.target.value) })}>
              {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{capitalize(monthName(i))}</option>)}
            </select>
          </Field>
        ) : (
          <Field label="Categoría"><input className="input" value={e.category ?? ''} onChange={(x) => setE({ ...e, category: x.target.value })} placeholder="Apps, equipo…" /></Field>
        )}
      </div>
      <label className="check-line"><input type="checkbox" checked={e.active} onChange={(x) => setE({ ...e, active: x.target.checked })} /> Activo</label>
    </Sheet>
  );
}
