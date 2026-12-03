import { useEffect, useState } from 'react';
import { Bell, BellOff, Send } from 'lucide-react';
import { useStore } from '../store/store';
import { CATEGORIES, type Prefs } from '../domain/notifications';
import { deviceName, disablePush, enablePush, loadPrefs, pushState, savePrefs, testPush, type PushState } from '../lib/push';
import { toast } from './ui';

export default function NotificationsCard() {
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
      if (msg) toast(msg);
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

  return (
    <section className="card">
      <div className="card-h">
        <h3>Notificaciones</h3>
        <span className="sub">{deviceName()}</span>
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
    </section>
  );
}
