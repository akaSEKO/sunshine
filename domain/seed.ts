import { migrateClients } from '../lib/metricool';
import type { AppState, Client, Project, Rule } from './types';
import { todayISO } from './dates';
import { migrateRules } from './engine';

// Solo información facilitada en el briefing y en vuestras respuestas. Nada inventado.

export const SEED_CLIENTS: Client[] = [
  {
    id: 'big',
    name: 'BIG',
    kind: 'Pizzería',
    swatch: 'peach',
    owner: 'ambos',
    closedDays: [],
    productionDay: 1,
    instructions:
      'Contenido: producto, llamadas a la acción, ambiente y experiencia gastronómica.\nDomingos y lunes: prioridad alta.',
    notes:
      'Domingos: captar clientes en un día habitualmente más flojo.\nLunes: oportunidad comercial, muchos restaurantes de Onda cierran.\nPróximo rebranding: la identidad visual se actualizará.',
    createdAt: '2026-12-01',
  },
  {
    id: 'cantons',
    name: '4 Cantons',
    kind: 'Gastrobar',
    swatch: 'mint',
    owner: 'ambos',
    closedDays: [1],
    productionDay: 2,
    contact: 'Plaza Font de Dins, Onda',
    hours: 'Cerrado los lunes',
    instructions: 'Historias diarias de martes a domingo, publicadas antes de las 11:00.',
    createdAt: '2026-12-01',
  },
  {
    id: 'sultan',
    name: 'Sultán',
    kind: 'Restaurante marroquí',
    swatch: 'butter',
    owner: 'ambos',
    closedDays: [],
    productionDay: 3,
    hours: 'Abierto todos los días',
    instructions:
      'Viernes: imprescindible publicar historias del cuscús tradicional marroquí.\nResto de la semana: se puede comunicar que preparan cuscús bajo petición anticipada.',
    createdAt: '2026-12-01',
  },
  {
    id: 'sabor',
    name: 'Sabor a Colombia',
    kind: 'Restaurante colombiano',
    swatch: 'pink',
    owner: 'ambos',
    closedDays: [],
    productionDay: 1,
    hours: 'Desayunos de 9:00 a 12:00 (sábados desde las 9:30)',
    instructions:
      'Historias de desayunos de lunes a sábado (domingos no).\nDe lunes a viernes se puede comunicar el menú semanal.\nContenido de comida todos los días, con recordatorio a las 11:00.',
    createdAt: '2026-12-01',
  },
  {
    id: 'equilibri',
    name: 'Equilibri',
    kind: 'Centro de bienestar integral',
    swatch: 'lilac',
    owner: 'ambos',
    closedDays: [],
    productionDay: 4,
    services: 'Fisioterapia, podología, entrenamiento, nutrición y rehabilitación',
    instructions:
      'Especial importancia de los servicios de rehabilitación y de los pacientes de seguros.\nMeta Ads: unos 3 anuncios estilo reel al mes; revisarlos y sustituir el que toque por uno igual con otra intro.',
    createdAt: '2026-12-01',
  },
  {
    id: 'yokai',
    name: 'Yokai',
    kind: 'Street food japonés',
    swatch: 'sky',
    owner: 'jenni',
    closedDays: [],
    productionDay: 3,
    instructions: 'Cliente gestionado exclusivamente por Jenni.\nLa cantidad de historias de cada día puede variar.',
    createdAt: '2026-12-01',
  },
];

const ALL = [0, 1, 2, 3, 4, 5, 6];

export const SEED_RULES: Rule[] = [
  // Stories (tarea "subir story"; se puede quitar con la ✕)
  { id: 'big-story', type: 'story', clientId: 'big', title: 'Story', days: ALL, priorityDays: [0, 1], assignee: 'ambos', active: true },
  { id: 'cantons-story', type: 'story', clientId: 'cantons', title: 'Story', days: [2, 3, 4, 5, 6, 0], time: '11:00', timeMode: 'antes', assignee: 'ambos', active: true },
  { id: 'sultan-story', type: 'story', clientId: 'sultan', title: 'Story', days: [0, 1, 2, 3, 4, 6], assignee: 'ambos', active: true },
  { id: 'sultan-cuscus', type: 'story', clientId: 'sultan', title: 'Story · cuscús tradicional marroquí', days: [5], priorityDays: [5], assignee: 'ambos', active: true },
  { id: 'sabor-desayuno', type: 'story', clientId: 'sabor', title: 'Story · desayunos', days: [1, 2, 3, 4, 5, 6], note: 'Desayunos de 9:00 a 12:00 (sábados desde las 9:30)', assignee: 'ambos', active: true },
  { id: 'sabor-comida', type: 'story', clientId: 'sabor', title: 'Story · contenido de comida', days: ALL, time: '11:00', timeMode: 'a las', assignee: 'ambos', active: true },
  { id: 'equilibri-story', type: 'story', clientId: 'equilibri', title: 'Story', days: [1, 3, 5, 0], assignee: 'ambos', active: true },
  { id: 'yokai-story', type: 'story', clientId: 'yokai', title: 'Story', days: [3, 5, 6], assignee: 'jenni', active: true },
  // Posts (días fijos de subida)
  { id: 'big-post', type: 'post', clientId: 'big', title: 'Post', days: [1, 3], assignee: 'ambos', active: true },
  { id: 'cantons-post', type: 'post', clientId: 'cantons', title: 'Post', days: [1, 4], assignee: 'ambos', active: true },
  { id: 'sabor-post', type: 'post', clientId: 'sabor', title: 'Post', days: [1, 3], assignee: 'ambos', active: true },
  { id: 'sultan-post', type: 'post', clientId: 'sultan', title: 'Post', days: [2, 5], assignee: 'ambos', active: true },
  { id: 'equilibri-post', type: 'post', clientId: 'equilibri', title: 'Post', days: [2, 4], assignee: 'ambos', active: true },
  { id: 'yokai-post', type: 'post', clientId: 'yokai', title: 'Post', days: [2, 5], assignee: 'jenni', active: true },
  // Meta Ads de Equilibri
  { id: 'equilibri-meta', type: 'meta_ads', clientId: 'equilibri', title: 'Meta Ads', days: [3], assignee: 'ambos', active: true, note: '3 anuncios estilo reel al mes · revisión semanal los miércoles' },
  // Agencia
  { id: 'planificar', type: 'planificar', title: 'Planificar contenido', days: [], assignee: 'ambos', active: true },
  { id: 'patri', type: 'patri', projectId: 'patri', title: 'Proyecto Patri', days: [5], time: '09:30', assignee: 'ambos', active: true },
];

export const SEED_PROJECTS: Project[] = [
  {
    id: 'patri',
    name: 'App de Patri',
    swatch: 'pistachio',
    description: 'Aplicación de yoga y meditación. Viernes por la mañana reservados para los dos.',
    fridays: true,
    phases: [],
    ideas: '',
    refs: '',
    attachments: [],
  },
];

export function seedState(): AppState {
  return {
    version: 1,
    currentUser: 'jenni',
    theme: 'system',
    clients: migrateClients(SEED_CLIENTS.map((c) => ({ ...c, createdAt: todayISO() }))).sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true })),
    rules: migrateRules([...SEED_RULES]),
    tasks: {},
    deleted: [],
    posts: {},
    ideas: [],
    flash: [],
    shoots: [],
    meetings: [],
    projects: SEED_PROJECTS,
    holidays: [{ id: 'navidad-2026', from: '2026-12-30', to: '2027-01-03', label: 'Vacaciones de Navidad' }],
    notes: [],
    personal: [],
    finance: [],
    plans: [],
    library: [],
  };
}
