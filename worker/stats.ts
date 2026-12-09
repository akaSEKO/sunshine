// Estadísticas automáticas: los lunes, si Metricool está conectado, se guarda lo publicado en
// Instagram de cada marca (últimas 5 semanas, con alcance, me gusta, guardados…) en
// media/feeds/<marca>.json. La app lo enseña («Lo publicado en Instagram») y Banano aprende de ello.
import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays } from '../src/domain/dates';
import { connected, mcpInstagram } from './mcp';

export async function weeklyStats(sb: SupabaseClient, date: string): Promise<number | null> {
  const { data: last } = await sb.from('app_secrets').select('value').eq('key', 'last_stats').maybeSingle();
  if ((last?.value as { date?: string } | null)?.date === date) return null;
  if (!(await connected(sb))) return null;
  // Se marca antes de empezar: si algo falla, no se repite cada cuarto de hora
  await sb.from('app_secrets').upsert({ key: 'last_stats', value: { date, at: new Date().toISOString() } }, { onConflict: 'key' });
  const { data: rows } = await sb.from('clients').select('id,data');
  let n = 0;
  for (const r of rows ?? []) {
    const c = r.data as { id: string; metricoolBlogId?: string; archived?: boolean };
    if (!c?.metricoolBlogId || c.archived) continue;
    try {
      const from = addDays(date, -35);
      const posts = await mcpInstagram(sb, c.metricoolBlogId, from, date);
      const body = new TextEncoder().encode(JSON.stringify({ at: new Date().toISOString(), from, to: date, posts }));
      await sb.storage.from('media').upload(`feeds/${r.id}.json`, body, { contentType: 'application/json', upsert: true });
      n++;
    } catch (e) {
      console.error('estadísticas', r.id, e);
    }
  }
  return n;
}
