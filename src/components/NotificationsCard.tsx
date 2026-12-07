import { useEffect, useState } from 'react';
import { Bell, BellOff, Send } from 'lucide-react';
import { useStore } from '../store/store';
import { CATEGORIES, type Prefs } from '../domain/notifications';
import { deviceName, disablePush, enablePush, loadPrefs, pushState, savePrefs, testPush, type PushState } from '../lib/push';
import { toast } from './ui';
import { apiFetch } from '../lib/notify';

interface Health {
  ok: boolean; db: string; members?: number; devices?: number;
  lastCron?: { at: string; ok: boolean; sent?: number; error?: string } | null;
  secrets: Record<string, boolean>;
}

export function Diagnostics() {
  const [h, setH] = useState<Health | null>(null);
  const [devices, setDevices] = useState<{ device: string; created_at: string; last_ok?: string }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const check = async () => {
    setBusy(true);
    try {
      const r = await fetch('/api/health');
      setH(await r.json());
      const d = await apiFetch('/api/push/devices', undefined, 'GET');
      if (d?.ok) setDevices((await d.json()).devices);
    } catch {
      toast('No se ha podido contactar con el servidor');
    }
    setBusy(false);
  };
  const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : '—');
  const mins = h?.lastCron?.at ? Math.round((Date.now() - Date.parse(h.lastCron.at)) / 60000) : null;
  return (
    <div style={{ marginTop: 12 }}>
      <button className="btn sm ghost" disabled={busy} onClick={check}>{busy ? 'Comprobando…' : 'Comprobar el servidor de avisos'}</button>
      {h && (
        <ul className="diag">
          <li className={h.db === 'ok' ? 'ok' : 'bad'}>Base de datos: {h.db === 'ok' ? 'bien' : h.db}</li>
          <li className={h.secrets.SUPABASE_SECRET_KEY ? 'ok' : 'bad'}>Clave del servidor (SUPABASE_SECRET_KEY): {h.secrets.SUPABASE_SECRET_KEY ? 'puesta' : 'falta'}</li>
          <li className={h.lastCron?.ok && mins !== null && mins < 20 ? 'ok' : 'bad'}>
            Avisos programados: {h.lastCron ? `última vuelta hace ${mins} min${h.lastCron.ok ? '' : ` · error: ${h.lastCron.error}`}` : 'todavía no ha dado ninguna vuelta'}
          </li>
          <li className={(h.devices ?? 0) > 0 ? 'ok' : 'bad'}>Dispositivos registrados (los dos): {h.devices ?? 0}</li>
          <li className={h.secrets.ANTHROPIC_API_KEY ? 'ok' : 'warn'}>Ayudante (ANTHROPIC_API_KEY): {h.secrets.ANTHROPIC_API_KEY ? 'conectado' : 'falta la clave'}</li>
          <li className={h.secrets.METRICOOL_TOKEN && h.secrets.METRICOOL_USER_ID ? 'ok' : 'warn'}>Metricool: {h.secrets.METRICOOL_TOKEN && h.secrets.METRICOOL_USER_ID ? 'conectado' : 'faltan METRICOOL_TOKEN y METRICOOL_USER_ID'}</li>
          {devices && devices.map((d, i) => <li key={i} className="ok">Tu {d.device || 'dispositivo'} · alta {fmt(d.created_at)} · último aviso entregado {fmt(d.last_ok)}</li>)}
        </ul>
      )}
    </div>
  );
}

export default function NotificationsCard({ bare }: { bare?: boolean }) {
  const { mode } = useStore();
  const [st, setSt] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [prefs, setPrefs] = useState<Prefs | null>(null);

  useEffect(() => {
    if (mode !== 'nube') return;
    void pushState().then(setSt);
    void loadPrefs().then(setPrefs).catch(() => setPrefs({}));
  }, [mode]);

  if (mode !== 'nube')
    return (
      <section className="card">
        <div className="card-h"><h3>Notificaciones</h3></div>
        <p className="muted" style={{ fontSize: 13, margin: 0 }}>Disponibles en la app instalada desde vuestra dirección, no en esta vista previa.</p>
      </section>
    );

  const run = async (fn: () => Promise<string | null | void>) => {
    setBusy(true);
    try {
      const msg = await fn();
      if (msg) toast(msg, undefined);
    } catch (e) {
      toast(`No se ha podido: ${(e as Error).message}`);
    }
    setBusy(false);
    setSt(await pushState());
  };

  const toggle = (id: string, v: boolean) => {
    const next = { ...(prefs ?? {}), [id]: v };
    setPrefs(next);
    void savePrefs(next);
  };

  const Wrap = bare ? 'div' : 'section';
  return (
    <Wrap className={bare ? undefined : 'card'}>
      <div className="card-h">
        <h3>{bare ? `Este dispositivo: ${deviceName()}` : 'Notificaciones'}</h3>
        {!bare && <span className="sub">{deviceName()}</span>}
      </div>
      {st === 'instalar' && (
        <p className="note" style={{ marginTop: 0 }}>
          En el iPhone las notificaciones solo funcionan desde la app instalada: Safari → Compartir → <b>Añadir a pantalla de inicio</b>, y abrid Sunshine desde ese icono.
        </p>
      )}
      {st === 'bloqueadas' && (
        <p className="note" style={{ marginTop: 0 }}>
          Las notificaciones están bloqueadas para Sunshine en este dispositivo. Actívalas en los ajustes del sistema (Notificaciones → Sunshine) y vuelve aquí.
        </p>
      )}
      {st === 'no-disponible' && <p className="note" style={{ marginTop: 0 }}>Este navegador no admite notificaciones push.</p>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        {st === 'activadas' ? (
          <>
            <span className="pill ok"><Bell />Activadas en este dispositivo</span>
            <button className="btn sm" disabled={busy} onClick={() => run(testPush)}><Send />Enviar prueba</button>
            <button className="btn sm ghost" disabled={busy} onClick={() => run(disablePush)}><BellOff />Desactivar aquí</button>
          </>
        ) : (
          st !== 'instalar' && st !== 'no-disponible' && (
            <button className="btn primary" disabled={busy || st === null} onClick={() => run(enablePush)}>
              <Bell />Activar en este dispositivo
            </button>
          )
        )}
      </div>
      <p className="muted" style={{ fontSize: 12.5 }}>Hay que activarlas una vez en cada iPhone y en cada ordenador.</p>

      <Diagnostics />

      <div className="label">Qué avisos quieres recibir</div>
      <div className="list">
        {CATEGORIES.map((c) => (
          <label className="trow" key={c.id} style={{ cursor: 'pointer' }}>
            <div className="body">
              <div className="title" style={{ fontWeight: 600 }}>{c.label}</div>
              <div className="meta"><span className="tag">{c.hint}</span></div>
            </div>
            <input type="checkbox" className="switch" checked={prefs?.[c.id] !== false} disabled={prefs === null} onChange={(e) => toggle(c.id, e.target.checked)} />
          </label>
        ))}
      </div>
      <p className="muted" style={{ fontSize: 12.5 }}>Estas preferencias son tuyas: se aplican en todos tus dispositivos.</p>
    </Wrap>
  );
}
