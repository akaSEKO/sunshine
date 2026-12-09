// Motor de sincronización con Supabase:
// - carga inicial (paginada)
// - guardado automático: se envían solo los cambios (diff por referencia)
// - tiempo real: los cambios del otro dispositivo se aplican al momento
// - al volver a la app (el iPhone suspende las conexiones) se refresca todo
// Si hay una edición local pendiente de un registro, gana la local (se envía después).

import type { SupabaseClient, RealtimeChannel } from '@supabase/supabase-js';
import type { AppState } from '../domain/types';
import {
  TABLES, type Table, type Snapshot, applyRemote, diff, emptySnapshot, entries, fromRow, sameJSON, snapshot, stateFromRows,
} from './sync';

/** Tablas nuevas que pueden no existir todavía si no se ha ejecutado su SQL. */
const OPTIONAL = new Set<string>(['plans', 'library']);
export const missingTables = new Set<string>();
const isMissing = (e: { code?: string; message?: string }) =>
  e.code === '42P01' || e.code === 'PGRST205' || /does not exist|could not find the table/i.test(e.message ?? '');

export type SyncStatus = 'cargando' | 'sincronizado' | 'guardando' | 'sin-conexion' | 'error';

type Get = () => AppState;
type Set = (fn: (s: AppState) => AppState) => void;

const PAGE = 1000;

function getOne(state: AppState, t: Table, id: string): unknown {
  if (t === 'deleted') return state.deleted.includes(id) ? true : undefined;
  const c = (state as any)[t];
  if (Array.isArray(c)) return c.find((o: { id: string }) => o.id === id);
  return c[id];
}

export class CloudSync {
  server: Snapshot = emptySnapshot();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private pushing = false;
  private again = false;
  private channel: RealtimeChannel | null = null;
  private subscribedOnce = false;
  status: SyncStatus = 'cargando';

  constructor(
    private db: SupabaseClient,
    private get: Get,
    private set: Set,
    private onStatus: (s: SyncStatus) => void = () => {},
    private debounceMs = 400,
  ) {}

  private setStatus(s: SyncStatus) {
    this.status = s;
    this.onStatus(s);
  }

  private async fetchAll(): Promise<Record<Table, { id: string; data: unknown }[]>> {
    const out = {} as Record<Table, { id: string; data: unknown }[]>;
    await Promise.all(
      TABLES.map(async (t) => {
        const rows: { id: string; data: unknown }[] = [];
        for (let from = 0; ; from += PAGE) {
          const { data, error } = await this.db.from(t).select('id,data').order('id').range(from, from + PAGE - 1);
          if (error && OPTIONAL.has(t) && isMissing(error)) {
            missingTables.add(t);
            break;
          }
          if (error) throw error;
          rows.push(...((data ?? []) as { id: string; data: unknown }[]));
          if (!data || data.length < PAGE) break;
        }
        out[t] = rows;
      }),
    );
    return out;
  }

  /**
   * Carga el estado del servidor. Si la base está vacía, la inicializa con `seed`
   * (clientes, reglas, proyectos y festivos del briefing).
   */
  async load(base: AppState, seed: AppState): Promise<AppState> {
    this.setStatus('cargando');
    const rows = await this.fetchAll();
    let state = stateFromRows(base, rows);
    this.server = snapshot(state);
    if (rows.clients.length === 0 && rows.rules.length === 0) {
      state = { ...state, clients: seed.clients, rules: seed.rules, projects: seed.projects, holidays: seed.holidays };
    }
    this.setStatus('sincronizado');
    return state;
  }

  /** Llamar tras cada cambio de estado: agrupa y envía. */
  schedule() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.push(), this.debounceMs);
  }

  get dirty(): boolean {
    return diff(this.server, this.get()).count > 0;
  }

  async push(): Promise<void> {
    if (this.pushing) {
      this.again = true;
      return;
    }
    const d = diff(this.server, this.get());
    if (d.count === 0) {
      if (this.status !== 'sin-conexion' || navigator.onLine !== false) this.setStatus('sincronizado');
      return;
    }
    this.pushing = true;
    this.setStatus('guardando');
    try {
      for (const t of TABLES) {
        if (missingTables.has(t)) continue; // tabla aún no creada en Supabase: se queda en este dispositivo
        const del = d.deletes[t];
        if (del?.length) {
          const { error } = await this.db.from(t).delete().in('id', del);
          if (error) throw error;
        }
        const ins = d.inserts[t];
        if (ins?.length) {
          const { error } = await this.db.from(t).upsert(ins, { onConflict: 'id', ignoreDuplicates: true });
          if (error) throw error;
        }
        const upd = d.updates[t];
        if (upd?.length) {
          const { error } = await this.db.from(t).upsert(upd, { onConflict: 'id' });
          if (error) throw error;
        }
      }
      for (const t of TABLES) if (d.next[t] && !missingTables.has(t)) this.server[t] = d.next[t]!;
      // Altas que ya existían (p. ej. la misma tarea generada en el otro dispositivo): traer la versión del servidor
      const insTasks = d.inserts.tasks?.map((r) => r.id) ?? [];
      if (insTasks.length) await this.reconcile('tasks', insTasks);
      this.setStatus('sincronizado');
    } catch (e) {
      console.warn('[sunshine] error al guardar', e);
      this.setStatus(typeof navigator !== 'undefined' && navigator.onLine === false ? 'sin-conexion' : 'error');
      if (this.retry) clearTimeout(this.retry);
      this.retry = setTimeout(() => void this.push(), 10000);
    } finally {
      this.pushing = false;
      if (this.again) {
        this.again = false;
        void this.push();
      }
    }
  }

  private async reconcile(t: Table, ids: string[]) {
    for (let i = 0; i < ids.length; i += 200) {
      const chunk = ids.slice(i, i + 200);
      const { data, error } = await this.db.from(t).select('id,data').in('id', chunk);
      if (error) return;
      for (const row of (data ?? []) as { id: string; data: unknown }[]) this.receive(t, row.id, fromRow(t, row));
    }
  }

  /** Aplica un cambio llegado del servidor si no pisa una edición local pendiente. */
  receive(t: Table, id: string, obj: unknown | null) {
    const state = this.get();
    const cur = getOne(state, t, id);
    const known = this.server[t].get(id);
    if (cur !== known) return; // edición local pendiente: se enviará y prevalecerá
    if (obj === null) {
      if (cur === undefined) return;
      this.server[t].delete(id);
      this.set((s) => applyRemote(s, t, id, null));
      return;
    }
    if (cur !== undefined && sameJSON(cur, obj)) return;
    this.server[t].set(id, obj);
    this.set((s) => applyRemote(s, t, id, obj));
  }

  /** Vuelve a leer todo y aplica las diferencias (al volver a la app o recuperar conexión). */
  async refresh() {
    try {
      const rows = await this.fetchAll();
      for (const t of TABLES) {
        const remote = new Map(rows[t].map((r) => [r.id, fromRow(t, r)]));
        for (const [id, obj] of remote) this.receive(t, id, obj);
        for (const id of [...this.server[t].keys()]) if (!remote.has(id)) this.receive(t, id, null);
      }
      await this.push();
      if (this.status !== 'guardando') this.setStatus('sincronizado');
    } catch (e) {
      console.warn('[sunshine] error al refrescar', e);
      this.setStatus(navigator.onLine === false ? 'sin-conexion' : 'error');
    }
  }

  subscribe() {
    this.channel = this.db
      .channel('sunshine-db')
      .on('postgres_changes', { event: '*', schema: 'public' }, (payload: any) => {
        const t = payload.table as Table;
        if (!TABLES.includes(t)) return;
        if (payload.eventType === 'DELETE') {
          const id = payload.old?.id;
          if (id) this.receive(t, id, null);
        } else if (payload.new?.id) {
          this.receive(t, payload.new.id, fromRow(t, payload.new));
        }
      })
      .subscribe((status: string) => {
        if (status === 'SUBSCRIBED') {
          if (this.subscribedOnce) void this.refresh();
          this.subscribedOnce = true;
        }
      });
  }

  stop() {
    if (this.timer) clearTimeout(this.timer);
    if (this.retry) clearTimeout(this.retry);
    if (this.channel) void this.db.removeChannel(this.channel);
    this.channel = null;
  }
}

export { entries };
