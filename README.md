# Sunshine

Espacio de trabajo de la agencia de Jenni y Sergio: calendario, tareas, clientes, feeds, rodajes, proyectos e ideas. Es una app web instalable (PWA) que funciona en iPhone, Mac y Windows con los datos sincronizados en tiempo real.

- **App:** React + TypeScript + Vite
- **Datos, acceso y archivos:** Supabase (Postgres con seguridad por filas, Auth, Realtime y Storage)
- **Alojamiento:** Cloudflare Pages, que publica solo cada vez que se sube código a GitHub
- **Copias:** GitHub Actions, cada lunes

## Estructura

```
src/domain/      Lógica pura: tipos, fechas, motor de reglas (engine.ts), selectores y datos iniciales (seed.ts)
src/store/       Estado de la app (api.ts), sincronización con Supabase (cloud.ts y sync.ts)
src/pages/       Pantallas: Inicio, Calendario, Tareas, Clientes, Rodajes, Proyectos, Ideas Flash, Ajustes, Login
src/components/  Piezas reutilizables (filas de tarea, hojas, botones)
src/lib/         Cliente de Supabase y archivos (media.tsx)
supabase/        Script de la base de datos y alta de miembros
scripts/         Copia de seguridad
```

Con `npm run build:demo`, la app se compila en **modo demo**: los datos se guardan solo en ese navegador. Así funciona la vista previa.

## Puesta en marcha (una sola vez)

### 1. Base de datos (Supabase)
1. En el proyecto `sunshine`, abrid **SQL Editor**, pegad `supabase/migrations/0001_sunshine.sql` y pulsad **Run**. Después, haced lo mismo con `0002_permisos.sql`, `0003_notas_y_avisos.sql`, `0004_permisos_servidor_y_nuevas_tablas.sql` y `0005_videos_50mb.sql`, en orden. Todos se pueden volver a ejecutar sin romper nada.
2. En **Authentication → Sign In / Providers**, desactivad *Allow new users to sign up*.
3. En **Authentication → Users → Add user**, cread a Jenni y a Sergio con *Auto Confirm User* marcado.
4. Ejecutad `supabase/members.sql` con los dos emails reales. Solo los usuarios de esa lista pueden ver o tocar datos.
5. En **Authentication → URL Configuration**, poned como *Site URL* la dirección de la app. Sirve para que funcione el enlace de recuperar contraseña.

### 2. Publicación (Cloudflare Pages)
1. **Workers & Pages → Create → Pages → Connect to Git** y elegid el repositorio `sunshine`.
2. Build command: `npm run build`. Deploy command: `npx wrangler deploy --assets=./dist --name=sunshine --compatibility-date=2026-11-01` (lee el resto de `wrangler.jsonc`).
3. No hace falta configurar variables: la dirección del proyecto y la clave *publishable* ya están en `src/lib/supabase.ts`. Son públicas por diseño; la seguridad la ponen las reglas RLS.
4. Cada cambio que se sube a GitHub se publica solo en un par de minutos.

### 3. Copias de seguridad (GitHub)
1. En el repositorio: **Settings → Secrets and variables → Actions → New repository secret**.
2. Cread `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`, esta última la clave *secret/service_role*. Esa clave solo va aquí: nunca en la app ni en un chat.
3. **Actions → Copia de seguridad semanal → Run workflow** para probarla. A partir de ahí se ejecuta sola cada lunes y deja la copia en `backups/`.

Las imágenes y PDFs están en Supabase Storage (bucket privado `media`). Sus originales siguen en Canva o en vuestros discos.

## Notas y notificaciones
- **Notas temporales:** hilo de mensajes de una tarea concreta (con enlaces clicables). Al escribir una, el otro recibe un aviso al momento.
- **Notas permanentes:** etiqueta fija del hueco recurrente (misma regla y mismo día de la semana). Por ejemplo, el post de BIG de los lunes = "Plato de pasta" aparece todas las semanas.
- **Servidor de avisos:** `worker/` (Cloudflare Worker). Envía Web Push cifrado (VAPID + aes128gcm, sin dependencias) y cada 15 minutos revisa los avisos programados (`worker/jobs.ts`): resumen de las 8:00, recordatorios con hora, stories sin marcar a las 21:00, lo de mañana a las 19:00, pendientes del jueves, vacaciones, rodajes, tareas del compañero, felicitaciones del día, la semana y el mes, y el poema de los lunes (`worker/messages.ts`).
- **Secreto necesario en Cloudflare:** `SUPABASE_SECRET_KEY` (Supabase → Project Settings → API Keys → Secret key). Se añade en Cloudflare → sunshine → Settings → Variables and Secrets, de tipo *Secret*. Nunca va en el código.
- **Activar en cada dispositivo:** Ajustes → Notificaciones → *Activar en este dispositivo*. En el iPhone, solo desde la app añadida a la pantalla de inicio.

## Journal, cobros, modo foco, ayudante y Metricool
- **Journal** (entre Inicio y Calendario): rutina por bloques con aviso, diario con preguntas que se activan o desactivan. Es privado: la base de datos solo deja leer a su dueño.
- **Estados de las piezas:** Terminado (creada) → Programado (en Metricool) → Subido. Cada cambio avisa al otro (agrupado). En el móvil, deslizar a la derecha marca el siguiente estado; a la izquierda, «no se sube» (stories).
- **Cobros y gastos** (menú Más): tarifa de cada cliente, pagos y gastos fijos. Avisos a las 10:00.
- **Modo foco** (junto a Tareas): Poesía (mar y olas), Noche (estrellas) y Concentración (bosque con lluvia), con pomodoro y las tareas de una en una.
- **Ayudante** (botón ✨): necesita el secreto `ANTHROPIC_API_KEY` en Cloudflare. Usa Claude Haiku.
- **Programar en Metricool** desde Sunshine: necesita el plan Advanced de Metricool y los secretos `METRICOOL_TOKEN` y `METRICOOL_USER_ID`. Cada cliente se asocia a su marca en Ajustes → Clientes.
- **Diagnóstico:** Ajustes → Notificaciones → «Comprobar el servidor de avisos» dice qué falta.

## Instalar la app
- **iPhone:** abrir la dirección en Safari → Compartir → *Añadir a pantalla de inicio*.
- **Mac:** Safari → Archivo → *Añadir al Dock*.
- **Windows:** Edge o Chrome → icono *Instalar* de la barra de direcciones.

## Añadir un cliente nuevo
Clientes → **Añadir cliente**. Indicad nombre, color, responsable, días de posts, días de stories (con hora límite opcional), días de cierre y día de producción. Al guardarlo se crea su espacio (ficha, feed, ideas, rodajes, automatizaciones e histórico) y sus tareas recurrentes. Las reglas se pueden cambiar después en su pestaña *Automatizaciones* o en *Ajustes*. Para archivar un cliente: Ficha → *Archivar cliente*. Se conserva su histórico.

## Cómo funcionan las automatizaciones
- Cada regla genera tareas con un identificador fijo (regla + fecha). Por eso **nunca se duplican**, aunque las genere a la vez el iPhone de uno y el ordenador del otro.
- Se generan desde hoy hasta el final del mes siguiente, y se completan solas cada día.
- Lo que se edita a mano, se completa o se quita con ✕ ya no lo toca la regla. Si se cambian los días de una regla, solo se recalculan las tareas futuras sin tocar.
- Los posts y las tareas de producción atrasadas se arrastran con su fecha original. Las stories no: pasan a "No subida" si no tienen ni ✓ ni ✕.
- **Producción por ventanas, misma carga cada día (lunes a viernes, sin festivos):**
  - Transición: del 7 al 29 de diciembre de 2026 se crea lo que se publica del 7 de diciembre al 14 de enero.
  - Después, cada mes: los 10 primeros días laborables crean lo que se publica del día 15 al 14 del mes siguiente.
  - Dentro de cada ventana, las piezas se ordenan por fecha de publicación y se reparten a partes iguales: posts (reel, carrusel o anuncio = 1) y stories por separado, mitad Jenni y mitad Sergio (Yokai siempre Jenni). Los 3 anuncios de Meta van en días distintos.
  - Cada pieza tiene su propia tarea "Crear story/post · para el día X". Si cambiáis el responsable o la fecha a mano, se respeta.
- 3 stories por semana y cliente; 2 posts por semana y cliente.

## Mantenimiento
- **Desarrollo local:** `npm install`, copiar `.env.example` a `.env.local` y ejecutar `npm run dev`.
- **Comprobar antes de subir:** `npm run build`, que también comprueba los tipos.
- **Cambios en la base de datos:** añadir un archivo nuevo en `supabase/migrations/` y ejecutarlo en el SQL Editor.
- **Pausa de Supabase:** el plan gratuito pausa el proyecto tras una semana sin actividad. Con el uso diario y la copia de los lunes no debería pasar. Si pasa, se reactiva desde el panel de Supabase.
- **Restaurar una copia:** los archivos de `backups/` contienen todas las tablas en JSON y se pueden reimportar fila a fila.

## Costes
Supabase (Free), Cloudflare Pages (Free) y GitHub (Free): **0 €/mes**. El dominio propio es opcional. Supabase Pro (25 $/mes) solo sería necesario si se quisieran copias gestionadas por Supabase o más espacio.
