// Copia de seguridad semanal: cada lunes a primera hora el servidor descarga todas las tablas y guarda
// un archivo en el almacén privado (solo lo podéis abrir vosotros, con sesión). Se guardan las 8 últimas.
// No va a GitHub porque el repositorio es público.
import type { SupabaseClient } from '@supabase/supabase-js';

const TABLES = ['members', 'clients', 'rules', 'tasks', 'posts', 'ideas', 'flash', 'shoots', 'meetings', 'projects', 'holidays', 'notes', 'personal', 'finance', 'plans', 'library', 'deleted'];
const KEEP = 8;

/** Todas las tablas en un solo objeto. */
async function dumpAll(sb: SupabaseClient): Promise<{ out: { exportedAt: string; tables: Record<string, unknown[]> }; total: number }> {
  const out: { exportedAt: string; tables: Record<string, unknown[]> } = { exportedAt: new Date().toISOString(), tables: {} };
  let total = 0;
  for (const t of TABLES) {
    const rows: unknown[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await sb.from(t).select('*').range(from, from + 999);
      if (error) break; // tabla que aún no existe: se salta
      rows.push(...(data ?? []));
      if (!data || data.length < 1000) break;
    }
    out.tables[t] = rows;
    total += rows.length;
  }
  return { out, total };
}

/**
 * Copia «antes de cambiar»: se hace antes de que una actualización toque datos (p. ej. quitar una marca).
 * Nunca se sobrescribe (si ya existe, se deja la primera, que es la buena) y no entra en el turno de las 8 semanales.
 */
export async function snapshotBackup(sb: SupabaseClient, label: string): Promise<{ file: string; rows: number; existed: boolean }> {
  const safe = label.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'cambio';
  const name = `antes-${safe}.json`;
  const file = `backups/${name}`;
  const { data: have } = await sb.storage.from('media').list('backups', { limit: 100, search: name });
  if ((have ?? []).some((f) => f.name === name)) return { file, rows: 0, existed: true };
  const { out, total } = await dumpAll(sb);
  if (!total) throw new Error('copia vacía');
  const body = new TextEncoder().encode(JSON.stringify(out));
  const { error } = await sb.storage.from('media').upload(file, body, { contentType: 'application/json', upsert: false });
  if (error && !/exist/i.test(error.message)) throw new Error(`copia: ${error.message}`);
  return { file, rows: total, existed: !!error };
}

export async function weeklyBackup(sb: SupabaseClient, date: string): Promise<{ file: string; rows: number } | null> {
  const { data: last } = await sb.from('app_secrets').select('value').eq('key', 'last_backup').maybeSingle();
  if ((last?.value as { date?: string } | null)?.date === date) return null;
  const { out, total } = await dumpAll(sb);
  const file = `backups/${date}.json`;
  const body = new TextEncoder().encode(JSON.stringify(out));
  const { error } = await sb.storage.from('media').upload(file, body, { contentType: 'application/json', upsert: true });
  if (error) throw new Error(`copia: ${error.message}`);
  await sb.from('app_secrets').upsert({ key: 'last_backup', value: { date, at: out.exportedAt, rows: total } }, { onConflict: 'key' });
  // Solo las últimas
  const { data: list } = await sb.storage.from('media').list('backups', { limit: 100, sortBy: { column: 'name', order: 'desc' } });
  const old = (list ?? []).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f.name)).slice(KEEP).map((f) => `backups/${f.name}`);
  if (old.length) await sb.storage.from('media').remove(old);
  return { file, rows: total };
}
