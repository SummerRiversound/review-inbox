# Bandeja de revisiones

Bandeja de revisiones te permite revisar los pull requests de GitHub junto a tus agentes en Paseo. Claude resume cada uno y, con la revisión automática activada, revisa cada solicitud por ti y guarda el resultado como tu revisión pendiente hasta que lo publiques. Tus propios pull requests, según lo que cada uno necesita a continuación, y las incidencias que tienes asignadas o que te mencionan están en el mismo panel.

![El panel de la bandeja junto a un agente: solicitudes de revisión agrupadas por a quién se pidió, una abierta con su resumen, el motivo, el impacto, los hallazgos de la revisión automática y Publicar revisión](https://raw.githubusercontent.com/SummerRiversound/review-inbox/paseo-v0.16.0/paseo/assets/panel.png)

## Qué hace

| | |
| --- | --- |
| **Resúmenes** | Cada solicitud de revisión recibe un resumen, el motivo por el que se hizo y su impacto con los riesgos marcados, escrito por Claude. Si se vuelve a pedir, dice qué cambió desde tu última revisión. |
| **Mi trabajo** | Tus pull requests agrupados según a quién le toca (a ti, listos para fusionar, a los revisores, borradores), cada uno empezando por su siguiente paso. Después, las incidencias que tienes asignadas o que te mencionan. |
| **Pasar trabajo a un agente** | Revisar con Claude, Atender comentarios, Arreglar CI, Resolver conflicto y tus propios botones ponen una petición en el campo de mensaje de un agente; un siguiente paso va a un agente en la carpeta de ese repositorio. No se envía nada hasta que lo envíes tú, salvo con los agentes que inicias por pull request. |
| **Actuar sobre varias a la vez** | Acciones para todas ejecuta una petición para cada solicitud de revisión lista. Seleccionar, o una pulsación larga en una fila, elige las filas que quieres, y una sección del escritorio elige todas sus filas. Copiar lleva al portapapeles el título, el autor, el enlace y el resumen de las filas elegidas. En el escritorio de revisión también puedes elegir Por pull request: cada una recibe su propio agente, en un worktree nuevo con la pull request, y todos empiezan a la vez. |
| **Revisión automática** | Desactivada por defecto. Revisa las solicitudes que te hacen directamente a ti, una a una, y guarda sus hallazgos como una revisión pendiente que solo ves tú hasta que la publicas. |
| **Solicitudes de ejecución** | Cuando leer no basta para confirmar un cambio, quien revisa en solo lectura pide ejecutar las comprobaciones que necesita en lugar de adivinar. La solicitud espera en Solicitudes de permiso, arriba de Por revisar, con el pull request, su commit y su autor (marcado Fuera del equipo cuando lo es). Permitir continúa esa revisión con todas las herramientas para ese commit; Rechazar la continúa en solo lectura. |
| **Escritorio de revisión** | La pantalla propia de la bandeja: secciones, filas y la fila abierta una junto a otra, con un cuadro de búsqueda. En un teléfono es la lista del panel. |
| **Tus espacios de trabajo** | Un espacio de trabajo en uno de tus pull requests muestra una insignia cuando llegan revisiones, y su agente recibe Atender estas revisiones. |
| **Explorar y avisos** | Búsquedas guardadas de GitHub y tus notificaciones; un aviso por cada solicitud, revisión o mención nueva; un número en la barra lateral. |

![El escritorio de revisión: las secciones a la izquierda, las filas de Por revisar en el centro, la solicitud abierta a la derecha](https://raw.githubusercontent.com/SummerRiversound/review-inbox/paseo-v0.16.0/paseo/assets/desk.png)

![Mi trabajo en el escritorio: mis pull requests con su siguiente paso y sus checks, y después las incidencias asignadas o que me mencionan](https://raw.githubusercontent.com/SummerRiversound/review-inbox/paseo-v0.16.0/paseo/assets/my-work.png)

![Un espacio de trabajo en un pull request con cambios pedidos: las revisiones sobre el campo de mensaje y Atender estas revisiones](https://raw.githubusercontent.com/SummerRiversound/review-inbox/paseo-v0.16.0/paseo/assets/workspace.png)

## Cómo funciona

1. Cada 10 minutos, o cuando pulsas Actualizar, el plugin lee tus listas, tus búsquedas guardadas y tus notificaciones con el comando `gh` en la máquina del daemon.
2. Claude Sonnet escribe el resumen de cada solicitud de revisión mediante el comando `claude` en la misma máquina.
3. Con la revisión automática activada, un agente en segundo plano de Paseo con Claude o Codex revisa una solicitud cuando su último commit lleva un tiempo sin cambios, hasta un límite diario. Lee el diff, el repositorio en ese commit y el texto y las comprobaciones del pull request, sigue una guía de revisión integrada (tus skills e indicaciones prevalecen sobre ella) y nunca aprueba mientras uno de sus propios hallazgos sea bloqueante. Mientras se ejecuta, una reacción 👀 tuya marca el pull request, para que tus otras máquinas lo dejen.
4. Los botones solo rellenan el campo de mensaje de un agente. Las escrituras en GitHub ocurren únicamente donde lo indica la tabla de Datos y permisos.

## Configuración

- GitHub CLI (`gh`) con la sesión iniciada en la máquina que ejecuta el daemon de Paseo, con acceso a los repositorios que revisas.
- Claude Code con la sesión iniciada en la misma máquina, como el comando `claude`, para los resúmenes. Sin él, las filas solo muestran sus títulos.
- Paseo 0.17.5 o posterior. Probado en macOS.

| Ajuste | Valor predeterminado |
| --- | --- |
| Ámbito de búsqueda y Alcance de revisión | Vacíos: calificadores de búsqueda de GitHub como `org:my-org`, `-label:wip` |
| Revisión automática | Desactivada; debajo están Revisiones al día, el horario, la espera tras el último commit, el límite de tiempo de una revisión, el modelo del revisor, las skills y tus indicaciones |
| Revisores por enfoque | Desactivados; activados, un PR de más de 50 archivos o 2.000 líneas cambiadas recibe además tres revisores que buscan cada uno un tipo de error (lo que ve el usuario; seguridad y permisos; casos límite y fallos), y una segunda revisión comprueba todos sus hallazgos |
| En qué se convierte una revisión terminada | Se deja pendiente (Mi revisión pendiente); o se publica como comentario o con su veredicto |
| Herramientas de una revisión que inicias | Solo lectura; o Todas las herramientas |
| Acciones directas en GitHub | Desactivadas |
| Carpetas de repositorios | Automático: el proyecto de Paseo cuyo remoto git nombra el repositorio |
| Actualizar | Cada 10 minutos |

Los ajustes se abren con una sección Revisión cuando un ajuste está frenando las revisiones, por ejemplo revisiones que se detienen en el límite de turnos, con un botón para cambiarlo. También sugiere actualizar una carpeta de repositorio demasiado antigua para que una revisión con todas las herramientas tome prestados sus paquetes, con el comando que ejecutar allí y un botón Pedírselo a Claude que pone la petición en el campo de mensaje de un agente para que la envíes tú; el plugin nunca cambia tu carpeta por sí mismo.

![Los ajustes: Revisión, Bandeja de revisiones, Revisión automática y Tarjetas y agentes](https://raw.githubusercontent.com/SummerRiversound/review-inbox/paseo-v0.16.0/paseo/assets/settings.png)

## Datos y permisos

| Qué | Adónde va |
| --- | --- |
| Tus listas, búsquedas y notificaciones | Se leen de GitHub con tu sesión de `gh`. |
| Escrituras en GitHub | A tu nombre, y solo estas: la revisión pendiente de la revisión automática (y, si lo configuras, su publicación como comentario, aprobación o petición de cambios); Publicar y Descartar en la fila de una revisión, cada uno confirmado en la fila; con Acciones directas en GitHub activadas, Aprobar, Lista para revisión, Actualizar rama, Reintentar CI fallida y Asignarme; Hecho y Cancelar suscripción en una notificación; la reacción 👀 mientras se ejecuta una revisión. Nada hace merge directamente. |
| Resúmenes | El repositorio, el título, el tamaño, las rutas de los archivos cambiados y la descripción de cada pull request van a Anthropic mediante Claude Code, facturados a tu cuenta de Claude, sin herramientas, ajustes, skills ni servidores MCP. |
| Tu estilo de revisión | Con la revisión automática activada, una vez por semana hasta 60 de tus propios comentarios de revisión (12.000 caracteres en total) van a Anthropic del mismo modo. |
| Revisión automática | Una carpeta con el diff, el texto y los comentarios del pull request, las comprobaciones, los registros de CI fallidos (los últimos 64 KB, hasta 5 jobs) y los archivos de reglas y skills que indicaste va al proveedor del modelo del revisor, facturado a tu cuenta allí. |
| Se guarda en la máquina del daemon | Listas, resúmenes, notas, posposiciones, filas ocultas y el estado de la revisión automática, en `plugin-data/review-inbox/` dentro del directorio de Paseo (`~/.paseo`). Tus botones de tarjeta se leen de `actions.json` allí; el plugin nunca lo escribe. |
| Tus agentes | Reciben cuatro herramientas: dos leen y cambian los ajustes de la revisión automática como lo haría la pantalla de ajustes, y dos listan las solicitudes de ejecución y las permiten o rechazan por pull request y commit. Permitir es tu propia confirmación, así que un agente lo usa solo cuando lo pides o según una regla que configuraste; el plugin nunca permite por sí solo. |

**Revisiones de solo lectura.** Una revisión que se inicia sola es siempre de solo lectura. En Claude, el agente recibe solo Read, Grep y Glob dentro de su carpeta, las dos herramientas propias del plugin, ninguno de tus archivos de ajustes, hooks ni plugins, y cualquier otra solicitud de permiso se rechaza. En Codex se ejecuta en un sandbox de solo lectura, sin red, sin búsqueda web y sin herramientas de Paseo, aunque puede leer otros archivos y conserva las apps de ChatGPT a las que está conectado tu inicio de sesión de Codex.

**Una revisión que inicias tú.** Ejecutar revisión automática, Reintentar y Revisar de nuevo piden confirmación primero, nombrando el pull request y su commit. Con Todas las herramientas elegido, solo esa revisión se ejecuta como un agente tuyo normal, con tus propias herramientas, ajustes, skills y servidores MCP, así que puede ejecutar pruebas y comandos, y el texto de un pull request puede intentar dirigirlos. No responde a ninguna solicitud de permiso, así que solo puede hacer lo que tus ajustes ya permiten. Permitir una solicitud de ejecución da a esa revisión, para ese commit, todas las herramientas del mismo modo. Antes de que empiece, el plugin prepara las dependencias de Python (uv) y Node (npm) del pull request dentro de la carpeta de la revisión: desde la caché de uv, o un clon copy-on-write del `node_modules` de tu carpeta del repositorio cuando su lockfile coincide, e instala solo lo que falte.

## Idiomas

El panel, el escritorio y los ajustes están en English, 한국어, 日本語, 简体中文, 繁體中文, Español, Português (Brasil), Deutsch y Français. Los resúmenes y las revisiones siguen el ajuste Idioma.

## Limitaciones

- Las listas tienen como máximo un intervalo de actualización de antigüedad, salvo que pulses Actualizar.
- La revisión automática ejecuta una revisión a la vez.
- Un espacio de trabajo cuenta como trabajando en un pull request solo por la rama que tiene desplegada.
