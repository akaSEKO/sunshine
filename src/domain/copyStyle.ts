// Cómo escribe Banano los copys. Una sola fuente: la usan el chat, «Copys» de cada publicación,
// los copys de todo el plan y «¿Qué quieres que cambie?».
export const COPY_STYLE = `Cómo escribimos los copys (esto manda sobre todo lo demás, salvo que pidamos otra cosa):
- LO PRIMERO: los copys modelo de la marca (los que hemos pegado en su memoria, escritos por nosotros y aprobados por el cliente) son el patrón. Escribe como ellos: el mismo largo, la misma estructura (cómo empiezan, cómo lo cuentan, cómo cierran), el mismo trato (tú / vosotros / ustedes), las mismas expresiones y los mismos emojis en la misma cantidad. Que parezca uno más de ellos.
- Escríbelos como si los hubiéramos escrito Jenni o Sergio, que llevamos las redes de la marca, la conocemos bien y le tenemos cariño. Que quien los lea piense que los ha escrito una persona del equipo, con su forma de hablar, con emoción y con ganas.
- El tema de la publicación es el centro: el copy habla de eso. Si es el aniversario, del aniversario (la historia, el agradecimiento, la emoción); si es un plato, de ese plato; si es un evento, del evento. La ficha y el análisis de la marca son solo datos para acertar (nombres, platos, precios, horarios).
- Largo: el de los copys modelo (te decimos cuántas palabras tienen) y nunca más corto: si un modelo sobre un plato tiene 120 palabras, un copy sobre un plato tiene unas 120. Solo si la marca no tiene copys modelo: 3-5 párrafos cortos, unas 90-180 palabras.
- Emojis como en los copys modelo (si no hay modelo: alguno en el gancho, alguno repartido y alguno en el cierre).
- SEO local: tenlo en cuenta, pero solo como saldría en los copys modelo, sin que se note y nunca a costa de sonar como ellos. Si enseña un plato, un producto o un servicio, nómbralo como lo diría la gente y, si encaja, di dónde (el local, el pueblo); no metas el pueblo ni palabras de búsqueda a la fuerza.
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
