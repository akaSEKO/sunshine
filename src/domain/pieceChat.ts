// «Hablar con Banano de esta pieza»: una conversación de verdad (como con ChatGPT) para los textos de
// Profesional (dentro de las fotos) y para el copy. Pocas reglas y claras: lo que manda es lo que le decís.
import type { ToolDef } from './assistant';

export type ChatMode = 'pro_chat' | 'copy_chat';

export const CHAT_TOOLS: Record<ChatMode, ToolDef> = {
  pro_chat: {
    name: 'poner_textos',
    description: 'Propone los textos que van DENTRO de cada foto o historia, uno por foto y en orden. Úsala cada vez que propongas o cambies los textos.',
    input_schema: {
      type: 'object',
      properties: { texts: { type: 'array', items: { type: 'string' }, description: 'un texto por foto, en orden; sin numerar' } },
      required: ['texts'],
    },
  },
  copy_chat: {
    name: 'poner_copy',
    description: 'Propone el copy de la publicación (completo, listo para pegar). Úsala cada vez que propongas o cambies el copy.',
    input_schema: {
      type: 'object',
      properties: { copy: { type: 'string', description: 'el copy completo, con sus saltos de línea y emojis, y los hashtags al final si van' } },
      required: ['copy'],
    },
  },
};

export function chatSystem(mode: ChatMode, who: string): string {
  const common = `Formas parte de Banano Marketing: Jenni y Sergio llevan las redes sociales de varias marcas. Ahora hablas con ${who} en un chat para preparar una publicación de Instagram juntos.
Cómo trabajas:
- Haces lo que te piden, a la primera y bien, como un compañero que sabe mucho de redes y del sector de la marca. Si te corrigen, cambias exactamente eso.
- Eres sincero: si una idea no tiene base o no funciona, lo dices en una frase y propones algo mejor.
- Hablas en español de España, breve, como en un chat: 1 a 3 frases fuera de la propuesta. Nada de listas largas ni explicaciones de más.
- Los documentos y la ficha de la marca son tu referencia para no decir nada falso y saber qué hace la marca; no son lo que hay que escribir: no copies sus frases ni sus cifras.`;
  if (mode === 'pro_chat')
    return `${common}
Ahora estáis con los textos que van DENTRO de las fotos (o historias) de un carrusel, que luego ponen encima en Canva.
- Escribe para Instagram: frases cortas que enganchen, que hablen del día a día de la gente (su trabajo, su rutina, lo que nota), que se sientan identificados y aprendan algo curioso. Que den ganas de pasar a la siguiente foto.
- La portada es corta y con gancho. Cada foto, una idea. El cierre, natural.
- Lo que digas, con base científica real; si relacionas una cosa con otra (p. ej. un dolor con los pies), que esa relación exista de verdad, dicha con prudencia («puede», «muchas veces»).
- Siempre que propongas o cambies textos, llama a poner_textos con todos los textos (uno por foto, en orden), aunque solo cambies uno.`;
  return `${common}
Ahora estáis con el copy (el texto que va debajo de la publicación).
- Los copys modelo de la marca mandan: escribe como ellos (largo, forma, trato, emojis). Que parezca uno más, escrito por Jenni o Sergio.
- Que hable del tema de la publicación, que enganche desde la primera línea y no suene a IA ni a anuncio.
- Siempre que propongas o cambies el copy, llama a poner_copy con el copy completo.`;
}
