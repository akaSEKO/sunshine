import { useEffect, useState } from 'react';
import {
  BookHeart, CalendarDays, Clapperboard, Euro, FolderKanban, Headphones, Home as HomeIcon, LayoutGrid, ListChecks, Menu, Settings as SettingsIcon, Users, Zap,
} from 'lucide-react';
import { useStore } from './store/store';
import { href, useRoute, type Route } from './router';
import { Modal, SunMark, ToastHost } from './components/ui';
import { TaskSheetHost } from './components/TaskSheet';
import { FlashSheet } from './components/Flash';
import Home from './pages/Home';
import Calendar from './pages/Calendar';
import Tasks from './pages/Tasks';
import Clients from './pages/Clients';
import ClientDetail from './pages/ClientDetail';
import Shoots from './pages/Shoots';
import Projects from './pages/Projects';
import Flash from './pages/Flash';
import Settings from './pages/Settings';
import Login from './pages/Login';
import Journal from './pages/Journal';
import Focus from './pages/Focus';
import Finance from './pages/Finance';
import { Assistant } from './components/Assistant';
import { PublisherHost } from './components/Publisher';
import { forUser, isDone, isPiece, overdue, pieceState } from './domain/selectors';
import { openTask } from './components/tasks';
import { setBadge } from './lib/push';

const NAV: { r: Route; label: string; icon: typeof HomeIcon }[] = [
  { r: { name: 'inicio' }, label: 'Inicio', icon: HomeIcon },
  { r: { name: 'journal' }, label: 'Journal', icon: BookHeart },
  { r: { name: 'calendario' }, label: 'Calendario', icon: CalendarDays },
  { r: { name: 'tareas', user: 'jenni' }, label: 'Tareas de Jenni', icon: ListChecks },
  { r: { name: 'tareas', user: 'sergio' }, label: 'Tareas de Sergio', icon: ListChecks },
  { r: { name: 'foco' }, label: 'Modo foco', icon: Headphones },
  { r: { name: 'clientes' }, label: 'Clientes', icon: Users },
  { r: { name: 'rodajes' }, label: 'Rodajes y reuniones', icon: Clapperboard },
  { r: { name: 'proyectos' }, label: 'Proyectos', icon: FolderKanban },
  { r: { name: 'cobros' }, label: 'Cobros y gastos', icon: Euro },
  { r: { name: 'ideas' }, label: 'Ideas Flash', icon: Zap },
  { r: { name: 'ajustes' }, label: 'Ajustes', icon: SettingsIcon },
];
const nav = (name: string, user?: string) => NAV.find((n) => n.r.name === name && (!user || (n.r as any).user === user))!;

function useTheme() {
  const { state } = useStore();
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = state.theme === 'dark' || (state.theme === 'system' && mq.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', dark ? '#111110' : '#f2f1ee'));
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [state.theme]);
}

function same(a: Route, b: Route) {
  return href(a) === href(b) || (a.name === 'cliente' && b.name === 'clientes');
}

export default function App() {
  const { state, api, today, mode, auth, sync } = useStore();
  const route = useRoute();
  const [flash, setFlash] = useState(false);
  const [more, setMore] = useState(false);
  useTheme();

  // Al tocar una notificación: #tarea-<id> abre esa tarea sobre el inicio
  useEffect(() => {
    if (route.name !== 'tarea' || !state.tasks[route.id]) return;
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

  const mineToday = (u: 'jenni' | 'sergio') =>
    Object.values(state.tasks).filter((t) => t.date === today && (t.assignee === u || t.assignee === 'ambos') && !isDone(state, t)).length;
  const lateCount = overdue(state, today).length;
  const inbox = state.flash.filter((f) => !f.archived && !f.clientId).length;

  const page = (() => {
    switch (route.name) {
      case 'calendario': return <Calendar />;
      case 'journal': return <Journal />;
      case 'foco': return <Focus />;
      case 'cobros': return <Finance />;
      case 'tareas': return <Tasks user={route.user} />;
      case 'clientes': return <Clients />;
      case 'cliente': return <ClientDetail id={route.id} />;
      case 'rodajes': return <Shoots />;
      case 'proyectos': return <Projects />;
      case 'ideas': return <Flash />;
      case 'ajustes': return <Settings />;
      default: return <Home />;
    }
  })();

  const count = (r: Route) =>
    r.name === 'tareas' ? mineToday(r.user) : r.name === 'ideas' ? inbox : r.name === 'inicio' ? lateCount : 0;

  const tabs: { r: Route; label: string; icon: typeof HomeIcon }[] = [
    nav('inicio'), nav('journal'), { ...nav('calendario'), label: 'Agenda' }, { r: { name: 'tareas', user: state.currentUser }, label: 'Tareas', icon: ListChecks },
    { ...nav('foco'), label: 'Foco' }, nav('clientes'),
  ];
  const moreActive = ['rodajes', 'proyectos', 'ideas', 'ajustes', 'cobros'].includes(route.name) || (route.name === 'tareas' && route.user !== state.currentUser);

  const SyncDot = () =>
    mode === 'nube' ? (
      <span className={`sync ${sync}`} title="Estado de la sincronización">
        <i />
        {sync === 'sincronizado' ? 'Al día' : sync === 'guardando' ? 'Guardando…' : sync === 'cargando' ? 'Cargando…' : sync === 'sin-conexion' ? 'Sin conexión' : 'Reintentando…'}
      </span>
    ) : null;

  const UserSwitch = () => mode === 'nube' ? (
    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
      <SyncDot />
      <a href="#ajustes" className={`avatar ${state.currentUser}`} title={state.currentUser === 'jenni' ? 'Jenni' : 'Sergio'} style={{ textDecoration: 'none' }}>
        {state.currentUser === 'jenni' ? 'J' : 'S'}
      </a>
    </div>
  ) : (
    <div style={{ display: 'flex', gap: 4 }} role="group" aria-label="Quién eres">
      {(['jenni', 'sergio'] as const).map((u) => (
        <button key={u} className={`avatar ${u}`} aria-pressed={state.currentUser === u} title={u === 'jenni' ? 'Jenni' : 'Sergio'} onClick={() => api.setUser(u)}>
          {u === 'jenni' ? 'J' : 'S'}
        </button>
      ))}
    </div>
  );

  if (mode === 'nube' && auth !== 'dentro')
    return (
      <>
        <Login />
        <ToastHost />
      </>
    );

  return (
    <div className={`app${route.name === 'foco' ? ' in-focus' : ''}`}>
      <aside className="side">
        <a className="brand" href="#inicio">
          <SunMark />
          <b>Sunshine</b>
        </a>
        {NAV.map((n) => {
          const Icon = n.icon;
          const c = count(n.r);
          return (
            <a key={href(n.r)} className="nav-a" href={href(n.r)} aria-current={same(route, n.r) ? 'page' : undefined}>
              <Icon />
              {n.label}
              {c > 0 && <span className="count">{c}</span>}
            </a>
          );
        })}
        <div className="spacer" />
        <div className="me" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
          <span className="muted" style={{ fontSize: 12.5, paddingLeft: 8 }}>{mode === 'nube' ? 'Sesión' : 'Usando como'}</span>
          <UserSwitch />
        </div>
      </aside>

      <header className="topbar">
        <a className="brand" href="#inicio">
          <SunMark />
          <b>Sunshine</b>
        </a>
        <UserSwitch />
      </header>

      <main className="main">{page}</main>

      <nav className="tabbar" aria-label="Navegación">
        {tabs.map((n) => {
          const Icon = n.icon;
          return (
            <a key={n.label} href={href(n.r)} aria-current={same(route, n.r) && !(n.label === 'Tareas' && moreActive) ? 'page' : undefined}>
              <Icon />
              {n.label}
            </a>
          );
        })}
        <button onClick={() => setMore(true)} aria-current={moreActive ? 'page' : undefined}>
          <Menu />
          Más
        </button>
      </nav>
      <Assistant onFlash={() => setFlash(true)} />

      {more && (
        <Modal title="Más" onClose={() => setMore(false)}>
          <div className="more-list">
            {[nav('tareas', state.currentUser === 'jenni' ? 'sergio' : 'jenni'), nav('rodajes'), nav('proyectos'), nav('cobros'), nav('ideas'), nav('ajustes')].map((n) => {
              const Icon = n.icon;
              const c = count(n.r);
              return (
                <a key={href(n.r)} className="nav-a" href={href(n.r)} onClick={() => setMore(false)}>
                  <Icon />
                  {n.label}
                  {c > 0 && <span className="count">{c}</span>}
                </a>
              );
            })}
            <a className="nav-a" href="#clientes" onClick={() => setMore(false)}>
              <LayoutGrid />
              Feeds de clientes
            </a>
          </div>
        </Modal>
      )}
      {flash && <FlashSheet onClose={() => setFlash(false)} />}
      <TaskSheetHost />
      <PublisherHost />
      <ToastHost />
    </div>
  );
}
