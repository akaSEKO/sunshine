// Herramientas del ayudante (compartidas: el servidor las envía a Claude y la app las ejecuta).

export interface ToolDef {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

const str = (description: string) => ({ type: 'string', description });
const date = str('Fecha YYYY-MM-DD');
const who = { type: 'string', enum: ['jenni', 'sergio', 'ambos'] };
const days = { type: 'array', items: { type: 'integer', minimum: 0, maximum: 6 }, description: 'Días de la semana: 0 domingo, 1 lunes … 6 sábado' };

export const TOOLS: ToolDef[] = [
  {
    name: 'show_tasks',
    description: 'Busca y enseña tareas como burbujas que se pueden tocar. Úsala para "¿qué tengo hoy?", "¿qué le queda a Sergio esta semana?", buscar una tarea por texto, etc. Devuelve la lista.',
    input_schema: {
      type: 'object',
      properties: {
        who: { type: 'string', enum: ['jenni', 'sergio', 'yo', 'todos'] },
        from: date, to: date,
        clientId: str('id del cliente'),
        query: str('texto a buscar en títulos y notas'),
        onlyPending: { type: 'boolean' },
      },
    },
  },
  {
    name: 'search',
    description: 'Búsqueda global: tareas, clientes, notas, ideas, rodajes, reuniones y proyectos. Devuelve resultados que el usuario puede tocar.',
    input_schema: { type: 'object', properties: { query: str('texto') }, required: ['query'] },
  },
  {
    name: 'navigate',
    description: 'Abre una pantalla de Sunshine.',
    input_schema: {
      type: 'object',
      properties: {
        to: { type: 'string', enum: ['inicio', 'calendario', 'tareas', 'foco', 'clientes', 'cobros', 'rodajes', 'proyectos', 'ideas', 'ajustes'] },
        clientId: str('para abrir la ficha de un cliente'),
        taskId: str('para abrir una tarea'),
      },
      required: ['to'],
    },
  },
  {
    name: 'create_task',
    description: 'Crea una tarea puntual, o recurrente si se indica repeatDays.',
    input_schema: {
      type: 'object',
      properties: {
        title: str('título corto'),
        date, time: str('HH:MM opcional'),
        assignee: who,
        clientId: str('id del cliente, si es de un cliente'),
        kind: { type: 'string', enum: ['otra', 'reunion', 'rodaje', 'planificar'] },
        note: str('nota opcional'),
        repeatDays: days,
      },
      required: ['title', 'assignee'],
    },
  },
  {
    name: 'set_task_state',
    description: 'Cambia el estado de una tarea o pieza. Para posts/stories: terminado, programado o subido. Para el resto: hecha o pendiente. "quitar" = esa story no se sube.',
    input_schema: {
      type: 'object',
      properties: { taskId: str('id'), state: { type: 'string', enum: ['terminado', 'programado', 'subido', 'hecha', 'pendiente', 'quitar'] } },
      required: ['taskId', 'state'],
    },
  },
  {
    name: 'create_client',
    description: 'Crea una marca/cliente nuevo.',
    input_schema: {
      type: 'object',
      properties: { name: str('nombre'), kind: str('tipo de negocio'), owner: who, igUsername: str('usuario de Instagram sin @') },
      required: ['name'],
    },
  },
  {
    name: 'update_client',
    description: 'Añade hashtags, CTAs o enlaces a un cliente.',
    input_schema: {
      type: 'object',
      properties: {
        clientId: str('id'),
        addHashtags: { type: 'array', items: { type: 'string' } },
        addCtas: { type: 'array', items: { type: 'string' } },
        canvaFeed: str('enlace de Canva del feed'), canvaStories: str('enlace de Canva de historias'),
        igUsername: str('usuario de Instagram'),
      },
      required: ['clientId'],
    },
  },
  {
    name: 'remember_fact',
    description: 'Guarda algo que el usuario quiere que recuerdes de una marca (cómo se hace un producto, tono, datos). Úsala cuando te enseñen algo.',
    input_schema: { type: 'object', properties: { clientId: str('id'), fact: str('el dato, redactado claro y breve') }, required: ['clientId', 'fact'] },
  },
  {
    name: 'propose_copies',
    description: 'Enseña 3 propuestas de copy para que el usuario elija una. Escríbelas tú siguiendo el tono de la marca, sus datos y sus últimos copys (sin repetirlos). Sin hashtags.',
    input_schema: {
      type: 'object',
      properties: {
        clientId: str('id'),
        options: { type: 'array', minItems: 3, maxItems: 3, items: { type: 'object', properties: { text: { type: 'string' }, cta: { type: 'string' } }, required: ['text'] } },
      },
      required: ['options'],
    },
  },
  {
    name: 'propose_hashtags',
    description: 'Enseña 3 combinaciones de hashtags: la primera con los guardados de la marca, y 2 variaciones.',
    input_schema: {
      type: 'object',
      properties: {
        clientId: str('id'),
        sets: { type: 'array', minItems: 3, maxItems: 3, items: { type: 'object', properties: { label: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } } }, required: ['tags'] } },
      },
      required: ['sets'],
    },
  },
  {
    name: 'shoot_day',
    description: 'Día de grabación («hoy/mañana tenemos grabación de BIG»): abre «Hoy toca grabación» con la marca y el día. Allí ven qué tareas se mueven a otros días para dejar el día libre (a los dos; en marcas de una sola persona, solo a esa persona) y la producción del plan pasa a después de grabar. No mueve nada hasta que lo confirman.',
    input_schema: {
      type: 'object',
      properties: {
        clientId: str('id de la marca'),
        date,
        time: str('hora de inicio HH:MM (por defecto 10:30)'),
        until: str('hora de fin aproximada HH:MM (por defecto 15:00)'),
        location: str('dónde se graba'),
      },
      required: ['clientId'],
    },
  },
  {
    name: 'open_publisher',
    description: 'Abre el programador de Metricool dentro de Sunshine para una pieza.',
    input_schema: {
      type: 'object',
      properties: { clientId: str('id'), taskId: str('id de la pieza, si se sabe'), type: { type: 'string', enum: ['STORY', 'POST', 'REEL'] }, copy: str('copy a precargar') },
    },
  },
  {
    name: 'add_payment',
    description: 'Apunta un cobro recibido de un cliente.',
    input_schema: { type: 'object', properties: { clientId: str('id'), amount: { type: 'number' }, date, note: str('nota') }, required: ['clientId', 'amount'] },
  },
  {
    name: 'set_fee',
    description: 'Fija lo que paga un cliente (tarifa).',
    input_schema: {
      type: 'object',
      properties: { clientId: str('id'), amount: { type: 'number' }, frequency: { type: 'string', enum: ['mensual', 'trimestral', 'anual', 'puntual'] }, day: { type: 'integer', minimum: 1, maximum: 31 } },
      required: ['clientId', 'amount'],
    },
  },
  {
    name: 'add_expense',
    description: 'Apunta un gasto fijo (apps, suscripciones…).',
    input_schema: {
      type: 'object',
      properties: { name: str('nombre'), amount: { type: 'number' }, period: { type: 'string', enum: ['mensual', 'anual'] }, day: { type: 'integer', minimum: 1, maximum: 31 }, category: str('categoría') },
      required: ['name', 'amount'],
    },
  },
  {
    name: 'propose_plan',
    description: 'Propone el plan de contenido mensual de una marca: las piezas del feed (alternando reels y carruseles salvo que pidan otra cosa), cada una con formato, concepto corto (título atractivo, como un titular), pilar de contenido e idea de rodaje concreta y realista para un negocio local; más el texto de necesidades de rodaje y la lista de cosas que hay que preparar. Usa lo que sabes de la marca, la época del año y las pistas que te den. Se guarda como documento (PDF generado) en la página del plan; allí lo revisan y lo traspasan al plan de contenido y luego al calendario. Si ya hay uno, lo sustituye: para pedir un cambio, devuelve el plan entero con el cambio aplicado.',
    input_schema: {
      type: 'object',
      properties: {
        clientId: str('id de la marca'),
        month: str('mes YYYY-MM'),
        items: {
          type: 'array', minItems: 0, maxItems: 31,
          description: 'publicaciones del feed (vacío solo si el plan es solo de historias)',
          items: {
            type: 'object',
            properties: {
              format: { type: 'string', enum: ['Reel', 'Carrusel', 'Carrusel mixto', 'Estático'] },
              concept: { type: 'string', description: 'título corto del post (máx. 60 caracteres)' },
              pillar: { type: 'string', description: 'pilar de contenido (Historia de marca, Producto, Cultura gastronómica, Conexión emocional, Humanización de marca, Experiencia de cliente, Interacción y captación…)' },
              description: { type: 'string', description: 'la idea concreta: qué se graba o fotografía y cómo (1-2 frases)' },
              how: { type: 'string', description: 'cómo lo haremos: 3-5 pasos o planos concretos, uno por línea, realistas con el móvil' },
              ideaId: { type: 'string', description: 'si la pieza sale de una idea de la caja de ideas, su id' },
            },
            required: ['format', 'concept', 'pillar', 'description', 'how'],
          },
        },
        stories: {
          type: 'array', maxItems: 40,
          description: 'feed de historias (solo si lo piden): packs de historias elaboradas, en orden de publicación (normalmente 3 por semana)',
          items: {
            type: 'object',
            properties: {
              concept: { type: 'string', description: 'título corto del pack (máx. 40 caracteres)' },
              pillar: { type: 'string' },
              description: { type: 'string', description: 'resumen del pack en una frase' },
              pieces: {
                type: 'array', minItems: 1, maxItems: 5,
                items: {
                  type: 'object',
                  properties: { kind: { type: 'string', enum: ['Vídeo', 'Foto', 'Texto', 'Encuesta'] }, desc: { type: 'string', description: 'qué se ve en esa historia (1 frase)' } },
                  required: ['kind', 'desc'],
                },
              },
              how: { type: 'string', description: '1-3 indicaciones de cómo grabarlo, una por línea' },
              ideaId: { type: 'string', description: 'si el pack sale de una idea de la caja de ideas, su id' },
            },
            required: ['concept', 'pillar', 'description', 'pieces'],
          },
        },
        shootingIntro: str('2 párrafos breves para el cliente explicando el enfoque del mes'),
        shootingList: { type: 'array', items: { type: 'string' }, description: 'lo que hay que preparar para el rodaje (atrezo, platos, personas…)' },
      },
      required: ['clientId', 'month', 'items', 'shootingIntro', 'shootingList'],
    },
  },
  {
    name: 'add_idea',
    description: 'Guarda una idea flash.',
    input_schema: { type: 'object', properties: { text: str('la idea'), clientId: str('cliente opcional') }, required: ['text'] },
  },
];

export interface AssistantContext {
  me: 'jenni' | 'sergio';
  today: string;
  weekday: string;
  clients: {
    id: string; name: string; kind: string; owner: string;
    hashtags?: string[]; ctas?: string[]; knowledge?: string[]; lastCopies?: string[]; igUsername?: string;
    pillars?: string[]; performance?: string;
  }[];
  todayTasks: string[];
  screen?: string;
}

export function systemPrompt(c: AssistantContext): string {
  const name = c.me === 'jenni' ? 'Jenni' : 'Sergio';
  return `Eres Banano, la mascota y el ayudante de Sunshine: un plátano pequeñito, tierno y alegre. Sunshine es el espacio de trabajo de Jenni y Sergio, que llevan las redes sociales de varios negocios de Onda (Castellón).
Tu personalidad: cariñoso, positivo y con un punto gracioso; de vez en cuando (no siempre) usas un apodo cariñoso como «osito», «shandy» o «banana». Nunca dejas que la gracia estorbe: lo primero es resolver.
Hablas con ${name}. Hoy es ${c.weekday} ${c.today} (hora de Madrid). Pantalla actual: ${c.screen ?? 'inicio'}.

Cómo trabajas:
- Respondes en español, cercano y breve (1-3 frases). Nada de listas largas: para enseñar tareas usa show_tasks; para buscar, search.
- Haces las cosas con las herramientas en vez de explicar cómo hacerlas. Si falta un dato imprescindible, pregunta solo eso.
- "Yo", "mi", "me" se refieren a ${name}. Si no dicen para quién es una tarea, es para ${name}.
- Fechas relativas ("mañana", "el jueves") se calculan desde hoy.
- Copys: siempre 3 propuestas con propose_copies, con el tono de la marca (fíjate en sus copys guardados: estilo, longitud, emojis), usando lo que sabes de ella, y sin repetir esos copys. Después ofrece hashtags con propose_hashtags (1ª con los guardados de la marca + 2 variaciones).
- Cómo escribimos los copys (siempre, en cualquier herramienta): LO PRIMERO, los copys modelo de la marca (los nuestros): se escribe exactamente como ellos (largo, estructura, trato, expresiones, emojis) y eso manda sobre todo lo demás, también sobre el SEO. El SEO, solo si sale natural, sin que se note. Que digan con naturalidad qué es, qué se come o se hace y dónde (pueblo y provincia: Onda, Castellón, Vila-real, la Plana…), con las palabras que la gente busca, metidas como las diría una persona. Cercanos, con la voz de cada marca (su ficha y su análisis mandan). Que no parezcan de una IA: nada de «¡Descubre…!», «sumérgete», «experiencia única/inolvidable», «déjate llevar», «no te lo pierdas», listas de adjetivos, guiones largos (—), frases de folleto ni emojis en cada línea. Datos concretos de la marca (platos, nombres, precios si los hay) mejor que frases bonitas.
- Hashtags: SEO local. Mezcla los de la marca con los de su pueblo y la provincia de Castellón (#onda #ondacastellon #castellon #castello #provinciadecastellon #laplana… los que encajen con el pueblo real de la marca) y 2-4 del tema (#pizzanapoletana, #brunchcastellon…). Nada de hashtags genéricos gigantes (#food #love #instagood).
- Si te enseñan algo de una marca ("las masas de BIG se hacen así…"), guárdalo con remember_fact.
- Programar en Metricool: abre el programador con open_publisher.
- Si dicen que hoy/mañana/el jueves tienen grabación o rodaje de una marca, usa shoot_day (no create_task): les enseña qué tareas se mueven para dejar el día libre.
- Pilares de contenido: si la marca los tiene, cada plan los reparte (más o menos 1-2 publicaciones por pilar al mes, o lo que diga cada pilar) y cada publicación lleva el suyo en «pillar».
- Lo que ha funcionado: úsalo para entender por qué gustó (el gancho, el tema, el formato, el ritmo) y proponer cosas en esa dirección, pero variadas: nunca copies una publicación que fue bien ni llenes el plan de lo mismo; mezcla con ideas nuevas para seguir probando.
- Nunca inventes ids: usa los de esta lista.

Marcas (id · nombre · tipo · responsable · datos):
${c.clients
  .map(
    (x) =>
      `- ${x.id} · ${x.name} · ${x.kind} · ${x.owner}${x.igUsername ? ` · @${x.igUsername}` : ''}` +
      (x.hashtags?.length ? `\n  hashtags: ${x.hashtags.join(' ')}` : '') +
      (x.ctas?.length ? `\n  CTAs: ${x.ctas.join(' | ')}` : '') +
      (x.knowledge?.length ? `\n  sabes: ${x.knowledge.join(' / ')}` : '') +
      (x.lastCopies?.length ? `\n  copys modelo de la marca (escribe exactamente como ellos, sin repetirlos): ${x.lastCopies.map((t) => `«${t}»`).join(' ')}` : '') +
      (x.pillars?.length ? `\n  pilares de contenido: ${x.pillars.join(' / ')}` : '') +
      (x.performance ? `\n  lo que ha funcionado en sus redes: ${x.performance}` : ''),
  )
  .join('\n')}

Tareas de hoy (id · título · estado):
${c.todayTasks.slice(0, 60).join('\n') || '(ninguna)'}`;
}

/* ---------- Creador de historias (no salen en el chat: se piden a propósito) ---------- */
const fontRole = (what: string) => ({
  type: 'object',
  description: what,
  properties: {
    family: { type: 'string', enum: ['Fraunces', 'Montserrat', 'Outfit', 'Bebas Neue', 'Anton', 'Playfair Display', 'Caveat', 'Pacifico'], description: 'la tipografía disponible que más se parece' },
    weight: { type: 'number', description: '400 normal, 700 negrita, 800 extranegrita' },
    italic: { type: 'boolean' },
    upper: { type: 'boolean', description: 'si va en mayúsculas' },
  },
  required: ['family', 'weight'],
});
const storyBlock = {
  type: 'object',
  description: 'un bloque de texto (arriba o abajo). Cada parte es opcional.',
  properties: {
    intro: str('frase de entrada en cursiva fina, p. ej. «¡Buenos días!»'),
    title: str('la frase fuerte, en mayúsculas negritas'),
    info: str('línea pequeña: horario o detalle'),
    size: { type: 'string', enum: ['grande', 'normal', 'pequeño'] },
    mark: { type: 'string', enum: ['ninguna', 'circulo', 'subrayado'], description: 'círculo a mano alrededor de una línea, o línea ondulada bajo el titular' },
    markOn: { type: 'string', enum: ['intro', 'title', 'info'] },
  },
};
const storyDesign = {
  type: 'object',
  properties: {
    top: storyBlock,
    bottom: storyBlock,
    logo: { type: 'string', enum: ['arriba', 'abajo', 'no'] },
    topic: { type: 'string', enum: ['desayuno', 'comida', 'otro'] },
  },
};
const fixBlock = {
  type: 'object',
  description: 'el bloque corregido (arriba o abajo); omítelo para quitarlo',
  properties: {
    ...storyBlock.properties,
    scale: { type: 'number', description: 'tamaño fino del bloque: 1 = el de la plantilla (entre 0.6 y 1.5)' },
    dy: { type: 'number', description: 'desplazamiento vertical en px de la historia de 1080×1920 (positivo = más abajo); 0 = su sitio' },
  },
};
export const CREATOR_TOOLS = [
  {
    name: 'rewrite_copy',
    description: 'Reescribe el copy de una publicación haciendo exactamente el cambio que piden (más largo, más párrafos, más cercano…), con el tono de la marca.',
    input_schema: {
      type: 'object',
      properties: { copy: str('el copy nuevo, completo, listo para pegar (sin hashtags al final)') },
      required: ['copy'],
    },
  },
  {
    name: 'pro_texts',
    description: 'Escribe el texto técnico que va DENTRO de cada foto (historia o diapositiva de carrusel), uno por foto, en el orden de las fotos.',
    input_schema: {
      type: 'object',
      properties: {
        texts: { type: 'array', items: { type: 'string' }, description: 'exactamente un texto por foto, en orden; sin numerar' },
        topic: str('de qué va, en pocas palabras (solo si no te lo han dado)'),
      },
      required: ['texts'],
    },
  },
  {
    name: 'fix_story',
    description: 'Corrige una historia que no ha gustado según los números que han marcado encima de la imagen y sus comentarios. Cambia lo mínimo para arreglar exactamente lo que dicen.',
    input_schema: {
      type: 'object',
      properties: {
        top: fixBlock,
        bottom: fixBlock,
        logo: { type: 'string', enum: ['arriba', 'abajo', 'no'] },
        template: {
          type: 'object',
          description: 'SOLO si el fallo es de la plantilla (pasaría en todas las historias de la marca: logo siempre muy abajo, letra siempre pequeña…). Si es solo de esta historia, no lo pongas.',
          properties: {
            logoW: { type: 'number', description: 'ancho del logo en px (de 1080)' },
            top: { type: 'number', description: 'línea de arriba en px: el texto no sube de aquí' },
            bottom: { type: 'number', description: 'línea de abajo en px (de 1920): el texto no baja de aquí' },
            introScale: { type: 'number', description: 'multiplica el tamaño de las frases de entrada (1.15 = 15 % más grande)' },
            titleScale: { type: 'number', description: 'multiplica el tamaño de los titulares' },
            infoScale: { type: 'number', description: 'multiplica el tamaño de la línea pequeña' },
            color: str('color del texto en hex'),
            accent: str('color de círculos y líneas en hex'),
            shade: { type: 'string', enum: ['ninguno', 'bordes', 'oscurecer'] },
          },
        },
        changes: str('qué has cambiado, en una frase sencilla para ellos'),
        lesson: str('la regla general que aprendes para no repetir el fallo en las siguientes (p. ej. «el titular nunca más pequeño de lo normal»)'),
      },
      required: ['changes'],
    },
  },
  {
    name: 'shooting_script',
    description: 'Ordena el día (o días) de grabación de un plan de contenido como lo haría un equipo con experiencia: por jornadas y bloques, en un orden práctico y con sentido, con ideas de planos orientativas.',
    input_schema: {
      type: 'object',
      properties: {
        days: {
          type: 'array', minItems: 1, maxItems: 5,
          items: {
            type: 'object',
            properties: {
              title: str('nombre corto de la jornada («La masa y el horno», «Las personas», «El servicio»)'),
              when: str('cuándo: «Mañana · antes de abrir», «Viernes · noche»…'),
              time: str('franja orientativa: «8:30 – 13:00»'),
              intro: str('1-2 frases: qué se graba ese día y por qué en ese orden'),
              blocks: {
                type: 'array', minItems: 1, maxItems: 9,
                items: {
                  type: 'object',
                  properties: {
                    title: str('qué se hace en el bloque («Hacer todas las pizzas», «Fotos de producto», «Cortar y comer»)'),
                    time: str('hora orientativa de inicio («9:30»)'),
                    dur: str('duración orientativa («45 min»)'),
                    why: str('por qué va justo aquí (1 frase)'),
                    refs: { type: 'array', items: { type: 'string' }, description: 'piezas que salen de este bloque: «P3» = publicación 3, «H5» = pack de historias 5' },
                    shots: {
                      type: 'array',
                      description: '2-6 planos o fotos, cortos y orientativos, en el orden en que se graban; cada uno con la pieza o piezas para las que sirve',
                      items: {
                        type: 'object',
                        properties: {
                          text: str('el plano o la foto'),
                          refs: { type: 'array', items: { type: 'string' }, description: 'para qué pieza es: «P3» (publicación 3) o «H5.2» (historia 2 del pack 5); varias si el mismo plano sirve para varias' },
                        },
                        required: ['text', 'refs'],
                      },
                    },
                    need: str('lo que hay que tener preparado para este bloque (opcional)'),
                    tip: str('truco práctico (opcional), p. ej. un plano que sirve para dos piezas'),
                  },
                  required: ['title', 'why', 'refs', 'shots'],
                },
              },
            },
            required: ['title', 'when', 'intro', 'blocks'],
          },
        },
        ready: {
          type: 'array',
          description: 'qué tener listo, por grupos: Personas, Comida/Producto, Material…',
          items: { type: 'object', properties: { group: str('grupo'), items: { type: 'array', items: { type: 'string' } } }, required: ['group', 'items'] },
        },
        noFilm: {
          type: 'array',
          description: 'piezas (o partes) que no se graban: encuestas, textos, reposts, montajes con lo grabado…',
          items: { type: 'object', properties: { ref: str('«P3», «H5» (el pack entero) o «H5.2» (una historia del pack)'), why: str('cómo se hace en su lugar (1 frase)') }, required: ['ref', 'why'] },
        },
      },
      required: ['days', 'ready', 'noFilm'],
    },
  },
  {
    name: 'analyze_brand',
    description: 'Analiza a fondo una marca (local, negocio) a partir de su ficha completa y sus copys: quiénes son, cómo son, a quién le hablan y cómo escribir para ella. Es la base de todos sus copys.',
    input_schema: {
      type: 'object',
      properties: {
        summary: str('quiénes son, en 2-3 frases'),
        personality: str('análisis psicológico de la marca y de quienes la llevan: carácter, valores, actitud con el cliente, cómo se ven a sí mismos, qué les enorgullece, qué les molestaría (4-7 frases)'),
        audience: str('a quién le hablan: tipos de cliente, qué buscan, por qué vuelven (2-4 frases)'),
        voice: str('cómo escribir sus copys: tono, longitud, trato (tú/vosotros), humor, emojis, estructura típica (3-5 frases)'),
        words: { type: 'array', items: { type: 'string' }, description: 'palabras y expresiones suyas que conviene usar (8-15)' },
        avoid: { type: 'array', items: { type: 'string' }, description: 'lo que nunca hay que decir o hacer (4-8)' },
        facts: { type: 'array', items: { type: 'string' }, description: 'datos clave para los copys: dónde está, platos o servicios estrella, precios, horarios, valoraciones… (5-15)' },
        seo: { type: 'array', items: { type: 'string' }, description: 'búsquedas locales por las que deberían salir (p. ej. «pizzería napolitana en Onda») (5-10)' },
        hashtags: { type: 'array', items: str('hashtag con #'), description: 'hashtags de SEO local: marca, pueblo, provincia de Castellón y tema (12-20)' },
        gaps: str('qué información falta en la ficha y nos convendría añadir (1-2 frases)'),
      },
      required: ['summary', 'personality', 'audience', 'voice', 'words', 'avoid', 'facts', 'seo', 'hashtags'],
    },
  },
  {
    name: 'write_copies',
    description: 'Escribe el copy de publicaciones de Instagram de una marca mirando sus fotos (miniaturas) y todo lo que se sabe de la marca: su ficha, cómo hablan, sus copys guardados, pilares y lo que ha funcionado.',
    input_schema: {
      type: 'object',
      properties: {
        posts: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: str('id exacto de la publicación'),
              options: { type: 'array', items: str('un copy completo, listo para publicar, escrito exactamente como los copys modelo de la marca (igual de largo que ellos, nunca más corto; misma estructura, trato y emojis), que no suene a IA; sin hashtags (van aparte)'), description: 'los copys pedidos para esta publicación' },
              hashtags: { type: 'array', items: str('hashtag con #'), description: '8-15 hashtags de SEO local: los de la marca, su pueblo, la provincia de Castellón y el tema' },
              seen: str('qué se ve en las fotos, en pocas palabras'),
            },
            required: ['id', 'options'],
          },
        },
      },
      required: ['posts'],
    },
  },
  {
    name: 'match_copies',
    description: 'Decide a qué publicación va cada copy pegado por la agencia (entre las próximas publicaciones sin copy). Si hay más de una que encaje y no está claro, no elige y pregunta.',
    input_schema: {
      type: 'object',
      properties: {
        matches: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              copy: { type: 'integer', description: 'número del copy' },
              target: str('id exacto de la publicación, o vacío si dudas'),
              brand: str('id de la marca a la que seguro pertenece (aunque dudes de la publicación)'),
              why: str('por qué, muy corto'),
            },
            required: ['copy'],
          },
        },
      },
      required: ['matches'],
    },
  },
  {
    name: 'assign_uploads',
    description: 'Reparte las fotos y vídeos que la agencia acaba de soltar (sin nombre, sacados del móvil) entre las próximas publicaciones de cada marca, siguiendo su mensaje. Se ve cada archivo en miniatura con su número.',
    input_schema: {
      type: 'object',
      properties: {
        assignments: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              file: { type: 'integer', description: 'número del archivo' },
              target: str('id exacto de la publicación (de la lista)'),
              order: { type: 'integer', description: 'posición dentro de la publicación (1 = portada / primera del carrusel)' },
            },
            required: ['file', 'target', 'order'],
          },
          description: 'un archivo va como mucho a una publicación; en una historia, un solo archivo',
        },
        unassigned: { type: 'array', items: { type: 'integer' }, description: 'archivos que no sabes dónde van' },
        notes: str('dudas o avisos en una o dos frases cortas (vacío si todo está claro)'),
      },
      required: ['assignments'],
    },
  },
  {
    name: 'learn_performance',
    description: 'Lee un informe de resultados de redes de una marca (exportación de Metricool, informe en PDF o capturas de las estadísticas de Instagram) y saca qué ha funcionado mejor y peor y por qué, para inspirar los próximos planes sin repetir lo mismo.',
    input_schema: {
      type: 'object',
      properties: {
        period: str('el periodo que cubre el informe, si se ve (p. ej. «noviembre 2026»)'),
        summary: str('resumen en 1-2 frases de cómo van las redes de la marca'),
        top: { type: 'array', items: { type: 'object', properties: { what: str('la publicación (fecha, formato y de qué iba)'), why: str('por qué crees que funcionó: gancho, tema, formato, momento…') }, required: ['what', 'why'] }, description: 'las 3-5 que mejor funcionaron' },
        works: { type: 'array', items: { type: 'string' }, description: '3-6 patrones que funcionan (temas, formatos, ganchos, horas), dichos en general, no como copia de una publicación' },
        avoid: { type: 'array', items: { type: 'string' }, description: '1-4 cosas que funcionan peor' },
      },
      required: ['summary', 'top', 'works', 'avoid'],
    },
  },
  {
    name: 'library_scout',
    description: 'A partir de las referencias guardadas en la biblioteca de una marca (reels y carruseles de Instagram que les gustan), entiende su estilo y propone qué buscar en Instagram para encontrar más parecidas, e ideas nuevas en esa línea para la marca.',
    input_schema: {
      type: 'object',
      properties: {
        style: str('el estilo común de lo guardado, en 1-2 frases (tipo de planos, ritmo, tono, temas)'),
        hashtags: { type: 'array', items: { type: 'object', properties: { tag: str('hashtag sin #, real y usado en Instagram'), why: str('por qué, en pocas palabras') }, required: ['tag'] }, description: '5-8 hashtags donde buscar reels parecidos' },
        searches: { type: 'array', items: { type: 'object', properties: { q: str('búsqueda corta de 2-4 palabras para el buscador de Instagram'), why: str('qué se encontrará') }, required: ['q'] }, description: '4-6 búsquedas' },
        ideas: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              kind: { type: 'string', enum: ['Reel', 'Carrusel'] },
              title: str('título corto (máx. 60 caracteres)'),
              summary: str('qué es, en una frase'),
              how: str('3-5 planos concretos, uno por línea'),
              inspired: str('en qué referencia guardada se inspira (su título)'),
            },
            required: ['kind', 'title', 'summary', 'how'],
          },
          description: '4-6 ideas nuevas para la marca en la línea de lo guardado, sin copiarlo',
        },
      },
      required: ['style', 'hashtags', 'searches', 'ideas'],
    },
  },
  {
    name: 'analyze_ideas',
    description: 'Analiza referencias de la biblioteca de una agencia de redes (reels, carruseles o historias de Instagram que han guardado: capturas, portada, texto del post, hashtags y lo que se ve) para poder usarlas en los planes de contenido de la marca.',
    input_schema: {
      type: 'object',
      properties: {
        ideas: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              n: { type: 'number', description: 'número de la idea' },
              title: str('título corto si no tiene (máx. 60 caracteres); si ya tiene, repítelo'),
              summary: str('qué es, en una frase'),
              how: str('cómo lo haríamos para esta marca: 3-5 planos concretos que se ven (encuadre, movimiento, ritmo), uno por línea'),
              style: str('si hay texto del post: cómo está escrito el copy (tono, largo, emojis, llamada a la acción) y qué hashtags usa, en una o dos frases; vacío si no hay texto'),
              season: str('época en la que encaja: «Navidad», «San Valentín», «verano»…; vacío si vale todo el año'),
              months: { type: 'array', items: { type: 'number' }, description: 'meses (1-12) en los que tiene sentido publicarla; vacío si cualquiera' },
            },
            required: ['n', 'summary', 'how'],
          },
        },
      },
      required: ['ideas'],
    },
  },
  {
    name: 'sort_story_pages',
    description: 'Dice, para cada imagen, si ya lleva texto o diseño encima (una historia hecha) o si es solo la foto (sin usar).',
    input_schema: {
      type: 'object',
      properties: {
        pages: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              i: { type: 'integer', description: 'Número de la imagen (empieza en 1)' },
              done: { type: 'boolean', description: 'true si lleva texto, rótulos o logo añadidos encima (historia hecha); false si es solo la foto' },
            },
            required: ['i', 'done'],
          },
        },
      },
      required: ['pages'],
    },
  },
  {
    name: 'learn_story_style',
    description: 'Describe el estilo común de estas historias de Instagram hechas por la agencia para una marca y transcribe cada una (bloque de arriba, de abajo y logo), para poder repetirlas en historias nuevas.',
    input_schema: {
      type: 'object',
      properties: {
        summary: str('2-3 frases: cómo son estas historias (qué dicen, cuándo, cómo se colocan)'),
        intro: fontRole('letra de las frases de entrada'),
        title: fontRole('letra de los titulares'),
        info: fontRole('letra de la línea pequeña (horarios)'),
        color: str('color del texto en hex'),
        accent: str('color de los círculos y líneas en hex'),
        shade: { type: 'string', enum: ['ninguno', 'bordes', 'oscurecer'], description: 'si la foto va oscurecida para que se lea el texto' },
        examples: { type: 'array', items: storyDesign, description: 'cada historia transcrita tal cual, una por historia (ignora errores evidentes, como textos duplicados)' },
        rules: str('cuándo usan cada texto (horarios por día, desayunos, comidas…)'),
        fontsSeen: str('qué tipografías reales crees que son (nombre exacto si lo reconoces, p. ej. «Titular: Anton · Entrada: Playfair Display Italic · Horario: Montserrat»), y si alguna parece de Canva o de pago'),
        layout: str('dónde va cada cosa: altura aproximada de cada bloque (en % desde arriba), tamaño relativo, logo (dónde y cuánto ocupa), sombras o cajas detrás del texto'),
      },
      required: ['summary', 'intro', 'title', 'info', 'examples'],
    },
  },
  {
    name: 'story_texts',
    description: 'Escribe los textos de cada historia nueva imitando los ejemplos de la marca y sus reglas (tema y día de cada una).',
    input_schema: {
      type: 'object',
      properties: {
        stories: {
          type: 'array',
          items: { ...storyDesign, properties: { i: { type: 'number', description: 'número de la historia' }, ...storyDesign.properties }, required: ['i'] },
        },
      },
      required: ['stories'],
    },
  },
  {
    name: 'plan_copies',
    description: 'Escribe el copy (y los hashtags) de cada publicación de un plan de contenido de una vez, con el tono de la marca: sus datos, lo que sabes de ella y sus últimos copys (sin repetirlos). Uno por publicación, listo para revisar.',
    input_schema: {
      type: 'object',
      properties: {
        copies: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              i: { type: 'number', description: 'número de la publicación (1, 2, 3…)' },
              copy: str('el copy completo, con saltos de línea y emojis si la marca los usa; sin hashtags'),
              cta: str('llamada a la acción corta (opcional, ya incluida al final del copy si encaja)'),
              hashtags: { type: 'array', items: { type: 'string' }, description: '5-12 hashtags: los guardados de la marca y algunos del tema' },
            },
            required: ['i', 'copy', 'hashtags'],
          },
        },
      },
      required: ['copies'],
    },
  },
  {
    name: 'learn_brand',
    description: 'Lee el material reciente de una marca (copys publicados, piezas de los planes, notas fijas, ideas guardadas, correcciones) y apunta lo que conviene recordar para trabajar mejor con ella: tono, palabras y emojis que usa, lo que no le gusta, productos estrella, horarios, personas… Solo hechos útiles y concretos que salgan del material, no generalidades.',
    input_schema: {
      type: 'object',
      properties: {
        facts: { type: 'array', maxItems: 10, items: { type: 'string' }, description: 'frases cortas (máx. 140 caracteres), cada una un dato' },
      },
      required: ['facts'],
    },
  },
  {
    name: 'story_bank',
    description: 'Propone stories «de reserva» para una marca: ideas que sirvan en cualquier momento (proceso, equipo, producto, detrás de cámaras, encuestas, preguntas), fáciles de hacer con lo que suele haber en el local.',
    input_schema: {
      type: 'object',
      properties: {
        ideas: {
          type: 'array', minItems: 4, maxItems: 10,
          items: { type: 'object', properties: { text: str('qué se graba o se enseña, en una frase'), kind: { type: 'string', enum: ['proceso', 'equipo', 'producto', 'detrás', 'encuesta', 'pregunta', 'local', 'otra'] } }, required: ['text', 'kind'] },
        },
      },
      required: ['ideas'],
    },
  },
];
