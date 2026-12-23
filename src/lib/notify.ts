import { supabase } from './supabase';

// Avisos inmediatos al compañero (nota nueva, tarea asignada, idea flash).
// El servidor (Cloudflare Worker) comprueba quién envía y manda la notificación push al otro.

export type NotifyPayload =
  | { type: 'nota'; taskId: string; taskTitle: string; text: string }
  | { type: 'permanente'; taskId: string; taskTitle: string; text: string }
  | { type: 'asignada'; taskId: string; taskTitle: string; to: 'jenni' | 'sergio' | 'ambos' }
  | { type: 'idea'; text: string }
  | { type: 'mc-cambio'; taskId: string; taskTitle: string; client?: string; when?: string; what: string[] }
  | { type: 'estado'; items: { id: string; title: string; client?: string; mark: 'terminado' | 'programado' | 'subido' }[] };

export async function apiFetch(path: string, body?: unknown, method = 'POST', keepalive = false): Promise<Response | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return null;
  return fetch(path, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    keepalive,
  });
}

export function notifyPartner(p: NotifyPayload, keepalive = false) {
  void apiFetch('/api/notify', p, 'POST', keepalive).catch(() => {
    /* sin conexión: la nota se guarda igualmente */
  });
}
