// Botones «Todas · 4 Cantons · Equilibri…» (los de Inicio) y el logo de cada marca.
import type { Client } from '../domain/types';
import { useStore } from '../store/store';
import { useBrandPick } from '../lib/brandPick';
import { Media } from '../lib/media';

/** Botones de marca. Sin `value`/`onChange` usan la marca elegida común a toda la app. */
export function BrandChips({ value, onChange, clients, label = 'Ver por marca' }: { value?: string; onChange?: (id: string) => void; clients?: Client[]; label?: string }) {
  const { state } = useStore();
  const [g, setG] = useBrandPick();
  const v = value ?? g;
  const set = onChange ?? setG;
  const list = clients ?? state.clients.filter((c) => !c.archived);
  return (
    <div className="adv-brands home-brands" role="group" aria-label={label}>
      <button type="button" aria-pressed={v === 'all'} onClick={() => set('all')}>Todas</button>
      {list.map((c) => (
        <button key={c.id} type="button" className={`sw-${c.swatch}`} aria-pressed={v === c.id} onClick={() => set(c.id)}>{c.name}</button>
      ))}
    </div>
  );
}

/** Logo de la marca (o su inicial si no tiene). */
export function BrandLogo({ c, big }: { c: Client; big?: boolean }) {
  return (
    <span className={`blogo${big ? ' big' : ''}`} aria-hidden="true">
      {c.logo ? <Media src={c.logo} alt="" /> : c.name.charAt(0)}
    </span>
  );
}
