import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  BookHeart, CalendarDays, Images, Clapperboard, Euro, FolderKanban, Headphones, House, LayoutTemplate, ListChecks, Settings as SettingsIcon, Sparkles, Users, WandSparkles, Zap,
  type LucideIcon, Lightbulb, ImageUp } from 'lucide-react';
import { useStore } from '../store/store';
import { go, href, type Route } from '../router';
import { APODOS, BananoSvg, SALUDOS } from './Banano';
import { openAssistant } from './Assistant';
import { openUploader } from './Uploader';
import { anim, BOUNCY, buzz, POP, SOFT } from '../lib/motion';
import { ui } from '../lib/uisound';

/* ---------- Logo: el sol nuevo ---------- */
export function SunLogo({ size = 20 }: { size?: number }) {
  return (
    <svg className="sun-logo" width={size} height={size} viewBox="-50 -50 100 100" aria-hidden="true">
      <circle r="30" fill="#ffb020" />
      <circle r="30" fill="none" stroke="#ffb020" strokeWidth="6" strokeDasharray="4.14 10.36" transform="scale(1.45)" strokeLinecap="round" />
    </svg>
  );
}
export function Wordmark({ size = 20 }: { size?: number }) {
  return (
    <span className="wordmark" style={{ fontSize: size + 1 }}>
      <SunLogo size={size} />
      <b>sunshine</b>
    </span>
  );
}

/* ---------- Accesos ---------- */
export interface Access { key: string; label: string; icon: LucideIcon; c: string; c2: string; route?: Route; action?: () => void }
export function accessCatalog(me: 'jenni' | 'sergio'): Access[] {
  const other = me === 'jenni' ? 'sergio' : 'jenni';
  return [
    { key: 'inicio', label: 'Inicio', icon: House, c: '#ffd84d', c2: '#ffab2e', route: { name: 'inicio' } },
    { key: 'tareas', label: 'Tareas', icon: ListChecks, c: '#8fe3bd', c2: '#2fbf8a', route: { name: 'tareas', user: me } },
    { key: 'foco', label: 'Foco', icon: Headphones, c: '#b9a3ff', c2: '#7c5cff', route: { name: 'foco' } },
    { key: 'journal', label: 'Journal', icon: BookHeart, c: '#ff9cc6', c2: '#ff5c9a', route: { name: 'journal' } },
    { key: 'planes', label: 'Plan', icon: LayoutTemplate, c: '#8cc8ff', c2: '#3f8cff', route: { name: 'planes' } },
    { key: 'fotos', label: 'Edición de foto', icon: WandSparkles, c: '#ffab84', c2: '#ff6f3c', route: { name: 'fotos' } },
    { key: 'cobros', label: 'Cobros y gastos', icon: Euro, c: '#c6e86a', c2: '#7fbf1f', route: { name: 'cobros' } },
    { key: 'ideas', label: 'Ideas Flash', icon: Zap, c: '#6fe0d8', c2: '#13b5a8', route: { name: 'ideas' } },
    { key: 'creador', label: 'Creador', icon: Images, c: '#ffb3d9', c2: '#e14fa0', route: { name: 'creador' } },
    { key: 'caja', label: 'Biblioteca', icon: Lightbulb, c: '#fff08a', c2: '#f5b800', route: { name: 'caja' } },
    { key: 'subir', label: 'Subir publicaciones', icon: ImageUp, c: '#ffd27a', c2: '#f29a16', action: () => openUploader() },
    { key: 'ayudante', label: 'Ayudante', icon: Sparkles, c: '#ffe27a', c2: '#ffc21a', action: () => openAssistant() },
    { key: 'calendario', label: 'Calendario', icon: CalendarDays, c: '#ffb1a8', c2: '#f2545b', route: { name: 'calendario' } },
    { key: 'clientes', label: 'Clientes', icon: Users, c: '#a9b8ff', c2: '#5468ff', route: { name: 'clientes' } },
    { key: 'rodajes', label: 'Rodajes y reuniones', icon: Clapperboard, c: '#e3b6ff', c2: '#b05cff', route: { name: 'rodajes' } },
    { key: 'proyectos', label: 'Proyectos', icon: FolderKanban, c: '#ffd0a1', c2: '#f08a24', route: { name: 'proyectos' } },
    { key: 'otro', label: `Tareas de ${other === 'jenni' ? 'Jenni' : 'Sergio'}`, icon: ListChecks, c: '#b8e4f0', c2: '#2aa7c9', route: { name: 'tareas', user: other } },
    { key: 'ajustes', label: 'Ajustes', icon: SettingsIcon, c: '#d6d6d6', c2: '#8a8a8a', route: { name: 'ajustes' } },
  ];
}
const DEFAULT_KEYS = ['inicio', 'tareas', 'foco', 'journal', 'planes', 'fotos', 'cobros', 'ideas', 'ayudante'];
const KEYS = 'sunshine.accesos';
const loadKeys = (): string[] => {
  try {
    const k = JSON.parse(localStorage.getItem(KEYS) ?? 'null');
    if (Array.isArray(k) && k.length === 9) return k;
  } catch {
    /* */
  }
  return DEFAULT_KEYS;
};

export function runAccess(a: Access) {
  if (a.route) go(a.route);
  if (a.action) setTimeout(a.action, 350);
}

function AppIcon({ a, size = 76 }: { a: Access; size?: number }) {
  const Icon = a.icon;
  return (
    <span className="app-ic" style={{ ['--c' as any]: a.c, ['--c2' as any]: a.c2, width: size, height: size, borderRadius: size * 0.32 }}>
      <Icon size={size * 0.37} strokeWidth={2} color="#fff" />
    </span>
  );
}

/* ---------- Pantalla de carga ---------- */
// Siempre igual de larga (no depende de lo rápido que sea el móvil): gira suave, acelera y ¡pum!
const SPLASH_MS = 1900;
export function Splash({ ready, onLeave, onGone }: { ready: boolean; onLeave: () => void; onGone: () => void }) {
  const disc = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [minDone, setMinDone] = useState(false);
  const [forced, setForced] = useState(false);
  const spin = useRef<Animation | null>(null);
  useEffect(() => {
    // Arranca despacio y coge velocidad, como un disco
    const d = disc.current;
    const a1 = anim(d, [{ rotate: '0deg' }, { rotate: '360deg' }], { duration: 1100, easing: 'cubic-bezier(.45,0,.55,1)' });
    a1?.finished.then(() => {
      spin.current = anim(d, [{ rotate: '0deg' }, { rotate: '360deg' }], { duration: 850, iterations: Infinity, easing: 'linear' });
    }, () => {});
    spin.current = a1;
    anim(d?.parentElement, [{ scale: 0.4, opacity: 0 }, { scale: 1, opacity: 1 }], { ...POP, fill: 'backwards' });
    const t = setTimeout(() => setMinDone(true), SPLASH_MS);
    const f = setTimeout(() => setForced(true), 7000); // si la red tarda mucho, no nos quedamos aquí
    return () => { clearTimeout(t); clearTimeout(f); };
  }, []);
  const leaving = useRef(false);
  useEffect(() => {
    if (!minDone || !(ready || forced) || leaving.current) return;
    leaving.current = true;
    onLeave(); // los botones de acceso se preparan debajo: nunca se ve la app entre medias
    const a = anim(disc.current?.parentElement, [{ scale: 1, opacity: 1 }, { scale: 1.6, opacity: 0, filter: 'blur(6px)' }], { duration: 420, easing: 'ease-in', fill: 'forwards' });
    anim(root.current?.querySelector('.splash-word'), [{ opacity: 1 }, { opacity: 0, translate: '0 10px' }], { duration: 320, fill: 'forwards' });
    anim(root.current?.querySelector('.splash-bar'), [{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' });
    const fade = anim(root.current, [{ opacity: 1 }, { opacity: 0 }], { duration: 320, delay: 300, fill: 'forwards' });
    void a;
    if (fade) fade.finished.then(onGone, onGone);
    else onGone();
  }, [minDone, ready, forced, onLeave, onGone]);
  return (
    <div className="splash" ref={root}>
      <div className="splash-disc">
        <div className="spin" ref={disc}>
          <div className="g2"><BananoSvg size={150} /></div>
          <div className="g1"><BananoSvg size={150} /></div>
          <div><BananoSvg size={150} /></div>
        </div>
      </div>
      <div className="splash-word">
        sunsh<span className="idot">ı<SunLogo size={16} /></span>ne
      </div>
      <div className="splash-bar"><i /></div>
    </div>
  );
}

/* ---------- Botones de acceso ---------- */
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const DONDE = ['¿A dónde vamos?', '¿Por dónde empezamos?', '¿Qué toca hoy?', '¿Qué hacemos hoy?', '¿Qué abrimos?', '¿Qué tal va el día?'];

export function Hub({ onClose, first }: { onClose: (a?: Access) => void; first: boolean }) {
  const { state } = useStore();
  const me = state.currentUser;
  const cat = useMemo(() => accessCatalog(me), [me]);
  const [keys, setKeys] = useState(loadKeys);
  const [edit, setEdit] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const lp = useRef<{ t?: ReturnType<typeof setTimeout>; fired: boolean }>({ fired: false });
  const [hello] = useState(() => {
    const h = new Date().getHours();
    const s = pick(SALUDOS.filter((x) => !(x === 'buenos días' && h >= 14)));
    const a = pick(APODOS);
    return { s, a, head: s === 'qué pasó' ? `¿Qué pasó, ${a}?` : `${s[0].toUpperCase()}${s.slice(1)}, ${a}`, sub: pick(DONDE) };
  });
  const tiles = keys.map((k) => cat.find((c) => c.key === k)).filter(Boolean) as Access[];
  const rest = cat.filter((c) => !keys.includes(c.key));
  const date = new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });

  useEffect(() => {
    const r = root.current;
    if (!r) return;
    [...r.querySelectorAll('.hub-anim')].forEach((e, i) => anim(e, [{ opacity: 0, translate: '0 14px' }, { opacity: 1, translate: '0 0' }], { ...SOFT, delay: (first ? 420 : 0) + i * 50, fill: 'backwards' }));
    [...r.querySelectorAll('.hub-tile')].forEach((e, i) =>
      anim(e, [{ opacity: 0, translate: '0 26px', scale: 0.7 }, { opacity: 1, translate: '0 0', scale: 1 }], { ...POP, delay: (first ? 520 : 60) + i * 45, fill: 'backwards' }),
    );
  }, [first]);

  const save = (k: string[]) => {
    setKeys(k);
    localStorage.setItem(KEYS, JSON.stringify(k));
  };
  const flip = (mutate: () => void) => {
    const g = grid.current;
    const before = new Map([...(g?.children ?? [])].map((el) => [(el as HTMLElement).dataset.k, el.getBoundingClientRect()]));
    mutate();
    requestAnimationFrame(() => {
      [...(g?.children ?? [])].forEach((el) => {
        const b = before.get((el as HTMLElement).dataset.k);
        if (!b) return anim(el, [{ scale: 0.4, opacity: 0 }, { scale: 1, opacity: 1 }], POP);
        const n = el.getBoundingClientRect();
        if (b.left !== n.left || b.top !== n.top) anim(el, [{ translate: `${b.left - n.left}px ${b.top - n.top}px` }, { translate: '0 0' }], SOFT);
      });
    });
  };
  const leave = async (a?: Access) => {
    ui('enter');
    buzz(8);
    const r = root.current;
    if (a) anim(r?.querySelector(`[data-k="${a.key}"] .app-ic`), [{ scale: 1 }, { scale: 1.25 }], { duration: 260, easing: 'ease-out', fill: 'forwards' });
    const x = anim(r, [{ opacity: 1, scale: 1 }, { opacity: 0, scale: 1.06 }], { duration: 300, easing: 'ease-in', fill: 'forwards' });
    if (a) runAccess(a);
    await x?.finished.catch(() => {});
    onClose(a);
    window.dispatchEvent(new CustomEvent('sunshine:hello', { detail: { avoid: `${hello.s}|${hello.a}` } }));
  };
  const tap = (i: number) => {
    if (!edit) return void leave(tiles[i]);
    ui('tap');
    if (sel === null) return setSel(i);
    if (sel === i) return setSel(null);
    const k = [...keys];
    [k[sel], k[i]] = [k[i], k[sel]];
    flip(() => save(k));
    setSel(null);
    buzz(12);
  };
  const replace = (key: string) => {
    if (sel === null) return;
    const k = [...keys];
    k[sel] = key;
    flip(() => save(k));
    setSel(null);
    ui('pick');
  };

  // El brillo sigue al dedo: pasa de un botón a otro y, al soltar, entra en el que esté debajo
  const [hot, setHot] = useState<number | null>(null);
  const hotRef = useRef<number | null>(null);
  const tileAt = (x: number, y: number): number | null => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('.hub-tile');
    if (!el || !grid.current?.contains(el)) return null;
    return [...grid.current.children].indexOf(el);
  };
  const setHotI = (i: number | null) => {
    if (hotRef.current === i) return;
    hotRef.current = i;
    setHot(i);
    if (i !== null) { buzz(4); ui('tap'); }
    clearTimeout(lp.current.t);
    if (i !== null && !edit)
      lp.current.t = setTimeout(() => {
        lp.current.fired = true;
        hotRef.current = null;
        setHot(null);
        setEdit(true);
        buzz(25);
        ui('open');
      }, 560);
  };
  const pDown = (e: React.PointerEvent) => {
    lp.current.fired = false;
    (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
    setHotI(tileAt(e.clientX, e.clientY));
  };
  const pMove = (e: React.PointerEvent) => {
    if (hotRef.current === null && e.buttons === 0 && e.pointerType === 'mouse') return;
    if (e.pointerType !== 'mouse' || e.buttons) setHotI(tileAt(e.clientX, e.clientY));
  };
  const pUp = (e: React.PointerEvent) => {
    clearTimeout(lp.current.t);
    const i = tileAt(e.clientX, e.clientY);
    hotRef.current = null;
    setHot(null);
    if (lp.current.fired) return;
    if (i !== null) tap(i);
  };
  const pCancel = () => {
    clearTimeout(lp.current.t);
    hotRef.current = null;
    setHot(null);
  };

  return (
    <div className="hub" ref={root}>
      <div className="hub-top hub-anim">
        <Wordmark />
        {edit && <button className="hub-done" onClick={() => { setEdit(false); setSel(null); ui('close'); }}>Hecho</button>}
      </div>
      <p className="hub-k hub-anim">{date}</p>
      <h1 className="hub-h hub-anim">{hello.head}</h1>
      <p className="hub-s hub-anim">{hello.sub}</p>
      <div className={`hub-grid${edit ? ' wiggle' : ''}`} ref={grid} onPointerDown={pDown} onPointerMove={pMove} onPointerUp={pUp} onPointerCancel={pCancel} onPointerLeave={(e) => e.pointerType === 'mouse' && pCancel()}>
        {tiles.map((a, i) => (
          <button
            key={a.key}
            data-k={a.key}
            className={`hub-tile${sel === i ? ' sel' : ''}${hot === i ? ' hot' : ''}`}
            onContextMenu={(e) => e.preventDefault()}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), tap(i))}
          >
            <AppIcon a={a} />
            <b>{a.label}</b>
          </button>
        ))}
      </div>
      {edit ? (
        <div className="hub-edit hub-anim">
          <p>{sel === null ? 'Toca uno para moverlo o cambiarlo' : 'Toca otro para intercambiarlos, o elige cuál poner:'}</p>
          {sel !== null && (
            <div className="hub-rest">
              {rest.map((a) => (
                <button key={a.key} onClick={() => replace(a.key)}><AppIcon a={a} size={44} /><small>{a.label}</small></button>
              ))}
            </div>
          )}
          <button className="hub-reset" onClick={() => flip(() => { save(DEFAULT_KEYS); setSel(null); })}>Volver a los de siempre</button>
        </div>
      ) : (
        <p className="hub-hint hub-anim">Toca uno para entrar · Banano te espera dentro</p>
      )}
    </div>
  );
}

/* ---------- Menú con todo (avatar de arriba) ---------- */
export function AppMenu({ onClose }: { onClose: () => void }) {
  const { state, api, mode } = useStore();
  const cat = accessCatalog(state.currentUser);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ui('open');
    anim(root.current?.querySelector('.bscrim'), [{ opacity: 0 }, { opacity: 1 }], 220);
    anim(root.current?.querySelector('.am-sheet'), [{ translate: '0 40px', opacity: 0, scale: 0.96 }, { translate: '0 0', opacity: 1, scale: 1 }], POP);
    [...(root.current?.querySelectorAll('.am-item') ?? [])].forEach((e, i) => anim(e, [{ opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1 }], { ...POP, delay: 60 + i * 22, fill: 'backwards' }));
  }, []);
  const close = async () => {
    ui('close');
    anim(root.current?.querySelector('.am-sheet'), [{ opacity: 1 }, { opacity: 0, translate: '0 30px' }], { duration: 180, fill: 'forwards' });
    await anim(root.current?.querySelector('.bscrim'), [{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' })?.finished.catch(() => {});
    onClose();
  };
  return (
    <div className="am" ref={root}>
      <div className="bscrim" onClick={close} />
      <div className="am-sheet" role="dialog" aria-label="Todo Sunshine">
        <div className="am-h">
          <Wordmark />
          {mode === 'nube' ? (
            <span className={`avatar ${state.currentUser}`}>{state.currentUser === 'jenni' ? 'J' : 'S'}</span>
          ) : (
            <span style={{ display: 'flex', gap: 4 }}>
              {(['jenni', 'sergio'] as const).map((u) => (
                <button key={u} className={`avatar ${u}`} aria-pressed={state.currentUser === u} onClick={() => api.setUser(u)}>{u === 'jenni' ? 'J' : 'S'}</button>
              ))}
            </span>
          )}
        </div>
        <div className="am-grid">
          {cat.map((a) => (
            <button key={a.key} className="am-item" onClick={async () => { await close(); runAccess(a); }}>
              <AppIcon a={a} size={52} />
              <small>{a.label}</small>
            </button>
          ))}
        </div>
        <button className="am-hub" onClick={async () => { await close(); window.dispatchEvent(new Event('sunshine:hub')); }}>Ver los botones de acceso</button>
      </div>
    </div>
  );
}

/* ---------- Barra de cristal con rebote ---------- */
export function GlassNav({ route }: { route: Route }) {
  const { state } = useStore();
  const me = state.currentUser;
  const tabs: { r: Route; label: string; icon: LucideIcon; match: (r: Route) => boolean }[] = [
    { r: { name: 'inicio' }, label: 'Inicio', icon: House, match: (r) => r.name === 'inicio' },
    { r: { name: 'foco' }, label: 'Foco', icon: Headphones, match: (r) => r.name === 'foco' },
    { r: { name: 'planes' }, label: 'Plan', icon: LayoutTemplate, match: (r) => r.name === 'planes' || r.name === 'plan' },
    { r: { name: 'tareas', user: me }, label: 'Tareas', icon: ListChecks, match: (r) => r.name === 'tareas' && r.user === me },
  ];
  const idx = tabs.findIndex((t) => t.match(route));
  const nav = useRef<HTMLElement>(null);
  const ind = useRef<HTMLSpanElement>(null);
  const prev = useRef<number>(idx);
  const x = (i: number) => {
    const it = nav.current?.querySelectorAll<HTMLElement>('.gn-i')[i];
    return it ? it.offsetLeft - 7 : 0;
  };
  const place = () => {
    const el = ind.current;
    const it = nav.current?.querySelector<HTMLElement>('.gn-i');
    if (!el || !it) return;
    el.style.width = `${it.offsetWidth}px`;
    if (prev.current >= 0) el.style.translate = `${x(prev.current)}px 0`;
  };
  useLayoutEffect(() => {
    place();
    const ro = new ResizeObserver(place);
    if (nav.current) ro.observe(nav.current);
    return () => ro.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const el = ind.current;
    const i = prev.current;
    prev.current = idx;
    if (!el || i === idx) return;
    if (idx < 0) {
      anim(el, [{ opacity: 1, scale: 1 }, { opacity: 0, scale: 0.6 }], { duration: 200, fill: 'forwards' });
      return;
    }
    const ct = getComputedStyle(el).translate;
    const from = i < 0 ? `${x(idx)}px` : ct && ct !== 'none' ? ct.split(' ')[0] : `${x(i)}px`;
    el.getAnimations().forEach((a) => a.cancel());
    el.style.translate = `${x(idx)}px 0`;
    el.style.opacity = '1';
    if (i < 0) {
      anim(el, [{ opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1 }], POP);
    } else {
      anim(el, [{ translate: `${from} 0` }, { translate: `${x(idx)}px 0` }], BOUNCY);
      const d = Math.abs(idx - i);
      anim(el, [{ scale: '1 1' }, { scale: `${1 + 0.16 * d} ${1 - 0.06 * d}`, offset: 0.3 }, { scale: '1 1' }], { duration: 420, easing: 'ease-out' });
    }
    anim(nav.current?.querySelectorAll('.gn-i .ic')[idx], [{ scale: 0.6, rotate: `${idx > i ? 12 : -12}deg` }, { scale: 1, rotate: '0deg' }], POP);
  }, [idx]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <nav className="gnav" ref={nav} aria-label="Navegación">
      <span className="gn-ind" ref={ind} style={idx < 0 ? { opacity: 0 } : undefined} />
      {tabs.map((t, i) => {
        const Icon = t.icon;
        const on = i === idx;
        return (
          <a
            key={t.label}
            className={`gn-i${on ? ' on' : ''}`}
            href={href(t.r)}
            aria-current={on ? 'page' : undefined}
            onClick={(e) => {
              if (on) {
                e.preventDefault();
                window.scrollTo({ top: 0, behavior: 'smooth' });
                anim(e.currentTarget.querySelector('.ic'), [{ scale: 1 }, { scale: 0.8 }, { scale: 1 }], 260);
              }
              buzz(8);
              ui('tab');
            }}
          >
            <span className="ic">
              <Icon size={24} strokeWidth={on ? 2.3 : 1.8} fill={on && t.label !== 'Tareas' ? 'currentColor' : 'none'} fillOpacity={0.18} />
            </span>
            <small>{t.label}</small>
          </a>
        );
      })}
    </nav>
  );
}

/** Orden de las pestañas, para animar el cambio de página en la dirección correcta. */
export function tabIndex(r: Route, me: string): number {
  if (r.name === 'inicio') return 0;
  if (r.name === 'foco') return 1;
  if (r.name === 'planes' || r.name === 'plan' || r.name === 'caja') return 2;
  if (r.name === 'tareas' && r.user === me) return 3;
  return -1;
}
