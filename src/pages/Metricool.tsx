// Metricool: el calendario de cada marca como en la app de Metricool (mes, día, botón amarillo),
// con lo que hay que publicar desde Sunshine y lo que ya está programado de verdad en Metricool.
import { useEffect, useMemo, useState } from 'react';
import { CalendarCheck, ChevronDown, Loader2, Trash2, ChevronLeft, ChevronRight, ImageUp, Plus, RefreshCw } from 'lucide-react';
import type { Task } from '../domain/types';
import { useStore } from '../store/store';
import { isPiece, pieceState } from '../domain/selectors';
import { ActTag } from '../components/tasks';
import { addDays, weekday } from '../domain/dates';
import { openComposer } from '../components/Composer';
import { openUploader } from '../components/Uploader';
import { apiFetch } from '../lib/notify';
import { cloudEnabled } from '../lib/supabase';
import { useMedia } from '../lib/media';
import { ui } from '../lib/uisound';
import { syncMcBrands } from '../lib/mcBrands';
import { toast } from '../components/ui';
import { deletedMsg, deleteFromMetricool, forgetScheduled, syncDeleted } from '../lib/mcDelete';

const MES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const MES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIA_L = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const KEY = 'sunshine.mc.brand';
interface McPost { id: string; date: string; text: string; image?: string; networks: string[]; type?: string; draft?: boolean }
const STATE_L: Record<string, string> = { 'sin-crear': 'Por crear', 'sin-programar': 'Hecha · sin programar', programada: 'Programada', subida: 'Publicada', omitida: 'Hoy no' };

function Img({ src }: { src?: string }) {
  const url = useMedia(src);
  return url ? <img src={url} alt="" /> : <span />;
}

export default function MetricoolPage() {
  const { state, api, today } = useStore();
  // Marcas que ya no están en Metricool → «sin Metricool»
  useEffect(() => {
    void syncMcBrands(state, api.updateClient).then((gone) => gone.length && toast(`${gone.join(', ')} ya no ${gone.length === 1 ? 'está' : 'están'} en Metricool: ${gone.length === 1 ? 'queda' : 'quedan'} como «sin Metricool».`));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const clients = state.clients.filter((c) => !c.archived);
  const [brand, setBrand] = useState<string>(() => { try { return localStorage.getItem(KEY) ?? 'todas'; } catch { return 'todas'; } });
  const [month, setMonth] = useState(today.slice(0, 7));
  const [day, setDay] = useState<string | null>(today);
  const [mc, setMc] = useState<Record<string, McPost[]>>({});
  const [loading, setLoading] = useState(false);
  const pick = (b: string) => { setBrand(b); try { localStorage.setItem(KEY, b); } catch { /* */ } };
  const client = clients.find((c) => c.id === brand);

  // Rejilla de 6 semanas que empieza en lunes
  const [y, m] = month.split('-').map(Number);
  const first = `${month}-01`;
  const start = addDays(first, -((weekday(first) + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const end = days[41];

  const pieces = useMemo(
    () => Object.values(state.tasks).filter((t) => isPiece(t) && t.action !== 'crear' && t.date >= start && t.date <= end && (brand === 'todas' || t.clientId === brand) && t.status !== 'omitida'),
    [state.tasks, start, end, brand],
  );
  const byDay = useMemo(() => {
    const r: Record<string, Task[]> = {};
    for (const t of pieces) (r[t.date] ??= []).push(t);
    for (const k of Object.keys(r)) r[k].sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99'));
    return r;
  }, [pieces]);

  // Lo programado de verdad en Metricool (marcas conectadas)
  const load = async () => {
    if (!cloudEnabled) return;
    const list = brand === 'todas' ? clients.filter((c) => c.metricoolBlogId) : client?.metricoolBlogId ? [client] : [];
    if (!list.length) return;
    setLoading(true);
    const out: Record<string, McPost[]> = {};
    let gone = 0;
    await Promise.all(list.map(async (c) => {
      const r = await apiFetch('/api/metricool/scheduled', { blogId: c.metricoolBlogId, from: start, to: end }).catch(() => null);
      const j = r?.ok ? await r.json().catch(() => null) : null;
      if (!j || !Array.isArray(j.posts)) return;
      for (const p of j.posts as McPost[]) (out[p.date.slice(0, 10)] ??= []).push({ ...p, id: `${c.id}:${p.id}`, text: p.text, networks: p.networks });
      // Lo que habéis borrado en la app de Metricool deja de salir como programado aquí
      gone += syncDeleted(api, state, c.id, start, end, j.posts as McPost[]);
    }));
    if (gone) toast(`${gone} ${gone === 1 ? 'publicación ya no estaba' : 'publicaciones ya no estaban'} en Metricool (borradas allí): quitadas de aquí también.`);
    setMc(out);
    setLoading(false);
  };
  useEffect(() => { void load(); }, [brand, start]); // eslint-disable-line react-hooks/exhaustive-deps

  const shift = (k: number) => {
    const d = new Date(y, m - 1 + k, 1);
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    setDay(null);
    ui('tap');
  };
  const clientOf = (id: string) => clients.find((c) => c.id === id);
  const dayList = day ? byDay[day] ?? [] : [];
  const dayMc = day ? mc[day] ?? [] : [];
  // Lo de Metricool que no es una publicación de Sunshine ya marcada (para no verlo dos veces)
  const [deleting, setDeleting] = useState('');
  /** Borrar de Metricool (con confirmación). */
  const remove = async (clientId: string, when: string, label: string, mcId?: string) => {
    const c = clientOf(clientId);
    if (!c) return;
    if (!cloudEnabled) return toast('En la vista previa no se borra.');
    if (!confirm(`¿Borrar de Metricool ${label}? No se puede deshacer.`)) return;
    setDeleting(mcId ?? when);
    try {
      const mode = await deleteFromMetricool(c, when, mcId);
      forgetScheduled(api, state, c.id, when, mcId);
      ui('pick');
      toast(deletedMsg(mode));
      await load();
    } catch (e) {
      toast(`No se ha borrado: ${(e as Error).message}`);
    } finally {
      setDeleting('');
    }
  };
  const loose = dayMc.filter((p) => !dayList.some((t) => state.posts[t.id]?.metricool?.when?.slice(0, 16) === p.date.slice(0, 16)));

  return (
    <div className="mcx mcx-page">
      <div className="mcx-head">
        <div className="mcx-month">
          <button type="button" aria-label="Mes anterior" onClick={() => shift(-1)}><ChevronLeft /></button>
          <b>{MES[m - 1]} {y}<ChevronDown /></b>
          <button type="button" aria-label="Mes siguiente" onClick={() => shift(1)}><ChevronRight /></button>
        </div>
        <div className="mcx-head-r">
          {cloudEnabled && <button type="button" className="mcx-ic" aria-label="Actualizar" onClick={() => void load()}><RefreshCw className={loading ? 'spin' : ''} /></button>}
          <button type="button" className="mcx-ic wide strong" onClick={() => openUploader({ semana: true })} title="Después de un rodaje: Banano reparte, escribe los copys y pone la hora de las 2 próximas semanas"><CalendarCheck />Semana lista</button>
          <button type="button" className="mcx-ic wide" onClick={() => openUploader()}><ImageUp />Subir varias</button>
        </div>
      </div>
      <div className="mcx-brands">
        <button type="button" aria-pressed={brand === 'todas'} onClick={() => pick('todas')}>Todas</button>
        {clients.map((c) => (
          <button key={c.id} type="button" aria-pressed={brand === c.id} className={`sw-${c.swatch}`} onClick={() => pick(c.id)}>
            {c.name}{!c.metricoolBlogId && <small> · sin Metricool</small>}
          </button>
        ))}
      </div>
      <div className="mcx-wd">{['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((d) => <span key={d}>{d}</span>)}</div>
      <div className="mcx-tz">🌐 Zona horaria de la marca: Europe/Madrid{client && !client.metricoolBlogId ? ' · esta marca no está en Metricool' : ''}</div>
      <div className="mcx-grid">
        {days.map((d) => {
          const list = byDay[d] ?? [];
          const extra = (mc[d] ?? []).length;
          const out = d.slice(0, 7) !== month;
          return (
            <button key={d} type="button" className={`mcx-cell${out ? ' out' : ''}${d === day ? ' sel' : ''}${d < today ? ' past' : ''}`} onClick={() => { ui('tap'); setDay(d === day ? null : d); }}>
              <span className={`n${d === today ? ' today' : ''}`}>{Number(d.slice(8))}</span>
              <span className="pills">
                {list.slice(0, 6).map((t) => <i key={t.id} className={`p ${pieceState(t)} sw-${clientOf(t.clientId ?? '')?.swatch ?? 'mint'}`} />)}
                {list.length > 6 && <em>+{list.length - 6}</em>}
                {!list.length && extra > 0 && <i className="p programada mc" />}
              </span>
            </button>
          );
        })}
      </div>

      {day && (
        <div className="mcx-daypanel">
          <div className="mcx-dp-h">
            <b>{DIA_L[weekday(day)]}, {Number(day.slice(8))} de {MES_L[Number(day.slice(5, 7)) - 1]}</b>
            {day === today && <span className="hoy">HOY</span>}
            {day >= today && <button type="button" className="mcx-plus" aria-label="Nueva publicación ese día" onClick={() => openComposer({ clientId: brand === 'todas' ? undefined : brand, date: day })}><Plus /></button>}
          </div>
          {!dayList.length && !loose.length && <p className="mcx-empty">No hay publicaciones este día</p>}
          {dayList.map((t) => {
            const c = clientOf(t.clientId ?? '');
            const card = state.posts[t.id];
            const st = pieceState(t);
            const inMc = card?.metricool?.ok ? dayMc.find((p) => p.date.slice(0, 16) === card.metricool?.when?.slice(0, 16)) : undefined;
            const kindL = t.kind === 'story' ? 'la historia' : 'la publicación';
            return (
              <div key={t.id} className="mcx-iw">
              <button type="button" className="mcx-item" onClick={() => openComposer({ taskId: t.id })}>
                <span className="th"><Img src={card?.image ?? card?.media?.find((x) => !/\.(mp4|mov|m4v|webm)/i.test(x))} /></span>
                <span className="tx">
                  <b>{card?.scheduledAt?.slice(11, 16) ?? t.time ?? 'Sin hora'} · {c?.name} <ActTag t={t} /></b>
                  <small>{t.kind === 'story' ? 'Historia' : card?.igType === 'REEL' || card?.format === 'Reel' ? 'Reel' : 'Post'}{card?.title ? ` · ${card.title}` : t.title && !/^(post|story)$/i.test(t.title) ? ` · ${t.title}` : ''}</small>
                  {card?.copy && <small className="cp">{card.copy.slice(0, 80)}</small>}
                </span>
                <span className={`st ${st}`}>{STATE_L[st]}</span>
              </button>
              {card?.metricool?.ok && c?.metricoolBlogId && t.status !== 'hecha' && (
                <button type="button" className="mcx-del" aria-label="Borrar de Metricool" title="Borrar de Metricool" disabled={!!deleting}
                  onClick={() => void remove(c.id, card.metricool!.when ?? `${t.date}T${card.scheduledAt?.slice(11, 16) ?? t.time ?? '00:00'}`, `${kindL} de ${c.name} del ${Number(t.date.slice(8))} a las ${(card.metricool!.when ?? '').slice(11, 16)}`, inMc?.id.split(':').slice(1).join(':'))}>
                  {deleting && deleting === (inMc?.id.split(':').slice(1).join(':') ?? card.metricool.when) ? <Loader2 className="spin" /> : <Trash2 />}
                </button>
              )}
              </div>
            );
          })}
          {loose.map((p) => (
            <div key={p.id} className="mcx-item mc">
              <span className="th">{p.image ? <img src={p.image} alt="" /> : <span />}</span>
              <span className="tx">
                <b>{p.date.slice(11, 16)} · {clientOf(p.id.split(':')[0])?.name}</b>
                <small>En Metricool{p.type ? ` · ${p.type === 'STORY' ? 'Historia' : p.type === 'REEL' ? 'Reel' : 'Post'}` : ''}{p.draft ? ' · borrador' : ''}</small>
                {p.text && <small className="cp">{p.text.slice(0, 80)}</small>}
              </span>
              <span className={`st ${p.draft ? 'sin-programar' : 'programada'}`}>{p.draft ? 'Borrador' : 'Programada'}</span>
              {(() => {
                const [cid, ...rest] = p.id.split(':');
                const mid = rest.join(':');
                const c = clientOf(cid);
                const kind = p.type === 'STORY' ? 'la historia' : p.type === 'REEL' ? 'el reel' : 'la publicación';
                return (
                  <button type="button" className="mcx-del" aria-label="Borrar de Metricool" title="Borrar de Metricool" disabled={!!deleting}
                    onClick={() => void remove(cid, p.date, `${kind} de ${c?.name ?? 'esta marca'} del ${Number(p.date.slice(8, 10))} a las ${p.date.slice(11, 16)}`, mid)}>
                    {deleting === mid ? <Loader2 className="spin" /> : <Trash2 />}
                  </button>
                );
              })()}
            </div>
          ))}
        </div>
      )}

      <button type="button" className="mcx-fab" aria-label="Nueva publicación" onClick={() => { ui('open'); openComposer({ clientId: brand === 'todas' ? undefined : brand, date: day && day >= today ? day : undefined }); }}><Plus /></button>
    </div>
  );
}
