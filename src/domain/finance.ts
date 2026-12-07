// Cálculos de cobros y gastos (funciones puras, compartidas con el servidor de avisos).
import type { Expense, Fee, FinanceDoc, Payment } from './types';
import { ISODate, addMonths, diffDays, endOfMonth } from './dates';

const pad = (n: number) => String(n).padStart(2, '0');

function dueIn(month: ISODate, day: number): ISODate {
  const last = Number(endOfMonth(month).slice(8, 10));
  return `${month.slice(0, 7)}-${pad(Math.min(day, last))}`;
}

const STEP: Record<Fee['frequency'], number> = { mensual: 1, trimestral: 3, anual: 12, puntual: 0 };

/** ¿Este mes toca cobro para esta tarifa? */
function monthMatches(fee: Fee, month: ISODate): boolean {
  const step = STEP[fee.frequency];
  if (!step) return false;
  if (step === 1) return true;
  const m = Number(month.slice(5, 7));
  const start = fee.startMonth ?? 1;
  return (((m - start) % step) + step) % step === 0;
}

/** Último vencimiento (<= hoy) y el siguiente. */
export function dueDates(fee: Fee, today: ISODate): { last?: ISODate; next?: ISODate } {
  if (!STEP[fee.frequency]) return {};
  let last: ISODate | undefined;
  let next: ISODate | undefined;
  for (let i = -13; i <= 13; i++) {
    const m = addMonths(today.slice(0, 7) + '-01', i);
    if (!monthMatches(fee, m)) continue;
    const d = dueIn(m, fee.day);
    if (d <= today) last = d;
    else if (!next) next = d;
  }
  return { last, next };
}

export function paymentsOf(docs: FinanceDoc[], clientId: string): Payment[] {
  return docs.filter((d): d is Payment => d.kind === 'pago' && d.clientId === clientId).sort((a, b) => b.date.localeCompare(a.date));
}

export interface FeeStatus {
  lastPayment?: Payment;
  lastDue?: ISODate;
  nextDue?: ISODate;
  pending: boolean; // vencido y sin pago en ese periodo
  daysLate: number;
}

/** Un cobro cuenta como hecho si hay un pago desde 15 días antes del vencimiento. */
export function feeStatus(fee: Fee, docs: FinanceDoc[], today: ISODate): FeeStatus {
  const pays = paymentsOf(docs, fee.clientId);
  const { last, next } = dueDates(fee, today);
  const paid = last ? pays.some((p) => p.date >= addDaysISO(last, -15)) : true;
  return {
    lastPayment: pays[0],
    lastDue: last,
    nextDue: next,
    pending: !!last && fee.active && !paid,
    daysLate: last && !paid ? diffDays(today, last) : 0,
  };
}

function addDaysISO(d: ISODate, n: number): ISODate {
  const x = new Date(d + 'T12:00:00');
  x.setDate(x.getDate() + n);
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
}

export const monthlyOfFee = (f: Fee) => (f.active && STEP[f.frequency] ? f.amount / STEP[f.frequency] : 0);
export const monthlyOfExpense = (e: Expense) => (e.active ? (e.period === 'anual' ? e.amount / 12 : e.amount) : 0);

export function monthTotals(docs: FinanceDoc[], month: ISODate) {
  const fees = docs.filter((d): d is Fee => d.kind === 'tarifa');
  const expenses = docs.filter((d): d is Expense => d.kind === 'gasto');
  const received = docs.filter((d): d is Payment => d.kind === 'pago' && d.date.slice(0, 7) === month.slice(0, 7)).reduce((n, p) => n + p.amount, 0);
  const expected = fees.reduce((n, f) => n + monthlyOfFee(f), 0);
  const spend = expenses.reduce((n, e) => n + monthlyOfExpense(e), 0);
  return { received, expected, spend, profit: received - spend, expectedProfit: expected - spend };
}

/** Gastos que se renuevan en la fecha dada (para avisar el día antes). */
export function renewingOn(docs: FinanceDoc[], date: ISODate): Expense[] {
  const day = Number(date.slice(8, 10));
  const month = Number(date.slice(5, 7));
  return docs.filter(
    (d): d is Expense => d.kind === 'gasto' && d.active && d.day === day && (d.period === 'mensual' || (d.startMonth ?? 1) === month),
  );
}

export const eur = (n: number) => n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: n % 1 ? 2 : 0 });
