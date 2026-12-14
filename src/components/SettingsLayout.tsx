// Ajustes divididos en apartados: un botón grande por apartado; cada uno abre su página.
import { useEffect, useState, type ReactNode } from 'react';
import {
  Bell, BrainCircuit, CalendarOff, ChevronLeft, ChevronRight, Database, Feather, Palette, Plug, Repeat, Share, Smartphone, Store,
} from 'lucide-react';
import { useStore } from '../store/store';
import { SKINS } from '../domain/types';
import { ui } from '../lib/uisound';

export type SectionKey = 'atajos' | 'poesia' | 'apariencia' | 'avisos' | 'marcas' | 'memoria' | 'auto' | 'festivos' | 'conexiones' | 'datos' | 'instalar';

interface Meta { key: SectionKey; title: string; sub: string; icon: typeof Bell; c: string; c2: string; group: 'tu' | 'equipo' | 'app' }
export const SECTIONS: Meta[] = [
  { key: 'apariencia', title: 'Apariencia y cuenta', sub: 'Temas, sonidos y quién usa el dispositivo', icon: Palette, c: '#ffb3d9', c2: '#e14fa0', group: 'tu' },
  { key: 'avisos', title: 'Notificaciones', sub: 'Avisos, celebraciones y diagnóstico', icon: Bell, c: '#ffd84d', c2: '#ffab2e', group: 'tu' },
  { key: 'poesia', title: 'Poesía', sub: 'Alejandra Pizarnik: frases de Foco y poema del día', icon: Feather, c: '#a9c3e8', c2: '#3f63a8', group: 'tu' },
  { key: 'atajos', title: 'Atajos del iPhone', sub: 'De Instagram a la biblioteca', icon: Share, c: '#f58fd0', c2: '#8a49ff', group: 'tu' },
  { key: 'instalar', title: 'Instalar la app', sub: 'iPhone, Mac y Windows', icon: Smartphone, c: '#d6d6d6', c2: '#8a8a8a', group: 'tu' },
  { key: 'marcas', title: 'Marcas', sub: 'Plantillas, hashtags, Canva y Metricool', icon: Store, c: '#ffab84', c2: '#ff6f3c', group: 'equipo' },
  { key: 'memoria', title: 'Memoria de Banano', sub: 'Lo que sabe de cada marca', icon: BrainCircuit, c: '#ffe27a', c2: '#ffc21a', group: 'equipo' },
  { key: 'auto', title: 'Automatizaciones', sub: 'Días de stories, posts y tareas fijas', icon: Repeat, c: '#8fe3bd', c2: '#2fbf8a', group: 'equipo' },
  { key: 'festivos', title: 'Festivos y vacaciones', sub: 'Días sin producción', icon: CalendarOff, c: '#ffb1a8', c2: '#f2545b', group: 'equipo' },
  { key: 'conexiones', title: 'Conexiones', sub: 'Ayudante (Claude) y Metricool', icon: Plug, c: '#8cc8ff', c2: '#3f8cff', group: 'app' },
  { key: 'datos', title: 'Datos y copias', sub: 'Exportar y copia de seguridad', icon: Database, c: '#b9a3ff', c2: '#7c5cff', group: 'app' },
];

const GROUP_LABEL = { tu: 'Para ti', equipo: 'Marcas y Banano', app: 'La app' } as const;

function Ic({ m, size = 44 }: { m: Meta; size?: number }) {
  const I = m.icon;
  return (
    <span className="app-ic st-ic" style={{ ['--c' as any]: m.c, ['--c2' as any]: m.c2, width: size, height: size, borderRadius: size * 0.3 }}>
      <I size={size * 0.48} strokeWidth={2} color="#fff" />
    </span>
  );
}

/** Tarjeta de arriba: quién eres, el tema y cómo va la sincronización. */
function Profile({ kicker, onTheme }: { kicker: string; onTheme: () => void }) {
  const { state, mode, sync } = useStore();
  const me = state.currentUser;
  const skin = SKINS.find((s) => s.id === state.theme);
  const theme = skin ? skin.name : state.theme === 'dark' ? 'Oscuro' : state.theme === 'light' ? 'Claro' : 'Automático';
  return (
    <div className="st-prof">
      <span className={`avatar ${me} st-av`}>{me === 'jenni' ? 'J' : 'S'}</span>
      <div className="st-prof-t">
        <b>{me === 'jenni' ? 'Jenni' : 'Sergio'}</b>
        <span>{kicker}</span>
        <span className="st-sync">{mode === 'nube' ? (sync === 'sincronizado' ? '● Todo guardado y al día' : `● ${sync}`) : '● Guardado en este navegador'}</span>
      </div>
      <button className="st-theme" onClick={onTheme}>
        <Palette />
        <span><small>Tema</small>{theme}</span>
      </button>
    </div>
  );
}

/** Página de un apartado, con su botón de volver. */
function SubPage({ m, children, onBack }: { m: Meta; children: ReactNode; onBack: () => void }) {
  return (
    <div className="st-sub">
      <button className="st-back" onClick={onBack}><ChevronLeft />Ajustes</button>
      <div className="st-sub-h">
        <Ic m={m} size={56} />
        <div>
          <h1>{m.title}</h1>
          <p>{m.sub}</p>
        </div>
      </div>
      <div className="card st-body">{children}</div>
    </div>
  );
}

export function SettingsLayout({ content, kicker }: { content: Record<SectionKey, ReactNode>; kicker: string }) {
  const [open, setOpen] = useState<SectionKey | null>(null);
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [open]);
  const pick = (k: SectionKey | null) => {
    ui('tap');
    setOpen(k);
  };
  const meta = SECTIONS.find((s) => s.key === open);
  // Un apartado abierto ocupa la página, con su botón de volver
  if (meta) return <SubPage m={meta} onBack={() => pick(null)}>{content[meta.key]}</SubPage>;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Ajustes</h1>
        </div>
      </div>
      <Profile kicker={kicker} onTheme={() => pick('apariencia')} />
      {(['tu', 'equipo', 'app'] as const).map((g) => (
        <div key={g} className="st-group">
          <h4>{GROUP_LABEL[g]}</h4>
          <div className="st-list">
            {SECTIONS.filter((m) => m.group === g).map((m) => (
              <button key={m.key} className="st-row" onClick={() => pick(m.key)}>
                <Ic m={m} size={34} />
                <span><b>{m.title}</b><small>{m.sub}</small></span>
                <ChevronRight className="st-chev" />
              </button>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
