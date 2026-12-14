import { BirthdaySurprise } from './components/Birthday';
import { ShootDayHost, ShootListHost } from './components/ShootDay';
import { IdeaHost, InboxHost } from './components/Library';
import { autoLearn } from './lib/brandMemory';
import { autoStats } from './lib/realFeed';
import { WhatsNewHost } from './components/WhatsNew';
import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useStore } from './store/store';
import { go, useRoute, type Route } from './router';
import { CalendarCheck2, Camera, Plus } from 'lucide-react';
import { NewTaskSheet } from './components/TaskSheet';
import { openShootDay } from './components/ShootDay';
import { SKINS } from './domain/types';
import { ToastHost } from './components/ui';
import { TaskSheetHost } from './components/TaskSheet';
import { FlashSheet } from './components/Flash';
import Home from './pages/Home';
import Calendar from './pages/Calendar';
import Tasks from './pages/Tasks';
import Clients from './pages/Clients';
import ClientDetail from './pages/ClientDetail';
import Projects from './pages/Projects';
import Login from './pages/Login';
import { Assistant } from './components/Assistant';
import { ComposerHost } from './components/Composer';
import { UploaderHost } from './components/Uploader';
import { CopysHost } from './components/CopySheet';
import { RowMenuHost } from './components/RowMenu';
import { AppMenu, GlassNav, Hub, Splash, tabIndex, Wordmark } from './components/Shell';
import { forUser, isDone, isPiece, pieceState } from './domain/selectors';
import { openTask } from './components/tasks';
import { setBadge } from './lib/push';
import { anim, SOFT } from './lib/motion';
import { ui } from './lib/uisound';

// Pantallas pesadas: se cargan al abrirlas (la app arranca antes)
const Settings = lazy(() => import('./pages/Settings'));
const Focus = lazy(() => import('./pages/Focus'));
const MetricoolPage = lazy(() => import('./pages/Metricool'));
const Finance = lazy(() => import('./pages/Finance'));
const PhotoEdit = lazy(() => import('./pages/PhotoEdit'));
const Plans = lazy(() => import('./pages/Plans'));
const PlanEditor = lazy(() => import('./pages/Plans').then((m) => ({ default: m.PlanEditor })));
const Creator = lazy(() => import('./pages/Creator'));
const IdeaBox = lazy(() => import('./pages/IdeaBox'));

function useTheme(inFocus: boolean) {
  const { state } = useStore();
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const skin = SKINS.find((s) => s.id === state.theme);
      const dark = skin ? skin.base === 'dark' : state.theme === 'dark' || (state.theme === 'system' && mq.matches);
      const root = document.documentElement;
      root.dataset.theme = dark ? 'dark' : 'light';
      // Foco se queda como siempre (su fondo propio): el tema solo se aplica fuera de Foco
      if (skin && !inFocus) root.dataset.skin = skin.id;
      else delete root.dataset.skin;
      const color = skin && !inFocus ? skin.color : dark ? '#0f0f0f' : '#ffffff';
      document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', color));
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [state.theme, inFocus]);
}

const pageKey = (r: Route) => (r.name === 'tareas' ? `tareas-${r.user}` : r.name === 'cliente' || r.name === 'plan' ? `${r.name}-${r.id}` : r.name === 'creador' ? `creador-${r.id ?? ''}-${r.tool ?? ''}` : r.name);

export default function App() {
  const { state, today, mode, auth, sync, api, fromCache } = useStore();
  // Memoria de marca automática: un rato después de abrir, una vez al día
  const stateRef = useRef(state);
  stateRef.current = state;
  useEffect(() => {
    if (mode !== 'nube' || auth !== 'dentro') return;
    const t = setTimeout(() => void autoLearn(stateRef.current, today, api.updateClient).then(() => autoStats(stateRef.current, today, api.updateClient)), 45_000);
    return () => clearTimeout(t);
  }, [mode, auth, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const route = useRoute();
  const [flash, setFlash] = useState(false);
  const [menu, setMenu] = useState(false);
  const [newTask, setNewTask] = useState(false);
  // Arranque en frío: carga (siempre) → botones de acceso → app. Si se vuelve con la app abierta, sigue donde estaba.
  const [boot, setBoot] = useState<'splash' | 'hub' | 'app'>('splash');
  const [splashOn, setSplashOn] = useState(true);
  const [hubFirst, setHubFirst] = useState(true);
  const skipHub = useRef(route.name === 'tarea');
  useTheme(route.name === 'foco');

  // Al tocar una notificación: #tarea-<id> abre esa tarea sobre el inicio
  const openedFromLink = useRef<Route | null>(null);
  useEffect(() => {
    if (route.name !== 'tarea' || !state.tasks[route.id] || openedFromLink.current === route) return;
    openedFromLink.current = route; // solo una vez por enlace (si no, al guardar se volvía a abrir)
    openTask(route.id);
    history.replaceState(null, '', '#inicio');
  }, [route, state.tasks]);

  // Número en el icono de la app: lo que queda de hoy
  useEffect(() => {
    if (mode !== 'nube') return;
    const n = Object.values(state.tasks).filter(
      (t) => t.date === today && forUser(t, state.currentUser) && !t.block && (isPiece(t) ? ['sin-crear', 'sin-programar'].includes(pieceState(t)) : !isDone(state, t)),
    ).length;
    setBadge(n);
  }, [state, today, mode]);

  // Al iniciar sesión, también se entra por los botones de acceso
  const wasOut = useRef(false);
  useEffect(() => {
    if (auth === 'fuera' || auth === 'recuperar' || auth === 'sin-alta') wasOut.current = true;
    if (auth === 'dentro' && wasOut.current && boot === 'app') {
      wasOut.current = false;
      setBoot('hub');
    }
  }, [auth, boot]);

  // Tocar «sunshine» (o «Ver los botones de acceso») vuelve a los botones de acceso
  useEffect(() => {
    const show = () => {
      setHubFirst(false);
      setBoot('hub');
    };
    window.addEventListener('sunshine:hub', show);
    return () => window.removeEventListener('sunshine:hub', show);
  }, []);

  // Cambio de página con movimiento (en la dirección de la pestaña)
  const mainRef = useRef<HTMLElement>(null);
  const prevRoute = useRef(route);
  useLayoutEffect(() => {
    const a = prevRoute.current;
    prevRoute.current = route;
    if (pageKey(a) === pageKey(route)) return;
    const i = tabIndex(a, state.currentUser);
    const j = tabIndex(route, state.currentUser);
    const dx = i >= 0 && j >= 0 ? (j > i ? 44 : -44) : 0;
    window.scrollTo({ top: 0 });
    // El modo foco ocupa toda la pantalla: solo fundido (moverlo lo encogería dentro de la página un instante)
    if (a.name === 'foco' || route.name === 'foco') anim(mainRef.current, [{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
    else anim(mainRef.current, [{ opacity: 0, translate: `${dx}px ${dx ? 0 : 18}px` }, { opacity: 1, translate: '0 0' }], SOFT);
  }, [route, state.currentUser]);

  // Con copia guardada en el móvil se abre ya; la nube se pone al día detrás (mientras, solo lectura)
  const ready = mode !== 'nube' || (auth !== 'comprobando' && !(auth === 'dentro' && sync === 'cargando' && !fromCache));
  // Arranque completado: la red de seguridad de index.html ya no tiene que reparar nada la próxima vez
  useEffect(() => {
    if (ready) try { localStorage.setItem('sunshine.boot', 'ok'); } catch { /* nada */ }
  }, [ready]);
  const splashLeave = useCallback(() => {
    setBoot(skipHub.current || (mode === 'nube' && auth !== 'dentro') ? 'app' : 'hub');
  }, [mode, auth]);
  const splashGone = useCallback(() => setSplashOn(false), []);

  // Mientras están la carga, los botones de acceso o el menú, la página de debajo no se mueve
  const locked = splashOn || boot === 'hub' || menu;
  useEffect(() => {
    document.documentElement.classList.toggle('locked', locked);
  }, [locked]);

  const page = (() => {
    switch (route.name) {
      case 'calendario': return <Calendar />;
      case 'foco': return <Focus />;
      case 'metricool': return <MetricoolPage />;
      case 'cobros': return <Finance />;
      case 'tareas': return <Tasks user={route.user} />;
      case 'clientes': return <Clients />;
      case 'cliente': return <ClientDetail id={route.id} />;
      case 'rodajes': return <Calendar />;
      case 'proyectos': return <Projects />;
      case 'ideas': return <IdeaBox />;
      case 'fotos': return <PhotoEdit />;
      case 'planes': return <Plans />;
      case 'plan': return <PlanEditor id={route.id} tab={route.tab} />;
      case 'creador': return <Creator id={route.id} tool={route.tool} />;
      case 'caja': return <IdeaBox clientId={route.id} />;
      case 'ajustes': return <Settings />;
      default: return <Home />;
    }
  })();

  const SyncDot = () =>
    mode === 'nube' && sync !== 'sincronizado' ? (
      <span className={`sync ${sync}`} title="Estado de la sincronización">
        <i />
        {sync === 'guardando' ? 'Guardando…' : sync === 'cargando' ? 'Cargando…' : sync === 'sin-conexion' ? 'Sin conexión' : 'Reintentando…'}
      </span>
    ) : null;

  const splash = splashOn && <Splash ready={ready} onLeave={splashLeave} onGone={splashGone} />;

  if (mode === 'nube' && auth !== 'dentro')
    return (
      <>
        <Login />
        {splash}
        <ToastHost />
      </>
    );

  return (
    <div className={`app${route.name === 'foco' ? ' in-focus' : ''}`}>
      <header className="topbar">
        <button className="brand" onClick={() => { ui('tap'); window.dispatchEvent(new Event('sunshine:hub')); }} aria-label="Botones de acceso">
          <Wordmark />
        </button>
        <div className="tb-r">
          <SyncDot />
          <button className="tb-btn" onClick={() => { ui('tap'); setNewTask(true); }} aria-label="Nueva tarea" title="Nueva tarea"><Plus /></button>
          <button className="tb-btn" onClick={() => { ui('tap'); openShootDay({}); }} aria-label="Hoy toca grabación" title="Hoy toca grabación"><Camera /></button>
          <button className={`tb-mc${route.name === 'metricool' ? ' on' : ''}`} onClick={() => { ui('tap'); go({ name: 'metricool' }); }} aria-label="Ir a Metricool" title="Metricool">
            <CalendarCheck2 />
          </button>
          <button className={`avatar ${state.currentUser}`} onClick={() => setMenu(true)} aria-label="Menú: todas las secciones" title="Todas las secciones">
            {state.currentUser === 'jenni' ? 'J' : 'S'}
          </button>
        </div>
      </header>

      <main className="main" ref={mainRef}><Suspense fallback={<div className="page-loading" aria-label="Cargando" />}>{page}</Suspense></main>

      <GlassNav route={route} />
      <Assistant onFlash={() => setFlash(true)} />

      {menu && <AppMenu onClose={() => setMenu(false)} />}
      {newTask && <NewTaskSheet onClose={() => setNewTask(false)} />}
      {flash && <FlashSheet onClose={() => setFlash(false)} />}
      <TaskSheetHost />
      <ComposerHost />
      <UploaderHost />
      <CopysHost />
      <ShootDayHost />
      <ShootListHost />
      <BirthdaySurprise ready={boot === 'app' && !splashOn} />
      <IdeaHost />
      <InboxHost ready={!splashOn && boot === 'app'} />
      <WhatsNewHost ready={!splashOn && boot === 'app'} />
      <RowMenuHost />
      {boot === 'hub' && <Hub first={hubFirst} onClose={() => setBoot('app')} onAll={() => setMenu(true)} />}
      {splash}
      <ToastHost />
    </div>
  );
}
