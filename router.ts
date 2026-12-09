import { useEffect, useState } from 'react';

// Rutas por hash simple (#inicio, #cliente-big…): funcionan igual en la PWA y en la vista previa.
export type Route =
  | { name: 'inicio' }
  | { name: 'journal' }
  | { name: 'foco' }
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
  | { name: 'plan'; id: string }
  | { name: 'creador'; id?: string; tool?: string }
  | { name: 'caja'; id?: string }
  | { name: 'ajustes' }
  | { name: 'tarea'; id: string };

export function parse(hash: string): Route {
  const h = hash.replace(/^#/, '');
  if (h === 'calendario') return { name: 'calendario' };
  if (h === 'journal') return { name: 'journal' };
  if (h === 'foco') return { name: 'foco' };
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
  if (h.startsWith('plan-')) return { name: 'plan', id: decodeURIComponent(h.slice(5)) };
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
      return `#plan-${encodeURIComponent(r.id)}`;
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

export function useRoute(): Route {
  const [r, setR] = useState(() => parse(location.hash));
  useEffect(() => {
    const on = () => {
      setR(parse(location.hash));
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return r;
}
