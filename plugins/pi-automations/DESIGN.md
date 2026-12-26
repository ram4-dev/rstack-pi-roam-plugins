# Automatizaciones: diseño

Estado: implementado; ver el [CHANGELOG](CHANGELOG.md). El uso está en el [README](README.md); acá, cómo está hecho y por qué.

## Forma

- **Cada automatización es una cosa de Pi** (`ram4.automations.automation`) que vive en un lugar. Mudarse, compartirse y archivarse con ese lugar sale de Pi, por id y no por ruta. La de un captain vive en el lugar del captain.
- **Una sola lista** (Selection «en este lugar y debajo») alimenta la sección. El panel del captain usa la misma, solo con las suyas. Lo que muestra cada fila va en su resumen público: hora, dueño y estado, nunca el texto del mensaje.
- **La página usa las pestañas de Pi** (`PaneLayout`, de `/v1/web/layout`), las mismas de una sesión: teclado, arrastre, menú y desborde son suyos. La dirección dice cuál se ve; cuáles están abiertas y lo escrito sin guardar quedan en el navegador, por lugar (`tabs.ts`, `draft.ts`). En el celular no se usan: hay una pantalla por vez.
- **El aviso de la barra** sale del `attention` de cada fila, que cualquier lista de Pi entiende. Un fallo se da por visto con una marca propia de cada persona.
- **Una mesa única por Pi** (`ram4.automations.desk`) guarda la pausa general, los ajustes y si este Pi puede ejecutar.
- **El disparo es una unión por `kind`** (`schedule.ts`, `When`). Label, webhook o reset de límite se suman como otro `kind` que crea la misma ejecución. El resto (permisos, límites, historial) no cambia.

## Reloj y ejecución

1. Un solo reloj en el servidor (`clock.ts`) duerme hasta el próximo vencimiento, con un tope de 5 minutos, y relee la tabla al despertar.
2. En una transacción anota la ejecución (su id es `automatización:hora que tocaba`) y adelanta la próxima. Recién después actúa. Un corte en el medio la retoma; no la repite.
3. El mensaje entra con `SessionControl.send` y ese id como `requestId`, que Pi acepta una sola vez.
4. Crear una sesión no tiene id de pedido en Pi. Cada una lleva la fecha en el nombre: al volver de un corte se busca esa en su lugar y se usa. Si alguien la renombró o la movió justo en ese intervalo, se abriría otra.
5. El resultado lo informa un hook del worker, que busca la entrada de la automatización entre las de la ejecución que terminó. Así no se confunde con otro mensaje a la misma sesión.
6. Si nadie informó en 2 minutos y la sesión no está trabajando, el reloj le pregunta.

| Caso | Por defecto | Se puede cambiar a |
| --- | --- | --- |
| Pi estaba apagado | Una sola vez al volver, con la hora que tocaba | Saltearla |
| La anterior sigue corriendo | Se saltea y queda anotado | Esperar a que termine (una sola en espera) |
| Hora que no existe por cambio de hora | Corre apenas cambió el reloj | — |
| Hora repetida | Corre una vez | — |
| Cron con hora `*` | Sigue el tiempo real: ni saltea ni duplica | — |

## Permisos

- Corre con los permisos de **quien la creó**, y eso no cambia aunque otro la edite. Se comprueban en cada disparo, actuando como esa persona o como la sesión de ese captain. Si no alcanzan, o el lugar está archivado, se pausa y dice por qué.
- La herramienta del captain ve todas las de su lugar, pero cambia **solo las que creó él**. Una que creó una persona ahí corre con los permisos de esa persona: si el captain pudiera editarla, los ganaría.
- Decidido por Rama: la automatización de un captain solo despierta a ese captain o a su tripulación. Una vez despierto, el captain habla con otros como siempre, con los permisos que ya tiene; la automatización no se los agrega ni se los quita. Si abre una sesión, pasa por el `start` de Captains: mismo cupo, mismo balanceador, y el informe le llega como siempre.

## Pi restaurado o duplicado

La primera vez, y al confirmar, el Pi guarda una huella en su base y en un archivo de su carpeta de datos: id de la máquina, ruta real e inodo del archivo. Al arrancar, si no coinciden, no ejecuta nada hasta que una persona confirme.

- Cubre: restaurar con el respaldo de Pi, copiar la carpeta a otra máquina o a otra ruta.
- **No cubre:** clonar el disco entero de una máquina virtual conservando su id.
- **El Pi viejo no se entera.** Sigue ejecutando hasta que alguien lo apague o pause todas ahí. Por eso la confirmación lo avisa.

## Límites

Decidido por Rama: el freno es el hardware, no un cupo propio. **No hay máximo de automatizaciones ni de ejecuciones por día.**

- **Intervalo mínimo: 5 minutos**, para todas, también las de cron. Se comprueba al guardar.
- **Lugar en la máquina:** antes de cada ejecución se mira si hay. Una sesión nueva le pregunta al Balancer, que ya mide CPU, memoria y disco. Antes de cualquiera se mira la memoria del equipo donde corre Pi, porque ahí despierta al agente (`room.ts`). La CPU no cuenta: un servidor de 2 núcleos puede estar ocupado horas, y un agente despierta igual, más lento.
- **Si no hay lugar, espera** y corre cuando se libera, con el motivo anotado. Con Balancer 0.3.0 el orden lo lleva su cola: acá solo se pregunta cada medio minuto con el id de la ejecución, que conserva el lugar, y al llegar su turno el Balancer despierta al reloj. A las 24 horas falla. De cada automatización espera una sola ejecución: las siguientes que venzan mientras tanto se saltean y quedan anotadas.
- **Tras 3 fallos seguidos se pausa sola** y avisa. Esperar lugar no cuenta como fallo. A la media hora de espera avisa una vez.
- El historial guarda las últimas 50 ejecuciones de cada una. Es solo lo que se conserva, no un tope.

En Ajustes, solo para personas: el intervalo mínimo (nunca menos de 5), los fallos hasta pausarse y la pausa general.

## Cambios en otros plugins

Cada contrato es un registro con nombre y versión, copiado por quien contribuye. Todos son opcionales.

| Registro | De quién | Para qué |
| --- | --- | --- |
| `ram4.automations.hosts` | Lo llena Captains | Quién es el captain de un lugar, su tripulación, y abrir una sesión en ella |
| `ram4.automations.placers` | Lo llena Balancer | Elegir la máquina de una sesión de una persona |
| `ram4.automations.queue` | Lo llena Balancer | Lo mismo, con lugar en su cola si no hay máquina |
| `ram4.balancer.waiters` | Lo llena este plugin | Enterarse de que llegó su turno o de que ya no espera |
| `ram4.captains.panel-parts` | Lo llena este plugin | La sección del panel |
| `ram4.captains.captain-tools` | Lo llena este plugin | Las herramientas, solo para captains |

El contrato `crew-placer` entre Captains y Balancer no cambió.

## Reemplazo de `pi-recordatorios`

Un recordatorio es una automatización «Una vez» con «Mandar un mensaje». Hay que pasar a mano los que estén pendientes y después quitar el plugin y sus timers.
