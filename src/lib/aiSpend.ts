// Saldo de Banano: lo recargado y lo gastado desde entonces (lo suma el servidor en cada respuesta).
import { useEffect, useState } from 'react';
import { apiFetch } from './notify';
import { cloudEnabled } from './supabase';

export interface AiSpend { spent: number; budget?: number; since?: string; warned?: boolean }

export async function loadSpend(): Promise<AiSpend | null> {
  if (!cloudEnabled) return null;
  const r = await apiFetch('/api/ai/spend', {}).catch(() => null);
  return r?.ok ? ((await r.json()) as AiSpend) : null;
}

export async function setBudget(budget: number): Promise<AiSpend | null> {
  const r = await apiFetch('/api/ai/spend', { set: { budget } });
  if (!r?.ok) throw new Error('No se ha podido guardar');
  return (await r.json()) as AiSpend;
}

/** Proporción gastada (0–1) o null si no se ha apuntado ninguna recarga. */
export const spendRatio = (s: AiSpend | null) => (s?.budget ? s.spent / s.budget : null);

export function useAiSpend() {
  const [s, setS] = useState<AiSpend | null>(null);
  useEffect(() => {
    let alive = true;
    void loadSpend().then((x) => alive && setS(x));
    return () => { alive = false; };
  }, []);
  return [s, setS] as const;
}
