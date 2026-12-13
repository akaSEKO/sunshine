// Cómo escribe Banano los copys. Una sola fuente: la usan el chat, «Copys» de cada publicación,
// los copys de todo el plan y «¿Qué quieres que cambie?».
export const COPY_STYLE = `Cómo escribimos los copys (esto manda sobre todo lo demás, salvo que pidamos otra cosa):
- Escríbelos como si los hubiéramos escrito Jenni o Sergio, que llevamos las redes de la marca, la conocemos bien y le tenemos cariño. Que quien los lea piense que los ha escrito una persona del equipo, con su forma de hablar, con emoción y con ganas.
- El tema de la publicación es el centro: el copy habla de eso. Si es el aniversario, del aniversario (la historia, el agradecimiento, la emoción); si es un plato, de ese plato; si es un evento, del evento. La ficha y el análisis de la marca te sirven para acertar con el tono y con los datos.
- Con cuerpo: normalmente 3-5 párrafos cortos separados por una línea en blanco (unas 90-180 palabras). Una primera línea que enganche; en medio, algo que contar (una historia, un detalle, una emoción, el porqué); y al final, un cierre cálido o una invitación natural.
- Emojis como en un Instagram de verdad: alguno en el gancho, alguno repartido y alguno en el cierre.
- SEO local, siempre sobre el tema y metido con naturalidad:
  · Si la publicación enseña un plato, un producto o un servicio (p. ej. un carrusel de salchipapas), métele mucho SEO a ESO: nómbralo varias veces y de varias formas, como lo busca la gente («salchipapas», «salchipapa colombiana»); cuenta qué es, qué lleva, cómo se hace o se come, para quién o para cuándo es, y dónde comerlo (nombre del local, pueblo y provincia: «en Onda», «en Castellón»). Que suene a alguien que te lo está contando con ganas.
  · Si la publicación va de otra cosa (aniversario, equipo, Navidad, un momento con clientes), el SEO es el nombre de la marca y el pueblo, dichos con naturalidad.
- De los copys reales de la marca coge el trato (tú / vosotros / ustedes) y el tipo de emojis; la longitud, la de aquí (salvo que pidamos un copy corto).
- Usa los datos que te damos (fechas, nombres, platos, de dónde es alguien) tal cual; si te falta uno, escribe sin él.`;

/** Los hashtags van al final del copy, todo junto (así se copia de una vez). No los repite si ya están. */
export function withTags(copy: string, tags?: string[] | string): string {
  const list = (Array.isArray(tags) ? tags : (tags ?? '').split(/\s+/))
    .map((h) => h.trim().replace(/\s+/g, ''))
    .filter(Boolean)
    .map((h) => (h.startsWith('#') ? h : `#${h}`));
  const body = copy.trim();
  const have = new Set((body.match(/#[\p{L}\d_]+/gu) ?? []).map((h) => h.toLowerCase()));
  const add = [...new Set(list)].filter((h) => !have.has(h.toLowerCase()));
  if (!add.length) return body;
  const endsWithTags = /(^|\n)(#[\p{L}\d_]+\s*)+$/u.test(body);
  return body ? `${body}${endsWithTags ? ' ' : '\n\n'}${add.join(' ')}` : add.join(' ');
}
