// Textos de las notificaciones: poemas de los lunes (originales, escritos para Sunshine)
// y felicitaciones personalizadas.

export const POEMS: string[] = [
  'Abre la persiana, deja entrar el día,\nque la semana empieza con hoja en blanco\ny en cada idea que se nos ocurra\ncabe un poco de sol, aunque llueva al lado.',
  'Somos dos manos y una misma idea,\ncafé caliente, cámara y paleta;\nlo que hoy parece una montaña\nel viernes será solo una receta.',
  'No hay prisa que pueda con la calma\nde quien sabe a dónde quiere ir:\npaso a paso, story a story,\nla semana también sabe florecer.',
  'Que el lunes no pese, que sea ligero,\ncomo el primer trazo de un buen boceto;\nlo bonito no nace perfecto,\nnace de empezar con cariño y acierto.',
  'Hay luz en el plano y color en el post,\nhay risas en medio del calendario;\nlo que hacemos juntos se nota,\ncomo se nota el sol en un barrio.',
  'Una taza, una lista, un buen plan,\ny la mirada puesta en lo que importa;\nque cada tarea marcada hoy\nsea una flor más en la ruta corta.',
  'Si el mundo corre, nosotros creamos;\nsi el ruido grita, nosotros miramos;\nde lo pequeño sale lo grande\ncuando lo hacemos de la mano.',
  'Esta semana guarda sorpresas\nentre fotos, copys y alguna idea loca;\nque nos encuentre despiertos y alegres,\ncon ganas, café y la cámara a punto.',
  'Lo que sembramos el lunes temprano\ncrece en silencio durante la semana;\nun poquito hoy, otro poquito mañana,\ny el domingo todo es cosecha sana.',
  'Que no nos falte la chispa ni el mimo,\nni la paciencia de repetir un plano;\nel talento brilla más bonito\ncuando se cuida y se trabaja a mano.',
  'Respira hondo, mira el calendario:\nno es un muro, es un camino abierto;\ncada casilla es una pequeña fiesta\nque celebramos cuando está hecho.',
  'Hoy empieza otra historia por contar,\notra paleta, otro encuadre, otro guion;\nque nos sobre ilusión y nos falte prisa,\ny que todo salga con el corazón.',
  'Entre pizzas, cuscús y desayunos,\nentre reels, carruseles y alguna reunión,\nhay dos personas que hacen magia\ncon constancia, risa y dedicación.',
  'El sol no pregunta si hay ganas de salir,\nsimplemente sale y lo ilumina todo;\nhagamos igual esta semana:\nempezar, brillar y hacerlo a nuestro modo.',
  'Que cada idea encuentre su sitio,\nque cada post llegue a su hora,\nque cada story cuente algo bonito\ny que la semana nos sonría a toda hora.',
  'Despacito y con buena letra,\ncon la música puesta y el plan claro;\nlo que hoy cuesta un poquito\nmañana será lo más preciado.',
  'Nueva semana, mismas ganas,\nmismo equipo, mismo sol;\nque se note en cada pantalla\nque lo hacemos con amor.',
  'Las buenas ideas llegan caminando,\nno corriendo ni con miedo a fallar;\nabramos la puerta y dejemos\nque esta semana nos venga a buscar.',
  'Somos lunes de café y de risa,\nmartes de grabar y de editar,\njueves de cerrar lo pendiente\ny viernes de sueños por estrenar.',
  'Un poco de orden, un poco de arte,\nun poco de paciencia en cada plano;\nla semana es un lienzo enorme\ny tenemos los pinceles en la mano.',
];

export function poemOfWeek(weekIndex: number): string {
  return `${POEMS[((weekIndex % POEMS.length) + POEMS.length) % POEMS.length]}\n\n¡Vamos por la semana, mis Sunshines! ☀️`;
}

function pick<T>(list: T[], seed: number): T {
  return list[Math.abs(seed) % list.length];
}

export function dayDone(name: string, n: number, seed: number) {
  return pick(
    [
      { title: `¡Día completado, ${name}! ✨`, body: `${n} ${n === 1 ? 'tarea hecha' : 'tareas hechas'} y todo lo de hoy cubierto. A descansar con la conciencia tranquila.` },
      { title: `${name}, hoy lo has bordado 🌼`, body: `No queda nada pendiente de hoy. Lo que has hecho hoy se notará en el feed.` },
      { title: `Todo listo por hoy ☀️`, body: `${name}, ${n} de ${n}. Hoy el sol se pone con la lista vacía.` },
    ],
    seed,
  );
}

export function weekDone(stats: { pieces: number; jenni: number; sergio: number }, seed: number) {
  const who = stats.jenni || stats.sergio ? ` Jenni ha marcado ${stats.jenni} y Sergio ${stats.sergio}.` : '';
  return pick(
    [
      { title: '¡Semana completada, Sunshines! 🎉', body: `${stats.pieces} piezas listas y ni una tarea pendiente.${who} Equipazo.` },
      { title: 'Semana redonda ☀️', body: `Todo hecho, todo programado.${who} Que el finde sepa a premio.` },
      { title: 'Lo habéis vuelto a hacer 🌻', body: `${stats.pieces} stories y posts listos esta semana.${who} Orgullo de agencia.` },
    ],
    seed,
  );
}

export function monthDone(month: string, stats: { pieces: number; jenni: number; sergio: number }) {
  return {
    title: `¡${month} completado! 🏆`,
    body: `${stats.pieces} piezas listas en todo el mes. Jenni ${stats.jenni} tareas marcadas, Sergio ${stats.sergio}. Brindad por vosotros: lo merecéis.`,
  };
}
