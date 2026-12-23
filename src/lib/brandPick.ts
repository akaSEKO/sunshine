// Marca elegida con los botones «Todas · 4 Cantons · Equilibri…». Es la misma en todas las páginas
// mientras la app está abierta; al abrirla de nuevo vuelve a «Todas».
import { useSyncExternalStore } from 'react';

let current = 'all';
const subs = new Set<() => void>();

export function setBrandPick(id: string) {
  if (id === current) return;
  current = id;
  subs.forEach((f) => f());
}

export function useBrandPick(): [string, (id: string) => void] {
  const v = useSyncExternalStore(
    (f) => { subs.add(f); return () => subs.delete(f); },
    () => current,
  );
  return [v, setBrandPick];
}
