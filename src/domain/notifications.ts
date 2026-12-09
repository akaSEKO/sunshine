// Tipos de notificación (compartidos entre la app y el servidor de avisos).

export type Category =
  | 'resumen' | 'recordatorios' | 'manana' | 'semanal' | 'notas' | 'asignaciones' | 'ideas'
  | 'companero' | 'felicitaciones' | 'poema' | 'vacaciones' | 'rodajes' | 'estados' | 'rutina' | 'cobros';

export const CATEGORIES: { id: Category; label: string; hint: string }[] = [
  { id: 'resumen', label: 'Resumen de la mañana', hint: 'A las 8:00: lo de hoy, lo atrasado y lo especial del día' },
  { id: 'recordatorios', label: 'Recordatorios con hora', hint: 'Stories con hora límite y, a las 21:00, stories sin ✓ ni ✕' },
  { id: 'manana', label: 'Lo de mañana', hint: 'A las 19:00, si algo de mañana no está programado' },
  { id: 'semanal', label: 'Pendientes de la semana', hint: 'Lunes: la semana · jueves 18:00: lo que falta' },
  { id: 'notas', label: 'Notas nuevas', hint: 'Al momento, cuando el otro escribe en una tarea' },
  { id: 'asignaciones', label: 'Tareas que te asignan', hint: 'Al momento' },
  { id: 'ideas', label: 'Ideas flash del compañero', hint: 'Al momento' },
  { id: 'companero', label: 'Tareas completadas por el compañero', hint: 'Agrupadas cada pocos minutos' },
  { id: 'estados', label: 'Piezas terminadas, programadas o subidas', hint: 'Al momento, cuando el otro cambia el estado de un post o una story' },
  { id: 'rutina', label: 'Mi rutina (Journal)', hint: 'Los bloques de tu rutina que tengan aviso' },
  { id: 'cobros', label: 'Cobros y renovaciones', hint: 'Cobros pendientes y gastos que se renuevan mañana (10:00)' },
  { id: 'felicitaciones', label: 'Felicitaciones', hint: 'Al completar el día, la semana y el mes' },
  { id: 'poema', label: 'Poema del día', hint: 'Todos los días a las 8:30 · Alejandra Pizarnik' },
  { id: 'vacaciones', label: 'Antes de vacaciones y festivos', hint: 'Los 3 días anteriores, a las 10:00' },
  { id: 'rodajes', label: 'Rodajes y reuniones', hint: '1 hora antes' },
];

export type Prefs = Partial<Record<Category, boolean>>;
