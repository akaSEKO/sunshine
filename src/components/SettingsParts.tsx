import { useEffect, useState, type ReactNode } from 'react';
import { ChevronDown, ExternalLink, Plus, X } from 'lucide-react';
import { useStore } from '../store/store';
import type { Client } from '../domain/types';
import { Field, toast } from './ui';
import { apiFetch } from '../lib/notify';
import { cloudEnabled } from '../lib/supabase';
import { Diagnostics } from './NotificationsCard';
import { loadCelebrate, playSfx, saveCelebrate, type CelebrateCfg } from '../lib/celebrate';

export function Section({ title, sub, children, defaultOpen }: { title: ReactNode; sub?: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  return (
    <details className="sect card" open={defaultOpen}>
      <summary>
        <div>
          <h2>{title}</h2>
          {sub && <span className="sub">{sub}</span>}
        </div>
        <ChevronDown className="chev" />
      </summary>
      <div className="sect-b">{children}</div>
    </details>
  );
}

function ListEditor({ items, onChange, placeholder, chips, multiline }: { items: string[]; onChange: (v: string[]) => void; placeholder: string; chips?: boolean; multiline?: boolean }) {
  const [v, setV] = useState('');
  const addAll = () => {
    const parts = chips ? v.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean).map((x) => (x.startsWith('#') ? x : '#' + x)) : [v.trim()].filter(Boolean);
    if (!parts.length) return;
    onChange([...new Set([...items, ...parts])]);
    setV('');
  };
  return (
    <div>
      <div className={chips ? 'chips-row' : 'list'}>
        {items.map((x) =>
          chips ? (
            <span key={x} className="chip-btn static">{x}<button aria-label={`Quitar ${x}`} onClick={() => onChange(items.filter((y) => y !== x))}><X /></button></span>
          ) : (
            <div className="trow" key={x}>
              <div className="body" style={{ cursor: 'default' }}><div className="title" style={{ fontWeight: 500 }}>{x}</div></div>
              <button className="icon-btn ghost" aria-label="Quitar" onClick={() => onChange(items.filter((y) => y !== x))}><X /></button>
            </div>
          ),
        )}
        {!items.length && <span className="muted" style={{ fontSize: 13 }}>Nada todavía.</span>}
      </div>
      <form style={{ display: 'flex', gap: 8, marginTop: 8 }} onSubmit={(e) => { e.preventDefault(); addAll(); }}>
        {multiline ? (
          <textarea className="textarea" style={{ minHeight: 60 }} value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} />
        ) : (
          <input className="input" value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} />
        )}
        <button className="btn" disabled={!v.trim()} aria-label="Añadir"><Plus /></button>
      </form>
    </div>
  );
}

function useBrands() {
  const [brands, setBrands] = useState<{ blogId: string; name: string; instagram?: string }[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!cloudEnabled) return;
    apiFetch('/api/metricool/brands', undefined, 'GET')
      .then(async (r) => {
        const j = await r?.json().catch(() => ({}));
        if (r?.ok) setBrands(j.brands ?? []);
        else setErr(j?.error ?? '');
      })
      .catch(() => undefined);
  }, []);
  return { brands, err };
}

function Url({ c, up, k, label, ph }: { c: Client; up: (p: Partial<Client>) => void; k: 'canvaFeed' | 'canvaStories'; label: string; ph: string }) {
  const [v, setV] = useState(c[k] ?? '');
  return (
    <Field label={label}>
      <div style={{ display: 'flex', gap: 8 }}>
        <input className="input" inputMode="url" value={v} placeholder={ph} onChange={(e) => setV(e.target.value)} onBlur={() => v !== (c[k] ?? '') && (/^https?:\/\//.test(v) || !v ? (up({ [k]: v || undefined }), toast('Enlace guardado')) : toast('Pega el enlace completo (https://…)'))} />
        {c[k] && <a className="icon-btn" href={c[k]} target="_blank" rel="noopener noreferrer" aria-label="Probar enlace"><ExternalLink /></a>}
      </div>
    </Field>
  );
}

function ClientTpl({ c, brands }: { c: Client; brands: { blogId: string; name: string; instagram?: string }[] | null }) {
  const { api } = useStore();
  const up = (p: Partial<Client>) => api.updateClient(c.id, p);
  const [ig, setIg] = useState(c.igUsername ?? '');
  const [blog, setBlog] = useState(c.metricoolBlogId ?? '');
  return (
    <Section title={<span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><span className={`dot-sw sw-${c.swatch}`} />{c.name}</span>} sub={[c.hashtags?.length && `${c.hashtags.length} hashtags`, c.ctas?.length && `${c.ctas.length} CTAs`, c.metricoolBlogId && 'Metricool ✓', (c.canvaFeed || c.canvaStories) && 'Canva ✓'].filter(Boolean).join(' · ') || 'Sin plantillas'}>
      <div className="form">
        <div className="row2">
          <Field label="Usuario de Instagram">
            <input className="input" value={ig} onChange={(e) => setIg(e.target.value)} onBlur={() => ig !== (c.igUsername ?? '') && up({ igUsername: ig.replace(/^@/, '') || undefined })} placeholder="big_laverapizza" />
          </Field>
          <Field label="Nº de marca en Metricool (blogId=… en la dirección)">
            {brands?.length ? (
              <select className="select" value={c.metricoolBlogId ?? ''} onChange={(e) => up({ metricoolBlogId: e.target.value || undefined })}>
                <option value="">Sin asociar</option>
                {brands.map((b) => <option key={b.blogId} value={b.blogId}>{b.name}{b.instagram ? ` · @${b.instagram}` : ''}</option>)}
              </select>
            ) : (
              <input className="input" inputMode="numeric" value={blog} onChange={(e) => setBlog(e.target.value)} onBlur={() => blog !== (c.metricoolBlogId ?? '') && up({ metricoolBlogId: blog.trim() || undefined })} placeholder="Opcional: abre Metricool en esta marca" />
            )}
          </Field>
        </div>
        <Url c={c} up={up} k="canvaFeed" label="Canva · carpeta o diseño del feed" ph={`Enlace de «feed ${c.name}»`} />
        <Url c={c} up={up} k="canvaStories" label="Canva · historias" ph={`Enlace de «historias ${c.name}»`} />
        <Field label="Hashtags guardados"><ListEditor chips items={c.hashtags ?? []} onChange={(hashtags) => up({ hashtags })} placeholder="#onda #pizzanapoletana…" /></Field>
        <Field label="CTAs"><ListEditor items={c.ctas ?? []} onChange={(ctas) => up({ ctas })} placeholder="Reserva por DM 📩" /></Field>
      </div>
    </Section>
  );
}

export function ClientTemplates() {
  const { state } = useStore();
  const { brands, err } = useBrands();
  return (
    <div className="sections nested">
      <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
        Hashtags y CTAs para preparar las publicaciones. Los enlaces de Canva abren la app de Canva en el móvil.
        {err && <><br />Metricool: {err}</>}
      </p>
      {state.clients.filter((c) => !c.archived).map((c) => <ClientTpl key={c.id} c={c} brands={brands} />)}
    </div>
  );
}

function BrandMemory({ c }: { c: Client }) {
  const { api } = useStore();
  const up = (p: Partial<Client>) => api.updateClient(c.id, p);
  const copies = c.lastCopies ?? [];
  return (
    <Section
      title={<span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><span className={`dot-sw sw-${c.swatch}`} />{c.name}</span>}
      sub={`${(c.knowledge ?? []).length} datos · ${copies.length} copys`}
    >
      <div className="form">
        <Field label="Lo más importante de la marca (cómo se hace, tono, datos, lo que nunca hay que decir…)">
          <ListEditor multiline items={c.knowledge ?? []} onChange={(knowledge) => up({ knowledge })} placeholder="Las masas de BIG fermentan 48 h y se hornean a 450 °C…" />
        </Field>
        <Field label="Copys de la marca (los que usáis se guardan solos; aquí podéis añadir otros de ejemplo)">
          <ListEditor
            multiline
            items={copies.map((x) => x.text)}
            onChange={(v) => up({ lastCopies: [...v.filter((text) => !copies.some((x) => x.text === text)).map((text) => ({ at: new Date().toISOString(), text })), ...copies.filter((x) => v.includes(x.text))].slice(0, 15) })}
            placeholder="Pega un copy que os guste de esta marca"
          />
        </Field>
      </div>
    </Section>
  );
}

export function AssistantMemory() {
  const { state } = useStore();
  return (
    <div className="sections nested">
      <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
        Lo que el ayudante sabe de cada marca. Cada copy que preparáis en «Programar» se guarda aquí automáticamente al abrir Metricool, y lo usa para imitar el tono sin repetirse. También aprende si le decís en el chat «recuerda que…».
      </p>
      {state.clients.filter((c) => !c.archived).map((c) => <BrandMemory key={c.id} c={c} />)}
    </div>
  );
}

export function Connections() {
  return (
    <div>
      <Diagnostics />
      <dl className="kv" style={{ marginTop: 14 }}>
        <dt>Ayudante</dt>
        <dd>Necesita el secreto <code>ANTHROPIC_API_KEY</code> en Cloudflare (sunshine → Settings → Variables and Secrets → tipo Secret). Se crea en console.anthropic.com → API Keys.</dd>
        <dt>Metricool</dt>
        <dd>Con vuestro plan (Starter), «Programar» prepara el copy y los hashtags, los copia y abre Metricool para terminar allí. Si algún día pasáis a Advanced, añadiendo <code>METRICOOL_TOKEN</code> y <code>METRICOOL_USER_ID</code> en Cloudflare se programa directamente desde Sunshine.</dd>
      </dl>
      <p className="muted" style={{ fontSize: 12.5, marginBottom: 0 }}>Las claves nunca se escriben en la app ni en el chat: solo en Cloudflare.</p>
    </div>
  );
}

export function CelebrateSettings() {
  const [c, setC] = useState<CelebrateCfg>(loadCelebrate);
  const set = (p: Partial<CelebrateCfg>) => {
    const n = { ...c, ...p };
    setC(n);
    saveCelebrate(n);
  };
  return (
    <div style={{ marginTop: 18 }}>
      <div className="label">Al completar algo (en este dispositivo)</div>
      <label className="check-line"><input type="checkbox" checked={c.sound} onChange={(e) => { set({ sound: e.target.checked }); if (e.target.checked) playSfx('subido'); }} /> Sonido de celebración</label>
      <label className="check-line"><input type="checkbox" checked={c.confetti} onChange={(e) => set({ confetti: e.target.checked })} /> Confeti</label>
      <label className="check-line"><input type="checkbox" checked={c.notify} onChange={(e) => set({ notify: e.target.checked })} /> Notificación de «¡Felicidades!»</label>
      <div className="chips-row" style={{ marginTop: 6 }}>
        <span className="muted" style={{ fontSize: 12.5 }}>Escuchar:</span>
        <button className="chip-btn" onClick={() => playSfx('terminado')}>Terminado</button>
        <button className="chip-btn" onClick={() => playSfx('programado')}>Programado</button>
        <button className="chip-btn" onClick={() => playSfx('subido')}>Subido</button>
      </div>
    </div>
  );
}
