import { setUiSound, ui, uiSoundOn } from '../lib/uisound';
import { useEffect, useState, type ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import { Copy, Download, Plus, Trash2 } from 'lucide-react';
import { uid, useStore } from '../store/store';
import type { Rule, ThemePref } from '../domain/types';
import { SKINS, isSkin } from '../domain/types';
import { fmtDayMonth } from '../domain/dates';
import { DaysPicker, Field, Seg, toast } from '../components/ui';
import NotificationsCard from '../components/NotificationsCard';
import { AssistantMemory, CelebrateSettings, ClientTemplates, Connections } from '../components/SettingsParts';
import { SettingsLayout, type SectionKey } from '../components/SettingsLayout';
import { PoetryLibrary } from '../components/PoetryLibrary';
import { ShortcutSetup } from '../components/Shortcuts';
import { openWhatsNew } from '../components/WhatsNew';

export default function Settings() {
  const { state, api, mode, email, sync, signOut } = useStore();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [label, setLabel] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  const clientName = (id?: string) => state.clients.find((c) => c.id === id)?.name;
  const groups: { title: string; rules: Rule[] }[] = [
    { title: 'Agencia', rules: state.rules.filter((r) => !r.clientId) },
    ...state.clients.filter((c) => !c.archived).map((c) => ({ title: c.name, rules: state.rules.filter((r) => r.clientId === c.id) })),
  ].filter((g) => g.rules.length);

  const describe = (r: Rule) => {
    switch (r.type) {
      case 'story': return 'Subir story · su tarea de crear se reparte en los días de producción';
      case 'post': return 'Subir post · su tarea de crear se reparte en los días de producción';
      case 'meta_ads': return '3 anuncios por producción, en días distintos · se lanzan el 15 · revisión los miércoles';
      case 'planificar': return 'Primer día de cada producción';
      case 'patri': return 'Viernes por la mañana, para los dos';
      default: return 'Tarea recurrente';
    }
  };

  const json = () => api.exportJSON();
  const download = () => {
    try {
      const blob = new Blob([json()], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `sunshine-copia-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch {
      toast('No se pudo descargar aquí. Usa «Copiar datos».');
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(json());
      toast('Datos copiados');
    } catch {
      toast('El navegador no permite copiar aquí');
    }
  };

  const content: Record<SectionKey, ReactNode> = {
    poesia: <PoetryLibrary />,
    atajos: <ShortcutSetup />,
    avisos: (
      <>
          <NotificationsCard bare />
          <CelebrateSettings />
      </>
    ),
    memoria: (
      <>
          <AssistantMemory />
      </>
    ),
    marcas: (
      <>
          <ClientTemplates />
      </>
    ),
    auto: (
      <>
            <p className="note" style={{ marginTop: 0 }}>
              Cambiar los días recalcula solo las tareas futuras que no hayáis tocado. Lo hecho, lo quitado con ✕ o lo editado a mano se conserva y nunca se duplica.
            </p>
            {groups.map((g) => (
              <div key={g.title} style={{ marginTop: 14 }}>
                <div className="label">{g.title}</div>
                <div className="list">
                  {g.rules.map((r) => (
                    <div className="trow" key={r.id} style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}>
                      <div className="body" style={{ cursor: 'default', minWidth: 200 }}>
                        <div className="title">{r.title}{r.clientId && r.type !== 'story' && r.type !== 'post' ? ` · ${clientName(r.clientId)}` : ''}</div>
                        <div className="meta">
                          <span className="tag">{describe(r)}</span>
                          {r.time && <span className="tag">{r.timeMode === 'antes' ? 'antes de las' : 'a las'} {r.time}</span>}
                        </div>
                      </div>
                      {(r.type === 'story' || r.type === 'post' || r.type === 'custom') && (
                        <DaysPicker value={r.days} onChange={(days) => api.updateRule(r.id, { days })} />
                      )}
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, minHeight: 40 }}>
                        <input type="checkbox" checked={r.active} onChange={(e) => api.updateRule(r.id, { active: e.target.checked })} />
                        Activa
                      </label>
                      {r.type === 'custom' && (
                        <button className="icon-btn ghost" aria-label="Eliminar regla" onClick={() => { api.removeRule(r.id); toast('Regla eliminada'); }}><Trash2 /></button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
      </>
    ),
    festivos: (
      <>
            <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>Esos días no se generan tareas de producción. Lo que se sube sigue apareciendo para dejarlo programado.</p>
            <div className="list">
              {state.holidays.map((h) => (
                <div className="trow" key={h.id}>
                  <div className="body" style={{ cursor: 'default' }}>
                    <div className="title">{h.label}</div>
                    <div className="meta"><span className="tag">{fmtDayMonth(h.from)}{h.to !== h.from ? ` – ${fmtDayMonth(h.to)}` : ''}</span></div>
                  </div>
                  <button className="icon-btn ghost" aria-label="Quitar" onClick={() => api.removeHoliday(h.id)}><Trash2 /></button>
                </div>
              ))}
            </div>
            <form className="form" style={{ marginTop: 10 }} onSubmit={(e) => {
              e.preventDefault();
              if (!from) return;
              api.addHoliday({ id: uid(), from, to: to && to >= from ? to : from, label: label.trim() || 'Festivo' });
              setFrom(''); setTo(''); setLabel('');
              toast('Festivo añadido');
            }}>
              <Field label="Nombre"><input className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Festivo local" /></Field>
              <div className="row2">
                <Field label="Desde"><input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
                <Field label="Hasta"><input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
              </div>
              <div><button className="btn" disabled={!from}><Plus />Añadir</button></div>
            </form>
      </>
    ),
    apariencia: (
      <>
            <Seg value={isSkin(state.theme) ? ('' as ThemePref) : state.theme} onChange={api.setTheme} options={[{ v: 'system', l: 'Automático' }, { v: 'light', l: 'Claro' }, { v: 'dark', l: 'Oscuro' }]} />
            <div className="label" style={{ marginTop: 6 }}>Temas especiales</div>
            <div className="skin-picks">
              {SKINS.map((k) => (
                <button key={k.id} type="button" className={`skin-pick sp-${k.id}`} aria-pressed={state.theme === k.id} onClick={() => api.setTheme(k.id)}>
                  <span className="sp-sw" aria-hidden="true" />
                  <b>{k.name}</b>
                  <small>{k.hint}</small>
                </button>
              ))}
            </div>
            <p className="muted" style={{ fontSize: 12.5 }}>El tema se guarda en cada dispositivo. Foco mantiene siempre su fondo.</p>
            <UiSoundToggle />
            {mode === 'demo' ? (
              <>
                <div className="label">Quién está usando este dispositivo</div>
                <Seg value={state.currentUser} onChange={api.setUser} options={[{ v: 'jenni', l: 'Jenni' }, { v: 'sergio', l: 'Sergio' }]} />
              </>
            ) : (
              <>
                <div className="label">Cuenta</div>
                <p style={{ margin: '0 0 10px', fontSize: 14 }}>{state.currentUser === 'jenni' ? 'Jenni' : 'Sergio'} · {email}</p>
                <p className="muted" style={{ fontSize: 13 }}>Sincronización: {sync === 'sincronizado' ? 'todo guardado y al día' : sync}</p>
                <button className="btn" onClick={() => void signOut()}>Cerrar sesión</button>
              </>
            )}
      </>
    ),
    conexiones: (
      <>
          <Connections />
      </>
    ),
    datos: (
      <>
            <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
              {mode === 'nube'
                ? 'Todo se guarda automáticamente en la base de datos compartida. Además, cada lunes a primera hora Sunshine hace una copia de todo y la guarda en su almacén privado (se quedan las 8 últimas). Desde aquí podéis descargar cualquiera, o una copia de ahora mismo.'
                : 'En esta vista previa los datos se guardan solo en este navegador.'}
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn" onClick={download}><Download />Exportar datos</button>
              <button className="btn" onClick={copy}><Copy />Copiar datos</button>
            </div>
            {mode === 'nube' && <WeeklyBackups />}
            {mode === 'demo' && <div style={{ marginTop: 14 }}>
              {confirmReset ? (
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 13 }}>Se borra todo lo de este navegador y vuelve al estado inicial.</span>
                  <button className="btn sm danger" onClick={() => { api.resetDemo(); setConfirmReset(false); toast('Datos restablecidos'); }}>Restablecer</button>
                  <button className="btn sm ghost" onClick={() => setConfirmReset(false)}>Cancelar</button>
                </div>
              ) : (
                <button className="btn ghost danger" onClick={() => setConfirmReset(true)}>Restablecer datos de prueba</button>
              )}
            </div>}
      </>
    ),
    instalar: (
      <>
            <dl className="kv">
              <dt>iPhone</dt><dd>Safari → Compartir → Añadir a pantalla de inicio. Al abrirla desde el icono podréis activar las notificaciones.</dd>
              <dt>Mac</dt><dd>Safari → Archivo → Añadir al Dock.</dd>
              <dt>Windows</dt><dd>Edge o Chrome → icono «Instalar» en la barra de direcciones.</dd>
            </dl>
            <p className="muted" style={{ fontSize: 12.5 }}>Dirección: sunshine.serlordyt.workers.dev</p>
            <button className="btn sm" onClick={openWhatsNew}>✨ Ver las novedades de la última versión</button>
      </>
    ),
  };
  const kicker = mode === 'nube' ? `Sesión iniciada como ${email ?? ''}` : 'Vista previa · datos solo en este navegador';
  return <SettingsLayout content={content} kicker={kicker} />;
}

function UiSoundToggle() {
  const [on, setOn] = useState(uiSoundOn());
  return (
    <label className="check-line" style={{ marginTop: 4 }}>
      <input type="checkbox" checked={on} onChange={(e) => { setUiSound(e.target.checked); setOn(e.target.checked); if (e.target.checked) ui('pick'); }} />
      Sonidos suaves al moverte por la app (pestañas, menús…)
    </label>
  );
}

/** «2026-12-21.json» → «21 dic 2026»; «antes-quitar-marca-2026-12-23.json» → «Antes de quitar marca (23 dic)». */
function backupLabel(n: string): string {
  const fmt = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
  if (/^\d{4}-\d{2}-\d{2}\.json$/.test(n)) return fmt(n.slice(0, 10));
  const d = n.match(/(\d{4}-\d{2}-\d{2})\.json$/)?.[1];
  const what = n.replace(/^antes-/, '').replace(/-?\d{4}-\d{2}-\d{2}\.json$/, '').replace(/\.json$/, '').replace(/-/g, ' ');
  return `Antes de ${what}${d ? ` (${fmt(d)})` : ''}`;
}

/** Las copias que hace el servidor (almacén privado): las de los lunes y las de antes de cada cambio. */
function WeeklyBackups() {
  const [list, setList] = useState<string[] | null>(null);
  useEffect(() => {
    void supabase?.storage
      .from('media')
      .list('backups', { limit: 20, sortBy: { column: 'name', order: 'desc' } })
      .then(({ data }) => setList((data ?? []).map((f) => f.name).filter((n) => /^(\d{4}-\d{2}-\d{2}|antes-[a-z0-9-]+)\.json$/.test(n))));
  }, []);
  const open = async (name: string) => {
    const { data } = (await supabase?.storage.from('media').createSignedUrl(`backups/${name}`, 600, { download: `sunshine-${name}` })) ?? {};
    if (data?.signedUrl) location.href = data.signedUrl;
    else toast('No se ha podido descargar.');
  };
  return (
    <div style={{ marginTop: 14 }}>
      <div className="label">Copias de los lunes y de antes de cada cambio</div>
      {list === null ? (
        <p className="muted" style={{ fontSize: 13 }}>Cargando…</p>
      ) : list.length === 0 ? (
        <p className="muted" style={{ fontSize: 13 }}>Todavía no hay ninguna: la primera se hará el próximo lunes por la mañana.</p>
      ) : (
        <div className="chips-row" style={{ marginTop: 6 }}>
          {list.map((n) => (
            <button key={n} className="chip-btn" onClick={() => void open(n)}><Download />{backupLabel(n)}</button>
          ))}
        </div>
      )}
    </div>
  );
}
