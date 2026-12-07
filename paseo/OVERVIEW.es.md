# Bandeja de revisiones

Bandeja de revisiones lista los pull requests de GitHub que esperan tu revisión, tus propios pull requests abiertos con lo que cada uno necesita a continuación, y las incidencias que tienes asignadas o que te mencionan. Cada solicitud de revisión incluye un resumen breve, así que puedes elegir qué revisar primero sin abrir GitHub.

## Qué ves

- **El panel de la bandeja.** Se abre desde el Explorador o la barra lateral. La pestaña Por revisar agrupa las solicitudes que te hacen a ti, las que se hacen a tus equipos y los borradores; la pestaña Mi trabajo contiene tus pull requests, tus incidencias y los lugares que hicieron referencia a tu trabajo en los últimos 30 días. Cada fila muestra de dónde viene, su título, una línea de resumen y cuánto lleva esperando, con color de advertencia a partir de 3 días y de peligro a partir de 14. Cada grupo se pliega desde su encabezado. Al pulsar una fila se abre su resumen, el motivo, el alcance con los riesgos marcados y sus botones. Tus pull requests se agrupan según a quién le toca: Me toca, Listo para fusionar, Turno de los revisores y Borradores. Cada uno empieza por su siguiente paso y muestra sus datos como etiquetas pequeñas: aprobaciones contadas, hilos abiertos, CI y rama; al abrirlo, lista cada revisor y las condiciones de fusión, cumplidas o no. El icono de deslizadores de arriba elige qué muestran las filas: Simple, Completa, o bien Resumen, Motivo e impacto, CI e hilos y Autor y tamaño uno por uno.
- **La revisión automática de un vistazo.** Una línea sobre las pestañas indica si la revisión automática está activada, con qué revisor, cuántas revisiones ha iniciado hoy frente al límite diario y qué está haciendo ahora. Al pulsarla se muestran todas las opciones con las que funciona y un botón que abre los ajustes; el engranaje junto a Actualizar también los abre.
- **Botones que pasan trabajo a tu agente.** Revisar con Claude, Atender comentarios, Arreglar CI, Resolver conflicto y Trabajar en esto ponen una petición en el campo de mensaje del agente en foco. No se envía nada hasta que lo envías tú.
- **Un contador en la barra lateral.** La fila Bandeja de revisiones cuenta las solicitudes que te esperan, con un color que depende de la espera más antigua, y abre la bandeja en su propia pantalla.
- **Un escritorio de revisión en su propia pantalla.** En una ventana ancha, la pantalla de la bandeja mantiene las dos pestañas del panel y muestra tres columnas: las secciones de la pestaña con sus cantidades, todas las filas de la pestaña agrupadas por sección y la fila elegida completa. Cada sección se pliega desde su encabezado, y al pulsar una sección a la izquierda la lista se desplaza hasta ella y la abre si estaba plegada. Un cuadro de búsqueda recorre las dos pestañas. En una ventana más estrecha, la fila se abre en lugar de la lista; en un teléfono, la pantalla es la lista plegable del panel.
- **Estado de revisión en tus espacios de trabajo.** Un espacio de trabajo cuya rama es una de tus pull requests abiertas muestra una insignia en su fila de la barra lateral cuando se pidieron cambios, cuando se aprobó o cuando llegaron revisiones desde tu último commit. Cada agente de ese espacio de trabajo tiene sobre su campo de mensaje un botón que lista esas revisiones con su primera línea, y Atender estas revisiones pone la petición en el campo de mensaje de ese agente.
- **Avisos de solicitudes nuevas.** Cada solicitud de revisión nueva se avisa una sola vez: como notificación del dispositivo en Paseo 0.18 o posterior, y antes de eso como aviso emergente dentro de la app. Al pulsar la notificación del dispositivo se abre la bandeja en esa solicitud, desplegada y resaltada un momento. Los borradores se avisan cuando quedan listos.

## Cómo funciona

1. Cada 10 minutos, o cuando pulsas Actualizar, el plugin lee tus listas de GitHub con el comando `gh` en la máquina del daemon.
2. Para cada solicitud de revisión, Claude Sonnet escribe un resumen en tres partes mediante el comando `claude`. Cuando se vuelve a pedir tu revisión, también indica qué cambió desde tu última revisión.
3. La revisión automática, si la activas, revisa las solicitudes que te hacen directamente a ti, una a una, cuando el último commit lleva sin cambios el tiempo de espera que configures, hasta un límite diario. Un agente en segundo plano de Paseo, con el provider y el modelo que elijas, lee el diff y la descripción, los comentarios y las comprobaciones del pull request, y después el plugin guarda sus hallazgos como una revisión pendiente en GitHub. Una revisión pendiente solo la ves tú hasta que la envías desde GitHub, salvo que configures Revisión terminada como Publicar como comentario o Publicar con su veredicto; un pull request que recibió commits nuevos mientras se hacía la revisión queda pendiente y, cuando se publican las revisiones, esa revisión pendiente se sustituye por una revisión del nuevo head en cuanto sus commits se estabilizan. Con el segundo revisor activado, una revisión con hallazgos se contrasta con el código antes de guardarse. Se omiten los borradores, las solicitudes al equipo, los pull requests abiertos por bots y los commits que ya revisaste.

## Configuración

- GitHub CLI (`gh`) instalado en la máquina que ejecuta el daemon de Paseo y con la sesión iniciada con acceso a los repositorios que revisas.
- Claude Code instalado y con la sesión iniciada en la misma máquina, como el comando `claude`, para los resúmenes. Sin él, las filas solo muestran sus títulos.
- Paseo 0.17.5 o posterior. Probado en macOS.
- Ajustes: Ámbito de búsqueda (calificadores de búsqueda de GitHub como `org:my-org`), Alcance de revisión (más calificadores solo para las solicitudes de revisión, como `-label:wip`), Cuenta de GitHub (la cuenta de `gh` con la que leer), Revisión automática activada o desactivada, el provider y el modelo del Revisor, Revisiones al día, Espera tras el último commit (minutos), Skills que debe cargar el revisor, Revisión terminada (Mi revisión pendiente, Publicar como comentario o Publicar con su veredicto), Segundo revisor, Mis indicaciones al revisor y los Nombres de gravedad de las cuatro gravedades. La revisión automática está desactivada de forma predeterminada, y las revisiones terminadas se dejan pendientes de forma predeterminada.

## Datos y permisos

- GitHub se lee y se escribe con tu sesión de `gh`. Las únicas escrituras son las de la revisión automática: su revisión pendiente y, si lo configuras, la publicación de esa revisión como comentario, aprobación o petición de cambios a tu nombre.
- Los resúmenes envían a Anthropic, mediante Claude Code y con tu cuenta de Claude, el repositorio, el título, el tamaño, las rutas de los archivos cambiados y la descripción de cada pull request, sin herramientas, sin ninguno de tus ajustes, skills ni servidores MCP de Claude Code y sin sesión guardada. Se facturan a esa cuenta.
- Una revisión automática se ejecuta como un agente de Claude en segundo plano, del modelo que elegiste, en una carpeta con el diff, la descripción, los comentarios, las comprobaciones y una copia de cada skill que indicaste. Ese contenido se envía a Anthropic. El agente arranca con solo Read, Grep y Glob, que rechazan cualquier ruta fuera de esa carpeta, sin ningún servidor MCP salvo la herramienta de respuesta del plugin, sin ninguno de tus archivos de ajustes, hooks ni plugins de Claude Code, y en el modo Always Ask, de modo que puede leer esa carpeta y nada más; cualquier otra solicitud de permiso se rechaza. Una ejecución se detiene a los 30 minutos. Se factura a tu cuenta de Claude. La revisión automática rechaza otros providers, porque sus herramientas no se pueden limitar a la carpeta antes de ejecutarse.
- Las listas, los resúmenes y el estado de la revisión automática se guardan en la máquina del daemon, en `plugin-data/review-inbox/` dentro del directorio de Paseo del daemon (`~/.paseo` de forma predeterminada). La carpeta de cada ejecución se elimina cuando termina su revisión.
- Los resúmenes y las revisiones siguen el ajuste de idioma de Claude Code y, después, la configuración regional de la máquina.

## Idiomas

El panel, el escritorio, las insignias y los ajustes siguen el idioma de la app: English, 한국어, 日本語, 简体中文, 繁體中文, Español, Português (Brasil), Deutsch y Français.

## Limitaciones

- Las búsquedas guardadas y las notificaciones de GitHub aún no se muestran.
- Las listas tienen como máximo 10 minutos de antigüedad, salvo que pulses Actualizar.
- La revisión automática inicia una revisión a la vez.
