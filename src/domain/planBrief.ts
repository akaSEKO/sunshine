// «Ficha para Claude»: todo lo que Sunshine sabe de una marca, en texto, para pegarlo en la conversación
// que prepara el prompt del plan (o el plan entero). Sin secretos: solo lo que vosotros habéis escrito o subido.
import type { AppState } from './types';
import { ideasForPlan } from './ideas';

const DAY = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const list = (xs?: string[]) => (xs?.length ? xs.join(' · ') : '');
const block = (title: string, body?: string | false) => (body && body.trim() ? `## ${title}\n${body.trim()}` : '');

export function planBrief(state: AppState, clientId: string, month: string): string {
  const c = state.clients.find((x) => x.id === clientId);
  if (!c) return '';
  const a = c.analysis;
  const perf = c.performance;
  const rules = state.rules.filter((r) => r.active && r.clientId === c.id);
  const prev = state.plans
    .filter((p) => p.clientId === c.id && p.month < month)
    .sort((x, y) => y.month.localeCompare(x.month))
    .slice(0, 3);
  const ideas = ideasForPlan(state, c.id, month);
  const parts = [
    `# FICHA DE SUNSHINE · ${c.name} (id: ${c.id}) · para el plan de ${month}`,
    block('Datos básicos', [
      c.kind && `Tipo de negocio: ${c.kind}`,
      c.identity && `Identidad: ${c.identity}`,
      c.colors && `Colores: ${c.colors}`,
      c.hours && `Horario: ${c.hours}`,
      c.closedDays?.length ? `Cierra: ${c.closedDays.map((d) => DAY[d]).join(', ')}` : '',
      c.services && `Servicios / carta: ${c.services}`,
      c.contact && `Contacto: ${c.contact}`,
      c.igUsername && `Instagram: @${c.igUsername.replace(/^@/, '')}`,
      c.instructions && `Instrucciones nuestras: ${c.instructions}`,
      c.notes && `Notas: ${c.notes}`,
    ].filter(Boolean).join('\n')),
    block('Pilares de contenido', (c.pillars ?? []).map((p) => `- ${p.name}${p.desc ? `: ${p.desc}` : ''}${p.perMonth ? ` (${p.perMonth}/mes)` : ''}`).join('\n')),
    block('Análisis de la marca (Banano)', a && [
      a.summary && `Resumen: ${a.summary}`,
      a.personality && `Personalidad: ${a.personality}`,
      a.audience && `Público: ${a.audience}`,
      a.voice && `Voz: ${a.voice}`,
      a.words?.length ? `Palabras suyas: ${list(a.words)}` : '',
      a.avoid?.length ? `Evitar: ${list(a.avoid)}` : '',
      a.facts?.length ? `Datos: ${list(a.facts)}` : '',
      a.seo?.length ? `SEO local (palabras clave): ${list(a.seo)}` : '',
      a.hashtags?.length ? `Hashtags SEO: ${a.hashtags.join(' ')}` : '',
      a.gaps && `Lo que le falta a su contenido: ${a.gaps}`,
    ].filter(Boolean).join('\n')),
    block('Qué funciona en sus redes (informes)', perf && [
      perf.summary && `Resumen${perf.period ? ` (${perf.period})` : ''}: ${perf.summary}`,
      perf.works?.length ? `Funciona: ${list(perf.works)}` : '',
      perf.avoid?.length ? `No funciona: ${list(perf.avoid)}` : '',
      perf.top?.length ? `Lo mejor: ${perf.top.map((t) => `${t.what} (${t.why})`).join(' · ')}` : '',
    ].filter(Boolean).join('\n')),
    block('Lo que sabemos de la marca', [...(c.knowledge ?? []), ...(c.autoKnowledge ?? []).map((k) => k.text)].slice(0, 40).map((k) => `- ${k}`).join('\n')),
    block('Ficha completa', c.brief?.slice(0, 12000)),
    block('Copys reales (tono, longitud y emojis)', (c.lastCopies ?? []).slice(0, 8).map((x) => `«${x.text.slice(0, 500)}»`).join('\n')),
    block('Hashtags y llamadas a la acción', [c.hashtags?.length ? `Hashtags: ${c.hashtags.join(' ')}` : '', c.ctas?.length ? `CTAs: ${c.ctas.join(' · ')}` : ''].filter(Boolean).join('\n')),
    block('Datos técnicos (Profesional)', c.pro?.on && c.pro.notes ? c.pro.notes.slice(0, 3000) : ''),
    block('Cómo publicamos ahora (reglas fijas)', rules.map((r) => `- ${r.title}: ${r.days.map((d) => DAY[d]).join(', ')}${r.time ? ` (${r.timeMode ?? 'a las'} ${r.time})` : ''}${r.note ? ` · ${r.note}` : ''}`).join('\n')),
    block('Planes anteriores (no repetir)', prev.map((p) => {
      const items = p.items.some((i) => i.concept) ? p.items : p.draft?.items ?? [];
      const packs = p.stories?.length ? p.stories : p.draft?.stories ?? [];
      return `${p.month}${p.label ? ` · ${p.label}` : ''}: ${items.map((i) => `${i.format}: ${i.concept}`).join(' · ')}${packs.length ? ` | Historias: ${packs.map((x) => x.concept).join(' · ')}` : ''}`;
    }).join('\n')),
    block('Caja de ideas guardadas para este mes (tienen prioridad)', ideas.map((i) => `- ${i.kind ?? 'idea'}: ${i.title || i.text}${i.desc ? ` — ${i.desc}` : ''}${i.ai?.summary ? ` — ${i.ai.summary}` : ''}`).join('\n')),
  ];
  return parts.filter(Boolean).join('\n\n');
}
