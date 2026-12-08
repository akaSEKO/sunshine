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
  /** Plantillas para publicar */
  hashtags?: string[];
  ctas?: string[];
  /** Lo que el ayudante debe recordar de la marca (elaboraciones, tono, datos) */
  knowledge?: string[];
  canvaFeed?: string;
  canvaStories?: string;
  /** Conversación de ChatGPT donde se editan las fotos de esta marca */
  chatgptPhotoUrl?: string;
  /** Plantilla del plan de contenido */
  planColor?: string; // color principal (portada y lista)
  planPalette?: string[]; // colores de la cuadrícula del feed
  planLogo?: string; // ref de archivo
  planPhotos?: { parrilla?: string; rodaje1?: string; rodaje2?: string };
  metricoolBlogId?: string;
  igUsername?: string;
  /** Últimos copys publicados (para no repetirse) */
  lastCopies?: { at: string; text: string }[];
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
  /** Publicación (Metricool) */
  media?: string[];
  pubType?: 'POST' | 'REEL' | 'STORY';
  networks?: ('instagram' | 'tiktok')[];
  hashtagsText?: string;
  collaborators?: string;
  showReelOnFeed?: boolean;
  scheduledAt?: string; // 'YYYY-MM-DDTHH:MM'
  /** Si esta ficha la ha rellenado un plan de contenido: qué había antes y qué escribió el plan */
  fromPlan?: { planId: string; idx: number; prev: PlanFields; wrote: PlanFields; story?: boolean };
  metricool?: { at: string; by: UserId; ok: boolean; message?: string };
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

export interface PlanFields { title?: string; format?: PostCard['format']; pillar?: string; idea?: string }

export interface PlanItem {
  format: 'Reel' | 'Carrusel' | 'Carrusel mixto' | 'Estático';
  concept: string; // título corto
  pillar: string;
  description: string; // idea para el rodaje / la pieza
  /** Cómo lo haremos: pasos o planos, uno por línea (página propia en el PDF) */
  how?: string;
  color?: string;
  /** Post del calendario elegido a mano para esta pieza (id de la tarea «subir post») */
  slot?: string;
}

/** Una historia dentro de un pack */
export interface StoryPiece {
  kind: 'Vídeo' | 'Foto' | 'Texto' | 'Encuesta';
  desc: string;
}
/** Pack de historias (p. ej. el del lunes: 2 vídeos y una foto) */
export interface StoryPack {
  concept: string;
  pillar: string;
  description: string; // resumen para la lista
  pieces: StoryPiece[];
  how?: string;
  /** Día orientativo (p. ej. «Lun 4») */
  day?: string;
  color?: string;
  slot?: string;
}
export interface ContentPlan {
  id: string;
  clientId: string;
  month: string; // 'YYYY-MM'
  status: 'borrador' | 'aprobado';
  items: PlanItem[];
  hints?: string;
  /** Empezar a colocar las piezas desde esta fecha (por defecto, el inicio del periodo) */
  startFrom?: string;
  shootingIntro?: string;
  shootingList?: string[];
  /** Feed de historias (para marcas con historias elaboradas, p. ej. 3 packs a la semana) */
  stories?: StoryPack[];
  /** Documento (PDF) que genera Banano. Se revisa aparte y, cuando gusta, se traspasa al plan. */
  draft?: PlanDraft;
  /** Publicaciones que se piden a Banano */
  count?: number;
  /** Packs de historias que se piden a Banano (0 o sin poner: sin feed de historias) */
  storyCount?: number;
  createdAt: string;
  createdBy: UserId;
  approvedAt?: string;
}

export interface PlanDraft {
  items: PlanItem[];
  stories?: StoryPack[];
  shootingIntro: string;
  shootingList: string[];
  at: string;
  /** Cuándo se traspasó al plan de contenido (si se ha hecho) */
  transferredAt?: string;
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

// ---------- Journal personal (privado) ----------
export interface RoutineBlock {
  id: string;
  owner: UserId;
  kind: 'bloque';
  title: string;
  start?: string; // 'HH:MM'
  end?: string;
  days: number[];
  notify: boolean;
  before: number; // minutos de antelación
  color?: Swatch;
  order: number;
}
export interface JournalEntry {
  id: string; // `${owner}:diario:${date}`
  owner: UserId;
  kind: 'diario';
  date: ISODate;
  mood?: number; // 1-5
  answers: Record<string, string>;
  done?: string[]; // ids de bloques hechos ese día
}
export interface JournalSettings {
  id: string; // `${owner}:ajustes`
  owner: UserId;
  kind: 'ajustes';
  prompts: { id: string; label: string; on: boolean }[];
  moodOn: boolean;
}
export type PersonalDoc = RoutineBlock | JournalEntry | JournalSettings;

// ---------- Cobros y gastos ----------
export interface Fee {
  id: string;
  kind: 'tarifa';
  clientId: string;
  amount: number;
  frequency: 'mensual' | 'trimestral' | 'anual' | 'puntual';
  day: number; // día del mes en que suele pagar
  startMonth?: number; // 1-12, para trimestral y anual
  active: boolean;
  notes?: string;
}
export interface Payment {
  id: string;
  kind: 'pago';
  clientId: string;
  date: ISODate;
  amount: number;
  note?: string;
}
export interface Expense {
  id: string;
  kind: 'gasto';
  name: string;
  amount: number;
  period: 'mensual' | 'anual';
  day?: number;
  startMonth?: number; // para los anuales: mes en que se renueva
  category?: string;
  active: boolean;
  note?: string;
}
export type FinanceDoc = Fee | Payment | Expense;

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
  personal: PersonalDoc[];
  finance: FinanceDoc[];
  plans: ContentPlan[];
}
