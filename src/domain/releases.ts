// Novedades: solo las actualizaciones que añaden cosas importantes (no los arreglos pequeños).
// Al publicar una nueva, se añade arriba del todo y Sunshine la enseña una vez al abrir la app.
// Si alguien no entró en varias actualizaciones, le salen todas juntas (de la más nueva a la más antigua).
export interface Release { v: string; date: string; title: string; items: { e: string; t: string; d: string }[] }

export const RELEASES: Release[] = [
  {
    v: '1.25',
    date: '2026-12-14',
    title: 'Inicio nuevo, más limpio',
    items: [
      { e: '🏠', t: 'Todo en una lista', d: 'Inicio ahora es una sola lista con lo que toca hacer y lo que se sube, con pestañas Hoy · Mañana · Semana. Cada tarea lleva el día delante, la marca con su color, qué es (post, story, reel…) y una píldora con qué hay que hacer.' },
      { e: '⭕', t: 'Cómo vais hoy', d: 'Arriba, un círculo con lo hecho hoy. Si hay piezas hechas sin programar o stories sin marcar, sale un aviso pequeño en ámbar: tocadlo para verlas.' },
      { e: '⏩', t: 'Días de ventaja', d: 'Una tarjeta con los días de ventaja de cada marca y el botón «Adelantar», para los días que queráis ir por delante.' },
      { e: '➕', t: 'Botones siempre a mano', d: 'Arriba, junto a vuestra foto: Nueva tarea, Hoy toca grabación y Metricool, en cualquier página.' },
    ],
  },
  {
    v: '1.24',
    date: '2026-12-14',
    title: 'Textos que traen gente y tareas juntas',
    items: [
      { e: '🎯', t: 'Textos para que vengan', d: 'En «Copys y textos», Claude escribe los carruseles para que la gente venga a la marca, no consejos: portada con el título, en cada foto una situación del día a día con su frase pequeña que explica, y al final la llamada a reservar.' },
      { e: '🗓️', t: 'Sabe lo que pone el plan', d: 'Lee la idea y el «cómo lo haremos» del plan de esa publicación. Si sale del plan, con «Hazlo según el plan» os propone el copy y los textos de cada foto sin tener que explicarle nada.' },
      { e: '🏷️', t: 'Inicio por marca', d: 'Arriba en Inicio tenéis un botón por marca: tocad una y todo (Hoy se sube, Tareas de hoy, Hechas sin programar, Días de ventaja…) sale solo de esa marca. Al volver a Inicio siempre empieza en «Todas».' },
      { e: '✅', t: 'Tareas juntas y por fecha', d: 'En Inicio y en Tareas ya no se separan por Jenni y Sergio: salen todas juntas y ordenadas por el día en que se sube cada cosa, de lo más cercano a lo más lejano.' },
    ],
  },
  {
    v: '1.23',
    date: '2026-12-14',
    title: 'Copys y textos: una conversación con Claude',
    items: [
      { e: '💬', t: 'Todo en un sitio', d: 'Copys y Profesional ahora son uno: «Copys y textos», en todas las marcas. Es una conversación con Claude: le pedís el copy o los textos del carrusel (escribiendo o con el micro), le corregís y se acuerda de todo.' },
      { e: '📌', t: 'Se guarda donde toca', d: '«Usar este copy» lo deja como copy de la publicación y «Poner en las fotos» guarda los textos del carrusel. Debajo los tenéis para retocar o copiar.' },
      { e: '🧠', t: 'Sabe de cada marca', d: 'Usa la ficha, vuestros copys y, si la marca tiene documentos (como Equilibri), también esos. Si no, tira de lo que sabe del sector (por ejemplo, de cocina árabe para Sultán).' },
    ],
  },
  {
    v: '1.22.1',
    date: '2026-12-14',
    title: 'Un micro como el de ChatGPT',
    items: [
      { e: '🎙️', t: 'Dictado nuevo', d: 'Tocad el micro, hablad tranquilos y tocad el cuadrado para parar: se pasa a texto en el servidor (Whisper, el mismo tipo de dictado que usa ChatGPT). Entiende mucho mejor, también frases largas y nombres de las marcas. Cuesta céntimos al mes.' },
    ],
  },
  {
    v: '1.22',
    date: '2026-12-14',
    title: 'Habla con Banano como en ChatGPT',
    items: [
      { e: '💬', t: 'Un chat en cada pieza', d: 'En Profesional y en Copys: «Habla con Banano». Le contáis (o le dictáis con el micro) lo que queréis, os dice si tiene base, os propone los textos y le vais corrigiendo; se acuerda de toda la charla. Con «Poner en las fotos» o «Usar este copy» se pone en su sitio.' },
      { e: '🧠', t: 'Con el modelo potente', d: 'El chat va con Sonnet (u Opus si lo elegís en Ajustes) y con la ficha, los PDFs y vuestros copys de la marca. Lo de siempre (Generar, Otra versión, ¿Qué quieres que cambie?) sigue igual.' },
    ],
  },
  {
    v: '1.21.3',
    date: '2026-12-14',
    title: 'Banano vuelve a escribir y Profesional cuenta mejor',
    items: [
      { e: '🛠️', t: 'Arreglado el error de Banano', d: 'Ya no sale «tool_choice… not supported» al generar textos, copys o planes.' },
      { e: '🦶', t: 'Profesional, como lo contaríais vosotros', d: 'Banano entiende qué queréis con cada pieza (el tema y la idea que le dais) y lo escribe así: si le decís el enfoque, lo sigue; si no, elige el que más sentido tenga. Con base en los PDFs, pero sin copiarlos ni llenar de cifras.' },
    ],
  },
  {
    v: '1.21',
    date: '2026-12-13',
    title: 'Vuestros copys mandan',
    items: [
      { e: '✍️', t: 'Mandan vuestros copys', d: 'Los copys que pegasteis en la memoria de cada marca son el modelo: Banano escribe igual de largo, con la misma forma, el mismo trato y los mismos emojis. El SEO solo si sale natural.' },
      { e: '👎', t: '«No me gusta» con motivo', d: 'En las 3 propuestas: «Usar este» lo pone abajo, «Copiar» lo copia, y «No me gusta» os pregunta por qué. Banano lo apunta en la marca, lo tiene en cuenta siempre y os escribe otro en su lugar.' },
      { e: '🧠', t: 'Nunca Haiku para escribir', d: 'Los copys y todo lo de escribir van con Sonnet (u Opus si lo elegís en Ajustes). Los copys que programáis se guardan aparte y ya no os quitan los vuestros.' },
    ],
  },
  {
    v: '1.20',
    date: '2026-12-13',
    title: 'Copys con más cuerpo',
    items: [
      { e: '✍️', t: 'Copys como los vuestros', d: 'Banano escribe como si los hubierais escrito vosotros: 3 a 5 párrafos cortos, con gancho, algo que contar y un cierre cálido.' },
      { e: '🎯', t: 'SEO donde toca', d: 'Si la publicación enseña un plato (unas salchipapas), le mete mucho SEO a ese plato: qué es, qué lleva y dónde comerlo en Onda. Si es el aniversario, habla del aniversario.' },
      { e: '#️⃣', t: 'Hashtags dentro del copy', d: 'Los hashtags ya van al final del copy, todo junto, como los ponéis vosotros. Si alguna publicación los tenía aparte, se juntan solos al abrir «Copys».' },
      { e: '📋', t: 'Botón Copiar', d: 'Cada propuesta y el copy de cada publicación tienen su botón «Copiar»: un clic y se copia entero, con los hashtags.' },
      { e: '🖊️', t: 'Lo seguís retocando igual', d: 'Elegís una propuesta y la editáis a mano, o le decís a Banano qué cambiar («más corto», «quita los emojis»…), con «Deshacer».' },
    ],
  },
  {
    v: '1.19',
    date: '2026-12-13',
    title: 'Más claro, Banano mejor y PDF sin cortes',
    items: [
      { e: '✍️', t: 'Banano escribe mejor', d: 'Los copys, el plan, los textos de Profesional y lo de aprender la marca van con Sonnet; lo rápido sigue con Haiku. Se puede cambiar en Ajustes → Conexiones → Modelo de Banano. Y gasta menos: repite menos lo que ya sabe.' },
      { e: '🪙', t: 'Aviso de créditos', d: 'Si se acaban los créditos de Banano, os lo dice claro y cómo recargar. El resto de Sunshine sigue igual.' },
      { e: '🏠', t: 'Inicio plegable', d: 'Días de ventaja, Hoy se sube, Tareas de hoy y el resto se abren y se cierran (se acuerda de cómo los dejáis). Y arriba, al lado de vuestra foto, un botón directo a Metricool.' },
      { e: '🚀', t: 'Ganar ventaja', d: 'Arriba elegís la marca (primero la que va más justa) y veis de cuántos a cuántos días pasáis. Las filas son las de siempre, con sus tres puntos y su círculo.' },
      { e: '🧩', t: 'Nueva tarea y Detalles', d: 'Por pasos y con botones grandes: Hoy, Mañana, el lunes… y quién la hace. «Los dos» es una sola tarea: la hace quien sea y desaparece para el otro.' },
      { e: '🎬', t: 'Día de grabación', d: 'La ventana para organizarlo va numerada: marca, cuándo, quién graba y dónde, y el plan.' },
      { e: '📄', t: 'PDF del plan sin cortes', d: 'Si los pasos de «Cómo lo haremos» no caben, siguen en otra hoja de la misma publicación con la numeración seguida. Cada hoja tiene letra más grande o más pequeña, «Pasos aquí» para decidir cuántos van en la primera, y cada paso se sube, se baja o se quita. Todo sigue unido al guion de rodaje.' },
      { e: '📲', t: 'Descargar y compartir', d: 'El PDF sale bien a la primera (con logo, titular y nombre). Sin la raya blanca de abajo en la portada y la parrilla. En el móvil, si no se abre solo, sale «El PDF está listo» con Compartir, Abrir y Guardar.' },
    ],
  },
  {
    v: '1.18',
    date: '2026-12-12',
    title: 'Planes de Claude, más claros',
    items: [
      { e: '📥', t: 'Pegar un plan de Claude', d: 'Al elegir «Ya lo tengo hecho en Claude», los pasos 1 a 5 se apagan: todo sale del bloque que pegáis (marca, mes, tipo, qué incluye y cuántas). Con «Lo hace Banano con mi prompt» sí cuentan.' },
      { e: '📚', t: 'Profesional lee todos los PDFs', d: 'Banano ya no se queda en los 4 primeros: lee todos los documentos técnicos de la marca.' },
      { e: '🧹', t: '«Aprender» sin código raro', d: 'A veces se colaba un trozo de código en lo que Banano aprende de la marca. Arreglado.' },
    ],
  },
  {
    v: '1.17',
    date: '2026-12-12',
    title: 'Repaso y arreglos',
    items: [
      { e: '🔧', t: '«Qué incluye» se lee bien', d: 'En el ordenador las tarjetas de Posts, Historias y Meta Ads se montaban unas encima de otras. Arreglado y sin emojis.' },
      { e: '🎯', t: 'Modo foco', d: 'Un estilo nuevo de «Esta no me gusta» podía descolocar el modo foco. Separado para que no se toquen.' },
      { e: '🛟', t: 'Metricool más prudente', d: 'Si la lista de Metricool llega rara (no coincide ninguna), Sunshine no quita nada por su cuenta.' },
      { e: '📝', t: 'Textos de Profesional', d: 'Si bajáis el número de fotos y lo volvéis a subir, los textos que ya teníais no se pierden.' },
    ],
  },
  {
    v: '1.16',
    date: '2026-12-12',
    title: 'Nuevo plan, paso a paso',
    items: [
      { e: '🧭', t: 'Nuevo plan en 6 pasos', d: 'Marca, mes, tipo de plan, qué incluye, cuántas y el prompt para Banano, con botones grandes.' },
      { e: '✅', t: 'Posts, historias y Meta Ads a la vez', d: 'Elegid uno, dos o los tres. Y «Otro» para poner cualquier número de publicaciones o de packs de historias por semana.' },
      { e: '📝', t: 'El prompt para Banano', d: 'Lo que antes eran «pistas» ahora es el prompt del plan: pegad el que os prepara vuestro creador de prompts o dictadlo.' },
      { e: '📥', t: 'Pegar un plan hecho en Claude', d: '«Ya lo tengo hecho en Claude»: pegáis el bloque del plan y se crea como propuesta para revisar y editar.' },
      { e: '📋', t: 'Ficha de la marca para Claude', d: 'Al elegir la marca, «Copiar la ficha para Claude» copia todo lo que sabe Sunshine (memoria, análisis, SEO, lo que funciona, planes anteriores e ideas guardadas) para pegarlo en vuestra conversación de planes.' },
    ],
  },
  {
    v: '1.15',
    date: '2026-12-12',
    title: 'Cada tarea dice qué hay que hacer',
    items: [
      { e: '🏷️', t: 'Tres etiquetas', d: 'En toda la app cada tarea lleva la marca, el tipo (Story, Post, Reel, Carrusel, Meta Ads…) y una etiqueta de color con lo que toca: Crear, Subir, Programar, Revisar o Grabar. Aunque le cambiéis el nombre, se sabe qué es.' },
    ],
  },
  {
    v: '1.14',
    date: '2026-12-12',
    title: 'Ganar ventaja, marca a marca',
    items: [
      { e: '🏁', t: 'Tareas para ganar ventaja', d: 'En Inicio → Ventaja, tocad una marca: salen sus próximas piezas sin hacer, en orden, con su tarea de crear, para adelantarlas aunque sean de otros días. Cada una dice cuántos días de ventaja tendréis al hacerla.' },
    ],
  },
  {
    v: '1.13',
    date: '2026-12-12',
    title: 'Metricool y Sunshine, siempre iguales',
    items: [
      { e: '🔄', t: 'Borrar en los dos sitios', d: 'Si la borráis en Sunshine, se borra en Metricool. Si la borráis en la app de Metricool, al abrir el calendario de Metricool en Sunshine deja de salir como programada.' },
      { e: '🗑️', t: 'Si ya no estaba', d: 'Borrar una que ya habíais quitado en Metricool ya no da error: simplemente se quita de Sunshine.' },
      { e: '🏁', t: 'Ventaja más justa', d: 'Cuentan como hechas las terminadas, las programadas (en Metricool o marcadas a mano) y las subidas.' },
    ],
  },
  {
    v: '1.12',
    date: '2026-12-11',
    title: 'Borrar de Metricool y textos profesionales con Banano',
    items: [
      { e: '🗑️', t: 'Borrar de Metricool', d: 'En el calendario de Metricool, cada publicación programada tiene su papelera (y dentro, «Borrar de Metricool»). Si Metricool no deja borrar desde fuera, la pasa a borrador para que no se publique.' },
      { e: '🎓', t: 'Profesional, completo', d: 'Detecta de qué va (p. ej. «dolor de pies») y se puede cambiar. Elegís historias (1-4) o carrusel (1-10) y Banano escribe el texto técnico de cada foto, con su botón de copiar, «otra versión» y «qué quieres que cambie».' },
      { e: '✍️', t: 'Alargar el copy', d: 'Abajo del todo en «Copys»: «4 frases más largo», «2 párrafos más»… o lo que le digáis, y Banano lo cambia (con «Deshacer»).' },
    ],
  },
  {
    v: '1.11',
    date: '2026-12-11',
    title: 'Historias de todas las marcas, de 2 semanas en 2 semanas',
    items: [
      { e: '🧺', t: 'Historias en lote', d: 'Creador → «Historias en lote»: elegís varias marcas, soltáis las fotos y salen 2 semanas de historias con sus días y su hora. Un botón las programa todas en Metricool.' },
      { e: '👎', t: '«Esta no me gusta»', d: 'Tocáis donde falla (salen números amarillos), decís qué pasa y Banano la rehace. Lo que aprende sirve para las siguientes. Y se pueden revisar de 10 en 10.' },
      { e: '🔤', t: 'Cualquier tipografía', d: 'Por su nombre (Google Fonts) o subiendo el archivo de Canva. Además, tamaños como en Canva, logo propio y «lo que no cambia / lo que varía».' },
      { e: '📦', t: 'Semana lista', d: 'En Metricool, después de un rodaje: soltad todo y Banano lo reparte en las 2 próximas semanas, escribe los copys y pone la mejor hora.' },
      { e: '✋', t: '«Lo cojo yo» y receta de edición', d: 'Cada pieza dice quién la está haciendo, y al crear sale la receta de edición de la marca.' },
    ],
  },
  {
    v: '1.10',
    date: '2026-12-11',
    title: 'Programar en Metricool, arreglado',
    items: [
      { e: '✅', t: 'Programar funciona', d: 'Sunshine usaba la herramienta de Metricool «para revisión» (la que pide revisores). Ahora usa la de programar.' },
      { e: '🔄', t: 'Marcas sincronizadas con Metricool', d: 'Si una marca ya no está en Metricool (como BIG), sale sola como «sin Metricool».' },
      { e: '🗓️', t: 'Rodajes y reuniones dentro del Calendario', d: 'Con sus botones de nuevo rodaje, nueva reunión y «Hoy toca grabación».' },
      { e: '🪄', t: 'Editar foto dentro de «Crear post»', d: 'Un botón abre la conversación de ChatGPT de la marca; ya no es una sección aparte.' },
      { e: '🧹', t: 'Inicio más corto', d: 'Fuera «Progreso» y «Clientes». Banano saluda una vez al día.' },
    ],
  },
  {
    v: '1.9',
    date: '2026-12-11',
    title: 'Menos sitios repetidos',
    items: [
      { e: '📒', t: 'Notas rápidas en la Biblioteca', d: 'Ideas Flash ya no es una sección aparte: arriba de la Biblioteca se apunta igual, y las notas siguen ahí.' },
      { e: '🗓️', t: 'Calendario más claro', d: 'Ahora es para rodajes, reuniones y trabajo. Lo que se publica está en Metricool.' },
    ],
  },
  {
    v: '1.8',
    date: '2026-12-11',
    title: 'Metricool dentro de Sunshine',
    items: [
      { e: '📅', t: 'Metricool, como la app', d: 'Calendario del mes por marca (con lo que está programado de verdad en Metricool), el día con su lista y el botón amarillo para crear. «Nueva publicación» igual que en Metricool: fecha y hora, redes, tipo, texto, multimedia, más opciones, errores e Instagram.' },
      { e: '🔘', t: 'Un solo sitio para programar', d: 'Todos los botones de «Programar» abren el mismo editor. Para muchas fotos a la vez: «Subir varias» dentro de Metricool.' },
      { e: '🧠', t: 'Memoria de Banano por pasos', d: '1 copys, 2 información general, 3 lo más importante y 4 un solo botón «Aprender».' },
      { e: '📈', t: 'Ventaja', d: 'En Inicio: cuántos días por delante tiene cada marca con todo programado. El objetivo: un mes.' },
      { e: '🧼', t: 'Más limpia', d: 'Tareas, clientes y «Hoy se sube» en blanco con la raya del color de la marca (temas claro y oscuro).' },
    ],
  },
  {
    v: '1.7',
    date: '2026-12-11',
    title: 'Más ordenada',
    items: [
      { e: '🟨', t: 'Botones grandes al entrar', d: 'Inicio, Foco, Plan, Tareas, Metricool y Hoy toca grabación, cada uno con lo que hay hoy. Lo demás, en «Todo lo demás» (o en tu letra de arriba).' },
      { e: '📤', t: 'Metricool', d: '«Subir publicaciones» ahora se llama Metricool. Fuera «Programar la semana» y «Mensaje de un cliente»; el Journal, quitado de momento.' },
      { e: '🛠️', t: 'Metricool, arreglado', d: 'La fecha ya va como la pide Metricool. Si algo falla, el aviso dice el motivo y en Ajustes → Conexiones sale el último intento.' },
    ],
  },
  {
    v: '1.6',
    date: '2026-12-10',
    title: 'Creador en directo, Canva y Meta Ads',
    items: [
      { e: '🎨', t: 'Creador en directo', d: 'La historia se ve siempre mientras la cambiáis: tocad un texto para escribirlo, arrastradlo arriba o abajo y cambiad el tamaño con el deslizador. En la plantilla se arrastran las líneas del perfil y de «Enviar mensaje».' },
      { e: '🖼️', t: 'Coger de Canva', d: 'Traed el diseño de historias (o subid lo exportado de Canva): las fotos sin usar van a crear y las ya hechas se guardan como ejemplos, sin repetir las que ya conocía. Si hay páginas nuevas en Canva, avisa.' },
      { e: '👍', t: 'OK en cada historia', d: 'Las que os gustan se guardan como ejemplo para que Banano acierte cada vez más.' },
      { e: '📣', t: 'Meta Ads desde el plan', d: 'Al exportar un plan con campaña salen solas las tareas: crear cada anuncio, subirlos el día que empieza, revisarlos los miércoles y cerrar la campaña.' },
      { e: '🎬', t: 'Vídeos', d: 'Los vídeos de lo ya publicado se borran solos 7 días después (Metricool tiene su copia), y está todo listo para vídeos grandes en cuanto elijáis dónde guardarlos.' },
    ],
  },
  {
    v: '1.5',
    date: '2026-12-10',
    title: 'Packs de historias, copys y planes a medida',
    items: [
      { e: '📚', t: 'Packs de historias y carruseles de 10', d: 'En Subir publicaciones, una historia puede llevar varios archivos (se suben seguidas, un minuto entre cada una). Al soltar encima: mitad de arriba reemplaza, mitad de abajo añade.' },
      { e: '🕒', t: 'Hora clara', d: 'Se ve si va a «la de siempre / la mejor ★» o a una hora vuestra, y se marca al momento.' },
      { e: '✍️', t: 'Botón «Copys»', d: 'En Crear post y Subir post (la misma ficha) y en el chat de Banano: elegís marca y cuántas publicaciones, y os da propuestas para guardar en la ficha.' },
      { e: '🏷️', t: 'Nombres y etiquetas en las tareas', d: 'El título que pongáis en Detalles (p. ej. «Subir cartel de horario») es el que sale en Inicio y Tareas, con una etiqueta Story, Post, Reel o Carrusel junto a la marca.' },
      { e: '🎂', t: 'Día especial', d: 'En el plan, una publicación se puede mover a un día concreto sin tocar las demás ni los días de siempre de la marca, y volver a su día cuando queráis.' },
      { e: '🗓️', t: 'Planes a medida', d: 'Rodaje mensual, Campaña o Rodaje exprés; solo posts, posts + historias o solo Meta Ads; cualquier número de publicaciones, packs de historias por semana y campaña de Meta Ads con su página en el PDF.' },
      { e: '🎓', t: 'Profesional', d: 'Para marcas como Equilibri: pestaña con el texto técnico de cada foto para Canva (copiar y pedir cambio) y, en Ajustes, sus documentos técnicos. Banano los leerá más adelante.' },
      { e: '🛠️', t: 'Arreglos', d: 'La app ya no se queda sin poder bajar tras arrastrar fotos; Metricool encuentra sus herramientas aunque cambien de nombre; el chat de Banano no se corta con los emojis; Crear post marca los pasos en su publicación.' },
    ],
  },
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
