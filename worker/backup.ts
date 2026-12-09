// Copia de seguridad semanal: cada lunes a primera hora el servidor descarga todas las tablas y guarda
// un archivo en el almacén privado (solo lo podéis abrir vosotros, con sesión). Se guardan las 8 últimas.
// No va a GitHub porque el repositorio es público.
import type { SupabaseClient } from '@supabase/supabase-js';

const TABLES = ['members', 'clients', 'rules', 'tasks', 'posts', 'ideas', 'flash', 'shoots', 'meetings', 'projects', 'holidays', 'notes', 'personal', 'finance', 'plans', 'library', 'deleted'];
const KEEP = 8;

export async function weeklyBackup(sb: SupabaseClient, date: string): Promise<{ file: string; rows: number } | null> {
  const { data: last } = await sb.from('app_secrets').select('value').eq('key', 'last_backup').maybeSingle();
  if ((last?.value as { date?: string } | null)?.date === date) return null;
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
