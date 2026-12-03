import type { ISODate } from './dates';

export type UserId = 'jenni' | 'sergio';
export type Assignee = UserId | 'ambos';

export type Swatch = 'mint' | 'pink' | 'butter' | 'lilac' | 'peach' | 'sky' | 'pistachio' | 'sand';

export type TaskKind = 'story' | 'post' | 'meta_ad' | 'rodaje' | 'reunion' | 'planificar' | 'proyecto' | 'otra';
export type TaskAction = 'crear' | 'subir' | 'revisar' | null;

/** Estado de preparación de una pieza (story o post) que se sube un día concreto. */
export type Prep = 'pendiente' | 'hecha' | 'programada';

/**
 * Estado de la tarea:
 * - pendiente
 * - hecha: completada (en "subir" = subida a mano)
 * - omitida: la ✕ de las stories ("hoy no se sube"); no cuenta como fallo
 */
export type TaskStatus = 'pendiente' | 'hecha' | 'omitida';

export interface Task {
  id: string;
  kind: TaskKind;
  action: TaskAction;
  title: string;
  clientId?: string;
  projectId?: string;
  shootId?: string;
  meetingId?: string;
  date: ISODate; // fecha original
  time?: string; // 'HH:MM'
  timeMode?: 'antes' | 'a las' | 'desde';
  assignee: Assignee;
  status: TaskStatus;
  priority?: boolean;
  note?: string;
  /** Solo en tareas "subir" de stories y posts */
  prep?: Prep;
  /** Tareas "crear" de un post: ids de las piezas (tareas subir) que prepara */
  items?: string[];
  /** Tareas "crear stories" por lotes: semana que cubre (las piezas se calculan) */
  scope?: { from: ISODate; to: ISODate };
  ruleId?: string;
  /** Editada a mano: la regla ya no la vuelve a tocar */
  modified?: boolean;
  /** Bloque de tiempo (p. ej. viernes Patri): no se arrastra si no se marca */
  block?: boolean;
  completedBy?: UserId;
  completedAt?: string;
}

export interface Client {
  id: string;
  name: string;
  kind: string; // "Pizzería", "Gastrobar"…
  swatch: Swatch;
  owner: Assignee; // responsable por defecto
  logo?: string; // data URL
  identity?: string;
  colors?: string;
  contact?: string;
  hours?: string;
  services?: string;
  instructions?: string;
  notes?: string;
  closedDays: number[];
  /** Día de producción preferido (0-6) para crear su contenido en semanas 1-2 */
  productionDay: number;
  archived?: boolean;
  createdAt: ISODate;
}

export type RuleType = 'story' | 'post' | 'meta_ads' | 'patri' | 'planificar' | 'custom';

export interface Rule {
  id: string;
  type: RuleType;
  clientId?: string;
  projectId?: string;
  title: string;
  days: number[]; // 0-6
  priorityDays?: number[];
  time?: string;
  timeMode?: 'antes' | 'a las' | 'desde';
  note?: string;
  assignee: Assignee;
  active: boolean;
  /** Solo reglas 'custom' (tareas recurrentes creadas a mano) */
  taskKind?: TaskKind;
}

export const POST_STATES = [
  'Idea',
  'Planificado',
  'Pendiente de grabación',
  'En producción',
  'En edición',
  'Pendiente de revisión',
  'Aprobado',
  'Programado',
  'Publicado',
] as const;
export type PostState = (typeof POST_STATES)[number];

export interface PostCard {
  id: string; // = id de la tarea "subir post"
  image?: string;
  title?: string;
  pillar?: string;
  goal?: string;
  format?: 'Reel' | 'Carrusel' | 'Estático' | '';
  idea?: string;
  script?: string;
  copy?: string;
  cta?: string;
  refs?: string;
  responsible?: Assignee;
  state: PostState;
  notes?: string;
}

export interface Attachment {
  id: string;
  name: string;
  kind: 'image' | 'pdf' | 'link' | 'file';
  url: string; // data URL o enlace
}

export interface FlashNote {
  id: string;
  text: string;
  createdAt: string;
  createdBy: UserId;
  clientId?: string;
  assignee?: Assignee;
  attachments: Attachment[];
  archived?: boolean;
  convertedTo?: 'tarea' | 'idea';
}

export interface ContentIdea {
  id: string;
  clientId: string;
  text: string;
  createdAt: string;
  usedIn?: string; // id de post
}

export interface CheckItem {
  id: string;
  text: string;
  done: boolean;
}

export interface Shoot {
  id: string;
  title: string;
  clientId?: string;
  date: ISODate;
  time?: string;
  location?: string;
  responsible: Assignee;
  goal?: string;
  contents?: string;
  scripts?: string;
  shots: CheckItem[];
  gear: CheckItem[];
  prep: CheckItem[];
  onSet: CheckItem[];
  refs?: string;
  notes?: string;
}

export interface Meeting {
  id: string;
  title: string;
  clientId?: string;
  date: ISODate;
  time?: string;
  place?: string;
  responsible: Assignee;
  notes?: string;
}

export interface Phase {
  id: string;
  name: string;
  done: boolean;
  due?: ISODate;
}

export interface Project {
  id: string;
  name: string;
  swatch: Swatch;
  description?: string;
  fridays: boolean; // reserva los viernes por la mañana
  endDate?: ISODate;
  phases: Phase[];
  ideas: string;
  refs: string;
  attachments: Attachment[];
}

/**
 * Nota de una tarea.
 * - temporal: mensaje en el hilo de esa tarea concreta ("Sergio, hazlo en rosa", un enlace de Pinterest…)
 * - permanente: etiqueta fija del hueco recurrente (misma regla y mismo día de la semana):
 *   aparece en todas las semanas, p. ej. el post de BIG de los lunes = "Plato de pasta".
 */
export interface Note {
  id: string;
  kind: 'temporal' | 'permanente';
  taskId?: string; // temporales
  slot?: string; // permanentes
  text: string;
  author: UserId;
  createdAt: string;
  updatedAt?: string;
  readBy: UserId[];
}

export interface Holiday {
  id: string;
  from: ISODate;
  to: ISODate;
  label: string;
}

export type ThemePref = 'system' | 'light' | 'dark';

export interface AppState {
  version: number;
  currentUser: UserId;
  theme: ThemePref;
  clients: Client[];
  rules: Rule[];
  tasks: Record<string, Task>;
  /** ids de tareas generadas que se eliminaron: la regla no las vuelve a crear */
  deleted: string[];
  posts: Record<string, PostCard>;
  ideas: ContentIdea[];
  flash: FlashNote[];
  shoots: Shoot[];
  meetings: Meeting[];
  projects: Project[];
  holidays: Holiday[];
  notes: Note[];
}
