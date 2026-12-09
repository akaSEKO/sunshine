// Cumpleaños que Sunshine celebra (sorpresa al abrir la app ese día y aviso a las 9:00).
import type { UserId } from './types';

export interface Birthday {
  key: string;
  /** 'MM-DD' */
  md: string;
  name: string;
  /** Si es de uno de vosotros */
  who?: UserId;
  /** Texto del aviso (para quien no es del equipo) */
  text: string;
}

export const BIRTHDAYS: Birthday[] = [
  { key: 'alejandra', md: '04-29', name: 'Alejandra', text: 'Hoy cumpliría años Alejandra Pizarnik (Avellaneda, 29 de abril de 1936). Abre Sunshine: hay tarta 🕯️' },
  { key: 'jenni', md: '08-16', name: 'Jenni', who: 'jenni', text: '¡Hoy es el cumple de Jenni!' },
  { key: 'sergio', md: '10-26', name: 'Sergio', who: 'sergio', text: '¡Hoy es el cumple de Sergio!' },
];

export const birthdayOn = (date: string) => BIRTHDAYS.find((b) => b.md === date.slice(5));
