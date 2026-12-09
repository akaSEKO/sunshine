// Novedades: solo las actualizaciones que añaden cosas importantes (no los arreglos pequeños).
// Al publicar una nueva, se añade arriba del todo y Sunshine la enseña una vez al abrir la app.
// Si alguien no entró en varias actualizaciones, le salen todas juntas (de la más nueva a la más antigua).
export interface Release { v: string; date: string; title: string; items: { e: string; t: string; d: string }[] }

export const RELEASES: Release[] = [
  {
    v: '1.4',
    date: '2026-12-10',
    title: 'Subir publicaciones, nueva versión',
    items: [
      { e: '🗂️', t: 'Marcas en cuadrados', d: 'Soltad una foto encima de una marca y va a su siguiente publicación (★); entrad en la marca para ver sus publicaciones e historias como el feed.' },
      { e: '📝', t: 'Ficha de cada publicación', d: 'Facebook e Instagram, post, carrusel, reel o reel de prueba, orden de las fotos, copy, hashtags, primer comentario, colaboradores, día ★ y hora ★ elegibles y vista previa.' },
      { e: '✨', t: 'Banano escribe los copys mirando las fotos', d: 'Al repartir, cada publicación sale con su copy pensado para SEO local y con la voz de la marca. También 3 propuestas cuando queráis.' },
      { e: '📋', t: 'Pestaña «Copys»', d: 'Pegad varios copys de golpe y cada uno va a su publicación; si Banano duda, os pregunta para cuál.' },
      { e: '🎵', t: 'Canción sí o no', d: 'Lo que Instagram no deja programar (música en carruseles, ubicación…) se programa con aviso al móvil de Metricool, y así queda claro en cada publicación.' },
      { e: '🧠', t: 'Ficha completa y análisis de la marca', d: 'En Ajustes → Memoria de Banano: escribid todo lo de cada marca y Banano saca su personalidad, cómo hablarle, búsquedas locales y hashtags de Castellón.' },
      { e: '🛟', t: 'Sin sustos', d: 'No se duplica nada en Metricool, lo que dejáis a medias se guarda, las que fallan se reintentan y dos publicaciones de la misma marca no salen a la misma hora.' },
    ],
  },
  {
    v: '1.3',
    date: '2026-12-10',
    title: 'Metricool conectado y subir publicaciones',
    items: [
      { e: '🔌', t: 'Metricool conectado', d: 'En Ajustes → Conexiones, «Conectar Metricool» una vez (con vuestro plan de siempre). Desde entonces Sunshine programa directamente.' },
      { e: '📤', t: 'Subir publicaciones', d: 'Soltad todas las fotos y vídeos del móvil, decid qué va dónde (también con la voz) y Banano lo reparte. Las veis en miniatura, las arrastráis si algo está mal y se programan de golpe.' },
      { e: '⏰', t: 'La mejor hora', d: 'Los posts y reels se programan a la hora en que vuestra audiencia está más activa; las historias, a su hora de siempre.' },
      { e: '📊', t: 'Lo publicado en Instagram', d: 'El feed real de cada marca con alcance, me gusta y guardados (plegado bajo el tablero del plan y en el Feed de la marca). Cada lunes se actualiza y Banano aprende qué ha funcionado.' },
    ],
  },
  {
    v: '1.2',
    date: '2026-12-09',
    title: 'Pilares, resultados y modo rodaje',
    items: [
      { e: '🧱', t: 'Pilares de contenido', d: 'En Ajustes → Marcas, los pilares de cada marca (y cuántas al mes). Banano los reparte en cada plan.' },
      { e: '📈', t: 'Lo que ha funcionado', d: 'Subid el informe de Metricool o capturas de Instagram: Banano entiende por qué gustó y lo tiene en cuenta, sin repetir lo mismo.' },
      { e: '🔒', t: 'Modo rodaje en la pantalla de bloqueo', d: 'En el guion técnico: el plano que toca sale con el móvil bloqueado (y en el reloj); ⏭ lo tacha y pasa al siguiente.' },
      { e: '💾', t: 'Copia de seguridad cada lunes', d: 'Automática y privada; se descargan en Ajustes → Datos y copias.' },
      { e: '↩️', t: 'Referencias con «atrás»', d: 'Si ponéis una referencia encima de otra y la quitáis, vuelve la anterior; al quitar la última, vuelve la publicación de Banano (también en el guion).' },
    ],
  },
  {
    v: '1.1',
    date: '2026-12-09',
    title: 'Planes que se conectan solos',
    items: [
      { e: '📱', t: 'Plan como el feed de Instagram', d: 'Las publicaciones en cuadrados, en el orden en que se suben, con la foto de su referencia o una vuestra.' },
      { e: '🔗', t: 'Plan, PDF, guion y calendario unidos', d: 'Cambiad una publicación y todo se actualiza solo; los planos nuevos aparecen en el guion como «Nuevo».' },
      { e: '🎬', t: 'Guion técnico para tachar', d: 'Casillas que veis los dos, filtro de reels, doble clic para cambiar y pantalla completa.' },
      { e: '📚', t: 'Biblioteca de Instagram', d: 'Con el atajo «Enviar a Sunshine» los reels llegan con su texto y hashtags; Banano los analiza y busca parecidos.' },
      { e: '🎥', t: 'Hoy toca grabación', d: 'Elegís qué tareas se mueven, también las atrasadas.' },
      { e: '🧠', t: 'Memoria de marca automática', d: 'Cada semana Banano aprende de los planes, la biblioteca y lo que dice el cliente.' },
      { e: '🛟', t: 'Más seguro', d: 'Versiones anteriores del plan para recuperarlo y la app se pone al día sola cuando hay versión nueva.' },
    ],
  },
];
