// Enlaces a Metricool (modo manual, plan Starter): abre el planificador de la marca.
import type { Client } from '../domain/types';

export const METRICOOL_USER_ID = '3918481';

/** Marcas que ya existen en Metricool (blogId de cada una). */
export const METRICOOL_BLOGS: Record<string, string> = {
  big: '8648943',
  cantons: '8456358',
  equilibri: '8401128',
  sabor: '8456152',
};

export function plannerUrl(c?: Pick<Client, 'metricoolBlogId'>): string {
  const blog = c?.metricoolBlogId;
  return blog
    ? `https://app.metricool.com/planner/calendar?blogId=${encodeURIComponent(blog)}&userId=${METRICOOL_USER_ID}`
    : `https://app.metricool.com/planner/calendar?userId=${METRICOOL_USER_ID}`;
}

/** Rellena el blogId de las marcas conocidas si aún no lo tienen (idempotente). */
export function migrateClients(clients: Client[]): Client[] {
  let changed = false;
  const out = clients.map((c) => {
    if (c.metricoolBlogId || !METRICOOL_BLOGS[c.id]) return c;
    changed = true;
    return { ...c, metricoolBlogId: METRICOOL_BLOGS[c.id] };
  });
  return changed ? out : clients;
}
