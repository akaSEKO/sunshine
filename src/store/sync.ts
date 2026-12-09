// Traducción entre el estado de la app y las tablas de Supabase, y cálculo de cambios.
// Funciones puras: se prueban sin red.

import type { AppState } from '../domain/types';

export const TABLES = ['clients', 'rules', 'tasks', 'posts', 'ideas', 'flash', 'shoots', 'meetings', 'projects', 'holidays', 'notes', 'personal', 'finance', 'plans', 'library', 'deleted'] as const;
export type Table = (typeof TABLES)[number];

export type Row = { id: string; data: unknown; date?: string; client_id?: string | null; owner?: string };
export type Snapshot = Record<Table, Map<string, unknown>>;

const ARRAYS: Table[] = ['clients', 'rules', 'ideas', 'flash', 'shoots', 'meetings', 'projects', 'holidays', 'notes', 'personal', 'finance', 'plans', 'library'];
const RECORDS: Table[] = ['tasks', 'posts'];

/** Entradas (id → objeto) de una colección del estado. */
export function entries(state: AppState, t: Table): Map<string, unknown> {
  const m = new Map<string, unknown>();
  if (t === 'deleted') {
    for (const id of state.deleted) m.set(id, true);
  } else if (ARRAYS.includes(t)) {
    for (const o of (state as any)[t] as { id: string }[]) m.set(o.id, o);
  } else {
    for (const [id, o] of Object.entries((state as any)[t] as Record<string, unknown>)) m.set(id, o);
  }
  return m;
}

export function snapshot(state: AppState): Snapshot {
  const s = {} as Snapshot;
  for (const t of TABLES) s[t] = entries(state, t);
  return s;
}

export function emptySnapshot(): Snapshot {
  const s = {} as Snapshot;
  for (const t of TABLES) s[t] = new Map();
  return s;
}

export function toRow(t: Table, id: string, obj: unknown): Row {
  if (t === 'deleted') return { id, data: {} };
  if (t === 'tasks') {
    const task = obj as { date: string; clientId?: string };
    return { id, date: task.date, client_id: task.clientId ?? null, data: obj };
  }
  if (t === 'personal') return { id, owner: (obj as { owner: string }).owner, data: obj };
  return { id, data: obj };
}

export function fromRow(t: Table, row: { id: string; data: unknown }): unknown {
  return t === 'deleted' ? true : row.data;
}

export interface Diff {
  inserts: Partial<Record<Table, Row[]>>;
  updates: Partial<Record<Table, Row[]>>;
  deletes: Partial<Record<Table, string[]>>;
  /** Lo que el servidor tendrá tras aplicar el cambio (para actualizar la instantánea) */
  next: Partial<Record<Table, Map<string, unknown>>>;
  count: number;
}

/** Compara por referencia: el estado es inmutable, un objeto distinto = un cambio. */
export function diff(server: Snapshot, state: AppState): Diff {
  const d: Diff = { inserts: {}, updates: {}, deletes: {}, next: {}, count: 0 };
  for (const t of TABLES) {
    const cur = entries(state, t);
    const prev = server[t];
    const ins: Row[] = [];
    const upd: Row[] = [];
    const del: string[] = [];
    for (const [id, o] of cur) {
      if (!prev.has(id)) ins.push(toRow(t, id, o));
      else if (prev.get(id) !== o && t !== 'deleted') upd.push(toRow(t, id, o));
    }
    for (const id of prev.keys()) if (!cur.has(id)) del.push(id);
    if (ins.length) d.inserts[t] = ins;
    if (upd.length) d.updates[t] = upd;
    if (del.length) d.deletes[t] = del;
    if (ins.length || upd.length || del.length) d.next[t] = cur;
    d.count += ins.length + upd.length + del.length;
  }
  return d;
}

const coll = new Intl.Collator('es', { sensitivity: 'base', numeric: true });
const SORTERS: Partial<Record<Table, (a: any, b: any) => number>> = {
  clients: (a, b) => coll.compare(a.name ?? '', b.name ?? ''),
  rules: (a, b) => a.id.localeCompare(b.id),
  library: (a, b) => a.id.localeCompare(b.id),
  projects: (a, b) => coll.compare(a.name ?? '', b.name ?? ''),
  ideas: (a, b) => String(b.createdAt).localeCompare(String(a.createdAt)),
  flash: (a, b) => String(b.createdAt).localeCompare(String(a.createdAt)),
  shoots: (a, b) => String(a.date).localeCompare(String(b.date)),
  meetings: (a, b) => String(a.date).localeCompare(String(b.date)),
  holidays: (a, b) => String(a.from).localeCompare(String(b.from)),
  notes: (a, b) => String(a.createdAt).localeCompare(String(b.createdAt)),
  personal: (a, b) => a.id.localeCompare(b.id),
  finance: (a, b) => a.id.localeCompare(b.id),
  plans: (a, b) => a.id.localeCompare(b.id),
};
/** Orden estable de las listas, igual en todos los dispositivos. */
export function sorted<T>(t: Table, list: T[]): T[] {
  const f = SORTERS[t];
  return f ? [...list].sort(f) : list;
}

/** Construye el estado a partir de las filas del servidor (conservando ajustes locales). */
export function stateFromRows(base: AppState, rows: Record<Table, { id: string; data: unknown }[]>): AppState {
  const s: AppState = { ...base };
  for (const t of TABLES) {
    const list = rows[t] ?? [];
    if (t === 'deleted') s.deleted = list.map((r) => r.id);
    else if (ARRAYS.includes(t)) (s as any)[t] = sorted(t, list.map((r) => r.data));
    else {
      const rec: Record<string, unknown> = {};
      for (const r of list) rec[r.id] = r.data;
      (s as any)[t] = rec;
    }
  }
  return s;
}

/** Aplica un cambio remoto (alta/edición/borrado) a una colección. */
export function applyRemote(state: AppState, t: Table, id: string, obj: unknown | null): AppState {
  if (t === 'deleted') {
    const has = state.deleted.includes(id);
    if (obj && !has) return { ...state, deleted: [...state.deleted, id] };
    if (!obj && has) return { ...state, deleted: state.deleted.filter((x) => x !== id) };
    return state;
  }
  if (RECORDS.includes(t)) {
    const rec = { ...((state as any)[t] as Record<string, unknown>) };
    if (obj) rec[id] = obj;
    else delete rec[id];
    return { ...state, [t]: rec };
  }
  const arr = (state as any)[t] as { id: string }[];
  const i = arr.findIndex((o) => o.id === id);
  let next: unknown[];
  if (!obj) next = arr.filter((o) => o.id !== id);
  else if (i >= 0) next = arr.map((o, j) => (j === i ? obj : o));
  else next = sorted(t, [...arr, obj]);
  return { ...state, [t]: next };
}

export function sameJSON(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b);
}
