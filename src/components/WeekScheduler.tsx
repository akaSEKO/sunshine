// «Programar la semana»: todas las piezas listas (archivo + copy) a Metricool de una vez, cada una a su hora.
import { useEffect, useMemo, useState } from 'react';
import { CalendarCheck, Check, Copy, ExternalLink, Loader2, X } from 'lucide-react';
import { useStore } from '../store/store';
import type { PostCard, Task } from '../domain/types';
import { isPiece, pieceState } from '../domain/selectors';
import { addDays, fmtShort, startOfWeek } from '../domain/dates';
import { pieceTitle } from '../domain/plans';
import { apiFetch } from '../lib/notify';
import { marksOf, toggleMark } from '../lib/marks';
import { plannerUrl } from '../lib/metricool';
import { type PubType, isVideo, metricoolReady, when } from './Publisher';
import { Modal, Seg, toast } from './ui';

interface Row {
  t: Task;
  card?: PostCard;
  type: PubType;
  date: string;
  time: string;
  media: string[];
  text: string;
  missing: string[];
}

function rowOf(state: ReturnType<typeof useStore>['state'], today: string, t: Task): Row {
  const card = state.posts[t.id];
  const type: PubType = t.kind === 'story' ? 'STORY' : card?.pubType ?? (card?.format === 'Reel' ? 'REEL' : 'POST');
  const { date, time } = when(t, type, today, card);
  const media = card?.media ?? (card?.image ? [card.image] : []);
  const copy = card?.copy?.trim() ?? '';
  const text = type === 'STORY' ? '' : [copy, card?.hashtagsText?.trim() ?? ''].filter(Boolean).join('\n\n');
  const client = state.clients.find((c) => c.id === t.clientId);
  const missing = [
    !client?.metricoolBlogId && 'marca sin Metricool',
    !media.length && 'falta el archivo',
    type === 'REEL' && media.length > 0 && !media.some(isVideo) && 'el reel necesita un vídeo',
    type !== 'STORY' && !copy && 'falta el copy',
  ].filter(Boolean) as string[];
  return { t, card, type, date, time, media, text, missing };
}

export function WeekScheduler({ onClose }: { onClose: () => void }) {
  const { state, api, today } = useStore();
  const [week, setWeek] = useState<'esta' | 'siguiente'>('esta');
  const from = week === 'esta' ? today : startOfWeek(addDays(today, 7));
  const to = addDays(startOfWeek(week === 'esta' ? today : addDays(today, 7)), 6);
  const rows = useMemo(
    () =>
      Object.values(state.tasks)
        .filter((t) => isPiece(t) && t.date >= from && t.date <= to && ['sin-crear', 'sin-programar'].includes(pieceState(t)))
        .sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')))
        .map((t) => rowOf(state, today, t)),
    [state, from, to, today],
  );
  const [api_, setApi] = useState<boolean | null>(null);
  useEffect(() => {
    void metricoolReady().then(setApi);
  }, []);
  const [sel, setSel] = useState<Set<string>>(new Set());
  useEffect(() => setSel(new Set(rows.filter((r) => !r.missing.length).map((r) => r.t.id))), [rows.length, week]); // eslint-disable-line react-hooks/exhaustive-deps
  const [busy, setBusy] = useState<number | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const ready = rows.filter((r) => !r.missing.length);

  const markDone = (r: Row, at: string, ok: boolean, message?: string) => {
    const card = state.posts[r.t.id] ?? { id: r.t.id, state: 'Idea' as const };
    api.upsertPost({ ...card, scheduledAt: at, pubType: r.type, metricool: { at: new Date().toISOString(), by: state.currentUser, ok, message }, ...(ok ? { state: 'Programado' as const } : {}) });
    if (ok && !marksOf(r.t).programado) toggleMark(api, state, r.t, 'programado');
  };

  const sendAll = async () => {
    const list = rows.filter((r) => sel.has(r.t.id) && !r.missing.length);
    setBusy(0);
    const errs: Record<string, string> = {};
    let ok = 0;
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      const client = state.clients.find((c) => c.id === r.t.clientId)!;
      const at = `${r.date}T${r.time}`;
      try {
        const res = await apiFetch('/api/metricool/schedule', {
          blogId: client.metricoolBlogId, networks: r.card?.networks ?? ['instagram'], type: r.type, text: r.text, media: r.media, dateTime: at,
          collaborators: (r.card?.collaborators ?? '').split(/[\s,]+/).filter(Boolean), showReelOnFeed: r.card?.showReelOnFeed ?? true, autoPublish: true,
        });
        const j = await res?.json().catch(() => ({}));
        if (!res?.ok) throw new Error(j?.error ?? `Error ${res?.status ?? ''}`);
        markDone(r, at, true);
        ok++;
      } catch (e) {
        errs[r.t.id] = (e as Error).message;
        markDone(r, at, false, (e as Error).message);
      }
      setBusy((i + 1) / list.length);
    }
    setErrors(errs);
    setBusy(null);
    toast(ok ? `${ok} ${ok === 1 ? 'pieza programada' : 'piezas programadas'} en Metricool${Object.keys(errs).length ? ` · ${Object.keys(errs).length} con error` : ''}` : 'No se ha podido programar ninguna');
    if (!Object.keys(errs).length) onClose();
  };

  const copyText = async (r: Row) => {
    try {
      await navigator.clipboard.writeText(r.text);
      toast('Texto copiado: pégalo en Metricool');
    } catch {
      toast('No se ha podido copiar');
    }
  };
  const brandUrl = (r: Row) => plannerUrl(state.clients.find((c) => c.id === r.t.clientId));

  return (
    <Modal
      wide
      title="Programar la semana"
      sub={api_ === false ? 'Sin la API de Metricool: copiad el texto de cada pieza, programadla en Metricool y marcadla aquí.' : 'Las piezas con archivo y copy se programan todas a la vez, cada una a su hora.'}
      onClose={() => busy === null && onClose()}
      footer={
        busy !== null ? (
          <span className="left" style={{ fontSize: 13.5, display: 'flex', gap: 8, alignItems: 'center' }}><Loader2 className="spin" />Programando… {Math.round(busy * 100)}%</span>
        ) : api_ ? (
          <>
            <button className="btn" onClick={onClose}>Cerrar</button>
            <button className="btn primary" disabled={!rows.some((r) => sel.has(r.t.id) && !r.missing.length)} onClick={sendAll}>
              <CalendarCheck />Programar {rows.filter((r) => sel.has(r.t.id) && !r.missing.length).length}
            </button>
          </>
        ) : (
          <button className="btn primary" onClick={onClose}>Listo</button>
        )
      }
    >
      <div className="ws-top">
        <Seg value={week} onChange={setWeek} options={[{ v: 'esta', l: 'Esta semana' }, { v: 'siguiente', l: 'La que viene' }]} label="Semana" />
        <span className="muted">{fmtShort(from)} – {fmtShort(to)} · {ready.length} de {rows.length} listas</span>
      </div>
      {api_ === null && <p className="muted"><Loader2 className="spin" /> Comprobando Metricool…</p>}
      {rows.length === 0 && <div className="empty">No queda nada por programar esa semana. ✨</div>}
      <div className="list">
        {rows.map((r) => {
          const client = state.clients.find((c) => c.id === r.t.clientId);
          const ok = !r.missing.length;
          return (
            <div className={`trow ws-row${ok ? '' : ' off'}`} key={r.t.id}>
              {api_ ? (
                <input type="checkbox" className="ws-check" disabled={!ok} checked={ok && sel.has(r.t.id)} onChange={(e) => { const n = new Set(sel); e.target.checked ? n.add(r.t.id) : n.delete(r.t.id); setSel(n); }} aria-label="Programar esta pieza" />
              ) : (
                <span className={`ws-dot${ok ? ' ok' : ''}`}>{ok ? <Check /> : <X />}</span>
              )}
              <div className="body" style={{ cursor: 'default' }}>
                <div className="title">{pieceTitle(state, r.t)}</div>
                <div className="meta">
                  {client && <span className={`chip sw-${client.swatch}`}>{client.name}</span>}
                  <span className="tag">{r.type === 'STORY' ? 'Story' : r.type === 'REEL' ? 'Reel' : 'Post'} · {fmtShort(r.date)} · {r.time}</span>
                  {r.media.length > 0 && <span className="tag">{r.media.length} {r.media.length === 1 ? 'archivo' : 'archivos'}</span>}
                  {r.missing.map((m) => <span key={m} className="tag ws-miss">{m}</span>)}
                  {errors[r.t.id] && <span className="tag ws-miss">Error: {errors[r.t.id]}</span>}
                </div>
              </div>
              {api_ === false && ok && (
                <div className="ws-acts">
                  {r.text && <button className="btn sm" onClick={() => copyText(r)}><Copy />Copiar</button>}
                  <a className="btn sm" href={brandUrl(r)} target="_blank" rel="noopener noreferrer"><ExternalLink />Metricool</a>
                  <button className="btn sm primary" onClick={() => { markDone(r, `${r.date}T${r.time}`, true); toast('Marcada como programada'); }}><CalendarCheck />Hecho</button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
