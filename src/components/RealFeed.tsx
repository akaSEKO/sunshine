// «Lo publicado en Instagram»: el feed real de la marca (vía Metricool) con sus números.
// Va plegado para no molestar en el tablero del plan.
import { useState } from 'react';
import { Bookmark, ChevronDown, Eye, Heart, Images, Loader2, Play, RefreshCw } from 'lucide-react';
import type { Client } from '../domain/types';
import { useStore } from '../store/store';
import { cloudEnabled } from '../lib/supabase';
import { loadFeed, refreshFeed, type RealFeed as Feed, type RealPost } from '../lib/realFeed';
import { toast } from './ui';

const k = (n?: number) => (n == null ? '–' : n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1).replace('.0', '')}k` : String(n));

function demoFeed(today: string): Feed {
  const posts: RealPost[] = Array.from({ length: 9 }, (_, i) => ({
    id: `d${i}`, date: new Date(Date.parse(today) - i * 3.5 * 86400_000).toISOString().slice(0, 10), type: (['REEL', 'CAROUSEL', 'POST'] as const)[i % 3],
    reach: 800 + ((i * 937) % 4200), likes: 40 + ((i * 53) % 300), saves: (i * 7) % 40, comments: (i * 3) % 18, views: i % 3 === 0 ? 2000 + i * 410 : undefined, text: 'Ejemplo (vista previa)',
  }));
  return { at: new Date().toISOString(), from: posts[8].date, to: today, posts };
}

export function RealFeed({ client, open: open0 = false }: { client: Client; open?: boolean }) {
  const { today } = useStore();
  const [feed, setFeed] = useState<Feed | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [order, setOrder] = useState<'fecha' | 'alcance' | 'guardados'>('fecha');
  const load = async () => {
    if (feed !== undefined) return;
    if (!cloudEnabled) return setFeed(demoFeed(today));
    setFeed(await loadFeed(client.id));
  };
  const refresh = async () => {
    setBusy(true);
    try {
      setFeed(await refreshFeed(client, today));
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const posts = [...(feed?.posts ?? [])].sort((a, b) =>
    order === 'alcance' ? (b.reach ?? 0) - (a.reach ?? 0) : order === 'guardados' ? (b.saves ?? 0) - (a.saves ?? 0) : b.date.localeCompare(a.date),
  );
  const best = new Set([...(feed?.posts ?? [])].sort((a, b) => (b.reach ?? 0) - (a.reach ?? 0)).slice(0, 3).map((p) => p.id));
  return (
    <details className="rf" open={open0} onToggle={(e) => (e.currentTarget as HTMLDetailsElement).open && void load()}>
      <summary>
        <Images />
        <span><b>Lo publicado en Instagram</b><span className="muted"> · {feed ? `${feed.posts.length} publicaciones, datos del ${new Date(feed.at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}` : 'feed real y sus números'}</span></span>
        <ChevronDown className="chev" />
      </summary>
      <div className="rf-b">
        {feed === undefined ? (
          <Loader2 className="spin" />
        ) : !feed?.posts.length ? (
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            {client.metricoolBlogId ? 'Aún no hay datos. Llegan solos cada lunes si Metricool está conectado (Ajustes → Conexiones), o pedidlos ahora.' : 'Asocia la marca de Metricool en Ajustes → Marcas para ver aquí lo publicado.'}
          </p>
        ) : (
          <>
            <div className="rf-tools">
              {(['fecha', 'alcance', 'guardados'] as const).map((o) => (
                <button key={o} className={`chip${order === o ? ' on' : ''}`} onClick={() => setOrder(o)}>{o === 'fecha' ? 'Recientes' : o === 'alcance' ? 'Más alcance' : 'Más guardados'}</button>
              ))}
            </div>
            <div className="rf-grid">
              {posts.map((p) => (
                <a key={p.id} className={`rf-tile t-${p.type.toLowerCase()}`} href={p.url} target="_blank" rel="noopener noreferrer" onClick={(e) => !p.url && e.preventDefault()}>
                  {p.image && <img src={p.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => ((e.target as HTMLImageElement).style.display = 'none')} />}
                  <span className="rf-kind">{p.type === 'REEL' ? <Play /> : p.type === 'CAROUSEL' ? <Images /> : null}</span>
                  {best.has(p.id) && <span className="rf-best">Top</span>}
                  <span className="rf-num">
                    <span><Eye />{k(p.reach)}</span>
                    <span><Heart />{k(p.likes)}</span>
                    <span><Bookmark />{k(p.saves)}</span>
                  </span>
                  <span className="rf-date">{new Date(p.date).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</span>
                </a>
              ))}
            </div>
            {client.performance?.source === 'Metricool (automático)' && <p className="muted" style={{ fontSize: 12.5, margin: 0 }}>Banano ya ha aprendido de estos datos: {client.performance.summary}</p>}
          </>
        )}
        {cloudEnabled && client.metricoolBlogId && (
          <button className="btn sm ghost" style={{ justifySelf: 'start' }} disabled={busy} onClick={refresh}>{busy ? <Loader2 className="spin" /> : <RefreshCw />}Actualizar ahora</button>
        )}
      </div>
    </details>
  );
}
