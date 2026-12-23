import { useEffect, useState } from 'react';

// Rutas por hash simple (#inicio, #cliente-sultan…): funcionan igual en la PWA y en la vista previa.
export type Route =
  | { name: 'inicio' }
  | { name: 'foco' }
  | { name: 'metricool' }
  | { name: 'cobros' }
  | { name: 'calendario' }
  | { name: 'tareas'; user: 'jenni' | 'sergio' }
  | { name: 'clientes' }
  | { name: 'cliente'; id: string }
  | { name: 'rodajes' }
  | { name: 'proyectos' }
  | { name: 'ideas' }
  | { name: 'fotos' }
  | { name: 'planes' }
  | { name: 'plan'; id: string; tab?: string }
  | { name: 'creador'; id?: string; tool?: string }
  | { name: 'caja'; id?: string }
  | { name: 'ajustes' }
  | { name: 'tarea'; id: string };

export function parse(hash: string): Route {
  const h = hash.replace(/^#/, '');
  if (h === 'calendario') return { name: 'calendario' };
  if (h === 'foco') return { name: 'foco' };
  if (h === 'metricool') return { name: 'metricool' };
  if (h === 'cobros') return { name: 'cobros' };
  if (h === 'tareas-jenni') return { name: 'tareas', user: 'jenni' };
  if (h === 'tareas-sergio') return { name: 'tareas', user: 'sergio' };
  if (h === 'clientes') return { name: 'clientes' };
  if (h.startsWith('cliente-')) return { name: 'cliente', id: h.slice(8) };
  if (h === 'rodajes') return { name: 'rodajes' };
  if (h === 'proyectos') return { name: 'proyectos' };
  if (h === 'ideas') return { name: 'ideas' };
  if (h === 'fotos') return { name: 'fotos' };
  if (h === 'planes') return { name: 'planes' };
  if (h.startsWith('plan-')) {
    const [id, tab] = h.slice(5).split('/');
    return { name: 'plan', id: decodeURIComponent(id), tab: tab || undefined };
  }
  if (h === 'ajustes') return { name: 'ajustes' };
  if (h === 'caja' || h.startsWith('caja/')) return { name: 'caja', id: decodeURIComponent(h.slice(5)) || undefined };
  if (h === 'creador' || h.startsWith('creador/')) {
    const [, id, tool] = h.split('/').map((x) => decodeURIComponent(x));
    return { name: 'creador', id: id || undefined, tool: tool || undefined };
  }
  if (h.startsWith('tarea-')) {
    try {
      return { name: 'tarea', id: decodeURIComponent(h.slice(6)) };
    } catch {
      return { name: 'inicio' };
    }
  }
  return { name: 'inicio' };
}

export function href(r: Route): string {
  switch (r.name) {
    case 'tareas':
      return `#tareas-${r.user}`;
    case 'cliente':
      return `#cliente-${r.id}`;
    case 'plan':
      return `#plan-${encodeURIComponent(r.id)}${r.tab ? `/${r.tab}` : ''}`;
    case 'tarea':
      return `#tarea-${encodeURIComponent(r.id)}`;
    case 'caja':
      return `#caja${r.id ? `/${encodeURIComponent(r.id)}` : ''}`;
    case 'creador':
      return `#creador${r.id ? `/${encodeURIComponent(r.id)}` : ''}${r.tool ? `/${r.tool}` : ''}`;
    default:
      return `#${r.name}`;
  }
}

export function go(r: Route) {
  location.hash = href(r);
}

// Historial dentro de la app: la flecha de volver regresa a la página (y al punto) exacto de donde veníais.
const norm = (h: string) => (h.replace(/^#/, '') || 'inicio');
const stack: string[] = typeof location !== 'undefined' ? [norm(location.hash)] : [];
const scrolls = new Map<string, number>();
let replacing = false;
let wentBack = false;
if (typeof window !== 'undefined') {
  window.addEventListener('scroll', () => scrolls.set(stack[stack.length - 1], window.scrollY), { passive: true });
  window.addEventListener('hashchange', () => {
    const h = norm(location.hash);
    wentBack = false;
    if (replacing) {
      replacing = false;
      stack[stack.length - 1] = h;
    } else if (stack.length > 1 && stack[stack.length - 2] === h) {
      stack.pop();
      wentBack = true;
    } else if (stack[stack.length - 1] !== h) stack.push(h);
    if (stack.length > 60) stack.splice(0, stack.length - 60);
  });
}
/** Cambiar de pestaña dentro de una página sin llenar el historial. */
export function replaceRoute(r: Route) {
  replacing = true;
  location.replace(href(r));
}
/** Volver atrás dentro de la app; si se entró directamente, a `fallback`. */
export function goBack(fallback: Route) {
  if (stack.length > 1) history.back();
  else {
    replacing = true;
    location.replace(href(fallback));
  }
}
/** Al volver atrás, la página recupera su posición (también cuando carga a trozos). */
function restoreScroll() {
  const y = scrolls.get(stack[stack.length - 1]);
  if (!wentBack || !y) return false;
  for (const t of [0, 60, 180, 400, 800]) setTimeout(() => { if (Math.abs(window.scrollY - y) > 4) window.scrollTo({ top: y }); }, t);
  return true;
}

export function useRoute(): Route {
  const [r, setR] = useState(() => parse(location.hash));
  useEffect(() => {
    const on = () => {
      setR(parse(location.hash));
      if (!restoreScroll()) window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return r;
}
