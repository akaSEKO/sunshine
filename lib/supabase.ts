import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Proyecto de Supabase de la agencia. La URL y la clave "publishable" son públicas por diseño:
// la seguridad la ponen las reglas RLS de la base de datos (solo Jenni y Sergio).
// Se pueden sobrescribir con VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY.
// Con `vite build --mode demo` la app funciona sin base de datos (vista previa).
const PROJECT_URL = 'https://pkeupxcoiacirfneiftw.supabase.co';
const PUBLISHABLE_KEY = 'sb_publishable_H1Ur_4Ev_bQO8UdwIqxT6A_6p3myCsI';

const demo = import.meta.env.MODE === 'demo';
const url = demo ? undefined : (import.meta.env.VITE_SUPABASE_URL as string | undefined) || PROJECT_URL;
const key = demo ? undefined : (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || PUBLISHABLE_KEY;

export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'sunshine.auth' },
        realtime: { params: { eventsPerSecond: 20 } },
      })
    : null;

export const cloudEnabled = !!supabase;
