import type { LibraryPoem } from './poems';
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
  /** Movida por «Repartir lo que sobra»: el día que tenía antes (para poder deshacerlo desde cualquier dispositivo) */
  spread?: { from: ISODate; at: string; modified?: boolean };
  /** Bloque de tiempo (p. ej. viernes Patri): no se arrastra si no se marca */
  block?: boolean;
  completedBy?: UserId;
  completedAt?: string;
}

export interface StoryBankItem {
  id: string;
  text: string;
  kind?: string;
  /** Días en que se ha usado */
  used?: string[];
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
  /** Receta de edición: lo de siempre al editar esta marca */
  recipe?: { color?: string; fonts?: string; export?: string; music?: string; notes?: string };
  /** Plantilla del plan de contenido */
  planColor?: string; // color principal (portada y lista)
  planPalette?: string[]; // colores de la cuadrícula del feed
  planLogo?: string; // ref de archivo
  planPhotos?: { parrilla?: string; rodaje1?: string; rodaje2?: string };
  /** Creador de historias: ejemplos hechos por nosotros, el estilo aprendido y las frases */
  storyKit?: StoryKit;
  metricoolBlogId?: string;
  igUsername?: string;
  /** Últimos copys publicados (para no repetirse) */
  /** Copys de la marca. ref = vuestro (modelo, manda en el estilo); false = programado desde Sunshine */
  lastCopies?: { at: string; text: string; ref?: boolean }[];
  /** «Este no me gusta» de los copys de Banano: por qué (se tiene en cuenta en los siguientes) */
  copyFeedback?: { at: string; text: string; copy?: string }[];
  /** Lo que Banano ha aprendido solo de vuestro trabajo (copys, planes, notas…) */
  autoKnowledge?: { text: string; at: string }[];
  /** Cuándo aprendió por última vez (para no repetir) */
  learnedAt?: string;
  /** Pilares de contenido de la marca (de qué hablan sus publicaciones) */
  pillars?: { name: string; desc?: string; perMonth?: number }[];
  /** Lo que mejor (y peor) ha funcionado, leído de los informes que subís */
  /** Ficha completa de la marca (texto largo): Banano solo la lee cuando trabaja en esta marca */
  brief?: string;
  /** Análisis de Banano a partir de la ficha y los copys (base de todos los copys) */
  /** Profesional: pestaña de textos técnicos dentro de las fotos y base de documentos técnicos de la marca */
  pro?: ProBase;
  analysis?: { at: string; summary: string; personality: string; audience: string; voice: string; words: string[]; avoid: string[]; facts: string[]; seo: string[]; hashtags: string[]; gaps?: string };
  performance?: { at: string; source: string; period?: string; summary: string; works: string[]; avoid: string[]; top: { what: string; why: string }[] };
  /** Stories de reserva: ideas que sirven cualquier día */
  storyBank?: StoryBankItem[];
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
  /** «Lo cojo yo»: quién está haciendo esta pieza (caduca a las 12 h) */
  claim?: { by: UserId; at: string };
  /** Profesional: texto técnico para poner dentro de cada foto (en Canva) y cambio pedido */
  pro?: {
    texts?: string[];
    request?: { text: string; by: UserId; at: string };
    /** De qué va (lo detecta Sunshine del título o del plan; se puede cambiar) */
    topic?: string;
    format?: 'story' | 'carrusel';
    count?: number;
    /** Textos de antes del último cambio de Banano (para deshacer) */
    prev?: string[];
    by?: 'banano';
  };
  pubType?: 'POST' | 'REEL' | 'STORY';
  networks?: ('instagram' | 'tiktok' | 'facebook')[];
  /** Tipo en Instagram (incluye reel de prueba) y en Facebook */
  igType?: 'POST' | 'REEL' | 'STORY' | 'TRIAL';
  fbType?: 'POST' | 'REEL' | 'STORY';
  firstComment?: string;
  altText?: string[];
  /** Se guardan aquí; Metricool aún no los deja enviar desde fuera (se terminan allí) */
  location?: string;
  userTags?: string;
  /** Lleva canción: es un recordatorio (se programa con aviso para ponerla en Instagram) */
  music?: boolean;
  aiLabel?: boolean;
  paid?: boolean;
  /** false = la publica una persona con el aviso del móvil */
  autoPublish?: boolean;
  internalNote?: string;
  hashtagsText?: string;
  collaborators?: string;
  showReelOnFeed?: boolean;
  scheduledAt?: string; // 'YYYY-MM-DDTHH:MM'
  /** Si esta ficha la ha rellenado un plan de contenido: qué había antes y qué escribió el plan */
  fromPlan?: { planId: string; idx: number; prev: PlanFields; wrote: PlanFields; story?: boolean };
  metricool?: { at: string; by: UserId; ok: boolean; message?: string; id?: string; when?: string; /** Vídeos borrados de nuestro almacén después de publicarse */ cleaned?: number };
  /** Cambios hechos en Sunshine después de programarla (Metricool no se entera solo) */
  mcChanged?: { at: string; by: UserId; what: string[] };
  /** Copy escrito por Banano con «copys de todo el plan» (para saber que está sin revisar) */
  copyBy?: 'banano';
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
  /** Pasos que caben en la hoja de la publicación (el resto sigue en hojas de «cómo lo haremos»). Vacío = automático */
  howFirst?: number;
  /** Tamaño del texto de la hoja (1 = normal) */
  fs?: number;
  color?: string;
  /** Post del calendario elegido a mano para esta pieza (id de la tarea «subir post») */
  slot?: string;
  /** Idea de la caja de ideas de la que sale */
  ideaId?: string;
  /** Post del calendario al que quedó pegada al aprobar el plan (si se borra u omite, busca otro hueco) */
  anchor?: string;
  /** Enlace a un post de Instagram de referencia */
  refUrl?: string;
  /** Identificador fijo de la publicación (para que el guion la siga aunque se mueva o cambie) */
  key?: string;
  /** Foto propia para verla en el tablero del feed (p. ej. una ya hecha del mes anterior) */
  cover?: string;
  /** Cómo era antes de cada referencia puesta encima (al quitar una, vuelve la anterior) */
  refStack?: Pick<PlanItem, 'concept' | 'description' | 'how' | 'format' | 'ideaId' | 'refUrl'>[];
}

/** Una historia dentro de un pack */
export interface StoryPiece {
  /** Solo vídeo, foto (con o sin texto encima) o encuesta. Los antiguos «Texto» pasan a «Foto» al abrir la app. */
  kind: 'Vídeo' | 'Foto' | 'Encuesta';
  desc: string;
}
/** Pack de historias (p. ej. el del lunes: 2 vídeos y una foto) */
export interface StoryPack {
  concept: string;
  pillar: string;
  description: string; // resumen para la lista
  pieces: StoryPiece[];
  how?: string;
  howFirst?: number;
  fs?: number;
  /** Día orientativo (p. ej. «Lun 4») */
  day?: string;
  color?: string;
  slot?: string;
  ideaId?: string;
  anchor?: string;
}
/** Tipo de plan (etiqueta para nosotros y para el PDF) */
export type PlanLabel = 'Rodaje mensual' | 'Campaña' | 'Rodaje exprés';
/** Qué incluye el plan */
export type PlanKind = 'posts' | 'posts+historias' | 'historias' | 'ads';
/** Campaña de Meta Ads del plan (opcional; o el plan entero si es «Solo Meta Ads») */
export interface MetaAdsPlan {
  /** Anuncios (creatividades) que hay que preparar */
  count?: number;
  /** Presupuesto, tal cual lo decimos (p. ej. «150 € en total», «5 €/día») */
  budget?: string;
  from?: string;
  to?: string;
  objective?: string;
  audience?: string;
  /** Pieza que se promociona (texto o «P3») */
  promote?: string;
  /** Notas del cliente o para el cliente */
  notes?: string;
}
/** Base técnica de una marca (de momento se rellena; Banano la leerá más adelante) */
export interface ProBase {
  on?: boolean;
  docs?: { id: string; name: string; ref: string; at: string; size?: number; /** Letras que se han podido leer (0: escaneado, habrá que pasarlo a texto) */ chars?: number }[];
  /** Datos técnicos escritos a mano (sí se usan ya, solo para no equivocarse) */
  notes?: string;
}
export interface ContentPlan {
  id: string;
  clientId: string;
  month: string; // 'YYYY-MM'
  /** Nombre propio (p. ej. «Campaña Navidad»). Sin poner: «Plan de diciembre 2026». */
  name?: string;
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
  /** Packs de historias por semana (lo que se elige; storyCount es el total del mes) */
  storyPerWeek?: number;
  label?: PlanLabel;
  kind?: PlanKind;
  ads?: MetaAdsPlan;
  /** Retoques del documento hechos a mano: textos fijos (títulos, rótulos…) y color principal */
  look?: PlanLook;
  /** Guion del día de grabación (lo ordena Banano a partir del plan) */
  script?: ShootScript;
  /** Copias automáticas de las publicaciones antes de cambios grandes (para recuperarlas) */
  versions?: { at: string; by?: UserId; why: string; items: PlanItem[]; stories?: StoryPack[] }[];
  createdAt: string;
  createdBy: UserId;
  approvedAt?: string;
}

/** Pieza del plan a la que se refiere el guion: «P3» (publicación 3), «H5» (pack de historias 5) o «H5.2» (historia 2 del pack 5) */
export type PieceRef = string;
/** Un plano del guion y las piezas para las que sirve */
export interface ShootShot {
  text: string;
  refs?: PieceRef[];
  /** Ya grabado (lo ven los dos) */
  done?: { by: UserId; at: string };
  /** Plano que ha llegado solo al cambiar el plan (falta por grabar) */
  fresh?: boolean;
}
export interface ShootBlock {
  title: string;
  /** Hora orientativa («9:30», «Cierre») */
  time?: string;
  /** Duración orientativa («45 min») */
  dur?: string;
  /** Por qué va en este momento */
  why: string;
  refs: PieceRef[];
  /** Ideas de planos (cada una con su pieza) */
  shots: ShootShot[];
  /** Lo que hay que tener preparado para este bloque */
  need?: string;
  /** Truco (p. ej. un plano que sirve para dos piezas) */
  tip?: string;
}
export interface ShootDay {
  title: string;
  /** «Mañana · antes de abrir», «Viernes · noche»… */
  when: string;
  time?: string;
  intro: string;
  blocks: ShootBlock[];
}
export interface ShootScript {
  at: string;
  days: ShootDay[];
  ready: { group: string; items: string[] }[];
  noFilm: { ref: PieceRef; why: string }[];
  /** Huella del plan con el que se hizo (para avisar si el plan cambia) */
  sig?: string;
  /** Piezas que Banano se había dejado y que ha añadido Sunshine */
  added?: number;
  /** Textos de la portada cambiados a mano */
  texts?: Record<string, string>;
  /** Cuándo se retocó a mano por última vez */
  edited?: string;
  /** Orden de las secciones y las que se han quitado */
  layout?: { order?: string[]; hidden?: string[] };
  /** (Antiguo) planos ya grabados por posición; ahora va en cada plano */
  done?: Record<string, { by: UserId; at: string }>;
  /** Cómo estaba el plan la última vez que se sincronizó: publicaciones (por su clave), sus títulos y sus planos */
  keys?: string[];
  concepts?: Record<string, string>;
  lines?: Record<string, string[]>;
}

export interface PlanLook {
  /** Textos fijos cambiados (clave → texto; «{n}» es el número de piezas) */
  texts?: Record<string, string>;
  /** Color principal del documento (si no, el de la marca) */
  main?: string;
  /** Tamaño del título de la portada (por defecto 86) */
  coverSize?: number;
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

export type IdeaKind = 'Carrusel' | 'Reel' | 'Historia';
/** Lo que Banano ha sacado de una idea (para usarla en los planes) */
export interface IdeaAnalysis {
  /** Qué es, en una frase */
  summary: string;
  /** Cómo lo haríamos: pasos, uno por línea */
  how: string;
  /** Cómo está escrito el copy del post y qué hashtags usa */
  style?: string;
  /** Época en la que encaja («Navidad», «verano»…); vacío = todo el año */
  season?: string;
  /** Meses en los que tiene sentido (1-12); vacío = cualquiera */
  months?: number[];
  at: string;
}
/** Idea de la caja de ideas (una por marca): referencias, inspiración o algo que se nos ocurre */
export interface ContentIdea {
  id: string;
  clientId: string;
  /** Texto libre (ideas antiguas) o el título */
  text: string;
  createdAt: string;
  usedIn?: string; // id de post
  kind?: IdeaKind;
  title?: string;
  desc?: string;
  link?: string;
  /** Captura de pantalla (referencia de archivo) */
  shot?: string;
  /** Miniatura del enlace (TikTok / YouTube), guardada como archivo */
  thumb?: string;
  /** Título o texto que trae el enlace */
  linkTitle?: string;
  ai?: IdeaAnalysis;
  /** Plan de contenido en el que Banano la ha usado */
  usedInPlan?: string;
  createdBy?: UserId;
  /** Texto del post de Instagram (sin los hashtags) */
  caption?: string;
  hashtags?: string[];
  /** Más capturas (la primera va en «shot») */
  shots?: string[];
  /** Ha llegado con el atajo del iPhone y falta decir de qué marca y qué es */
  inbox?: boolean;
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
  /** Hora aproximada de fin («15:00») */
  until?: string;
  /** Plan de contenido que se graba */
  planId?: string;
  /** Al acabar: «¿qué se grabó?» ya contestado */
  status?: 'cerrada';
  /** Piezas del plan grabadas (P3, H2…) */
  filmed?: PieceRef[];
  /** Tareas que se movieron para liberar el día (para poder deshacerlo) */
  moved?: { id: string; from: ISODate; modified?: boolean }[];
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
 *   aparece en todas las semanas, p. ej. el post de una marca de los lunes = "Plato del día".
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

export type ThemePref = 'system' | 'light' | 'dark' | Skin;
/** Temas con estilo propio (tela bordada, poesía romántica…) */
export type Skin = 'cozy-cream' | 'cozy-brown' | 'poet-brown' | 'poet-blue' | 'siete-nodos';
export const SKINS: { id: Skin; name: string; base: 'light' | 'dark'; color: string; hint: string }[] = [
  { id: 'siete-nodos', name: 'Siete Nodos', base: 'light', color: '#1f3a78', hint: 'Mar pintado al óleo, luz dorada y la letra de Siete Nodos' },
  { id: 'cozy-cream', name: 'Cozy Cream Magic Halloween', base: 'light', color: '#efe5d2', hint: 'Tela crema bordada a punto de cruz' },
  { id: 'cozy-brown', name: 'Cozy Brown Magic Halloween', base: 'dark', color: '#3a2e26', hint: 'Pana marrón con bordados de otoño' },
  { id: 'poet-brown', name: "I'm a poet brown", base: 'light', color: '#e8dcc5', hint: 'Papel antiguo, terciopelo granate y sonetos' },
  { id: 'poet-blue', name: "I'm a poet blue", base: 'light', color: '#dfe5ea', hint: 'Collage azul de porcelana, nubes y cartas' },
];
export const isSkin = (t: string): t is Skin => SKINS.some((s) => s.id === t);

export interface AppState {
  version: number;
  /** Biblioteca: poemas leídos de vuestro PDF (Ajustes → Poesía) */
  library: LibraryPoem[];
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

/** Tipografía de un papel del texto (frase de entrada, titular, dato) */
export interface StoryFont {
  family: string;
  weight: number;
  italic?: boolean;
  upper?: boolean;
  /** Espaciado entre letras, en em */
  ls?: number;
  /** Archivo de la fuente subido por vosotros (fuentes que no están en Google Fonts) */
  src?: string;
}
export type StorySize = 'grande' | 'normal' | 'pequeño';
/** Plantilla de las historias simples de una marca */
export interface StoryTemplate {
  intro: StoryFont;
  title: StoryFont;
  info: StoryFont;
  color: string;
  accent: string;
  /** Tamaños en px (historia de 1080×1920): [entrada, titular, dato] */
  sizes: Record<StorySize, [number, number, number]>;
  /** Línea de arriba y de abajo: el texto nunca pasa de ahí (hueco del perfil y de la caja de respuesta) */
  top: number;
  bottom: number;
  /** Logo (media o ruta) y su ancho */
  logo?: string;
  logoW: number;
  shade: 'ninguno' | 'bordes' | 'oscurecer';
}
/** Un bloque de texto: frase de entrada, titular en mayúsculas y dato (horario…) */
export interface StoryBlock {
  intro?: string;
  title?: string;
  info?: string;
  size?: StorySize;
  mark?: 'ninguna' | 'circulo' | 'subrayado';
  markOn?: 'intro' | 'title' | 'info';
  /** Color del círculo o la línea (si no, el de la marca) */
  markColor?: string;
  /** Tamaño fino (1 = el de la plantilla) */
  scale?: number;
  /** Desplazamiento vertical en px de la historia (arrastrado en el editor); nunca pasa de las líneas */
  dy?: number;
}
/** Cómo es una historia: bloque arriba, bloque abajo y logo */
export interface StoryDesign {
  top?: StoryBlock;
  bottom?: StoryBlock;
  logo?: 'arriba' | 'abajo' | 'no';
  topic?: 'desayuno' | 'comida' | 'otro';
  /** Solo estos días de la semana (0 domingo … 6 sábado) */
  days?: number[];
}
export interface StoryKit {
  refs: string[]; // historias de ejemplo (imágenes)
  template?: StoryTemplate;
  /** Textos de nuestras historias (para imitarlos) */
  examples?: StoryDesign[];
  /** Cuándo va cada cosa, horarios, días… */
  rules?: string;
  summary?: string;
  learnedAt?: string;
  /** Diseño de Canva enlazado (de donde se cogen las fotos sin usar) y cuántas páginas tenía la última vez */
  canva?: { id: string; title?: string; pages?: number; at?: string };
  /** Huellas de las imágenes ya vistas (para no estudiar dos veces la misma) */
  seen?: string[];
  /** Ejemplos nuevos desde la última vez que Banano aprendió */
  fresh?: number;
  /** Lo que Banano cree que son las tipografías y la colocación (al aprender) */
  fontsSeen?: string;
  layout?: string;
  /** Lo que tiene que cambiar y lo que no, dicho por vosotros (Banano lo respeta siempre) */
  keep?: string;
  vary?: string;
  /** Correcciones de «esta no me gusta» ya aprendidas (para no repetir los fallos) */
  lessons?: string[];
}
