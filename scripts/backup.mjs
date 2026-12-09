// Copia de seguridad: descarga todas las tablas de Supabase a backups/AAAA-MM-DD.json
// La copia semanal la hace el servidor (worker/backup.ts). Este script es para hacerla a mano: node scripts/backup.mjs
// Necesita SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY como secretos del repositorio.
import { mkdirSync, writeFileSync } from 'node:fs';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error('Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}
const TABLES = ['members', 'clients', 'rules', 'tasks', 'posts', 'ideas', 'flash', 'shoots', 'meetings', 'projects', 'holidays', 'notes', 'personal', 'finance', 'plans', 'library', 'deleted'];
const PAGE = 1000;
const out = { exportedAt: new Date().toISOString(), tables: {} };

for (const t of TABLES) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const res = await fetch(`${url}/rest/v1/${t}?select=*&order=${t === 'members' ? 'name' : 'id'}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}`, Range: `${from}-${from + PAGE - 1}`, 'Range-Unit': 'items' },
    });
    if (!res.ok) throw new Error(`${t}: ${res.status} ${await res.text()}`);
    const page = await res.json();
    rows.push(...page);
    if (page.length < PAGE) break;
  }
  out.tables[t] = rows;
  console.log(`${t}: ${rows.length}`);
}
mkdirSync('backups', { recursive: true });
const file = `backups/${new Date().toISOString().slice(0, 10)}.json`;
writeFileSync(file, JSON.stringify(out, null, 1));
writeFileSync('backups/latest.json', JSON.stringify(out, null, 1));
console.log('Copia guardada en', file);
