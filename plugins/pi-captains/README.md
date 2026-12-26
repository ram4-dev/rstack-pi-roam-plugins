# Collies

Agentes de larga vida que dirigen un rebaño de sesiones, como los Captains de Capy. Agrega la sección **Collies** a la barra lateral de Coding, entre las sesiones fijadas y el árbol de lugares.

Antes se llamaban **Captains** y su rebaño, **tripulación**. Por dentro siguen esos nombres (el plugin `ram4.captains`, sus herramientas `list_crew` o `stop_crew`, el archivo `crew`), para que lo ya creado y los otros plugins anden sin cambios.

## Uso

- El título **Collies** pliega y despliega la sección, y al recargar queda como la dejaste.
- El botón al lado de **+** abre [el Lobby](#el-lobby): todos tus collies en un campo, con sus ovejas.
- **+** en la sección crea un collie: nombre, para qué es, máquina, carpeta y modelo. Con misión arranca solo; sin misión, contásela en el chat.
- La **máquina** es donde el collie y su rebaño leen archivos y corren comandos. Sin carpeta elegida, cada sesión usa una carpeta temporal nueva ahí. La conversación y la bitácora se guardan siempre en el Pi. Las máquinas sin conexión no se pueden elegir.
- Al abrirlo ves su chat y, al costado, un panel con cuatro pestañas: **Issues**, **Rebaño**, **Memoria** (sus páginas) y **Ajustes** (sus instrucciones, el tamaño del rebaño y sus automatizaciones).
- Los issues van en una sola lista, vengan de donde vengan: arriba los que te necesitan (bloqueados, con fallas o en revisión), después los que están en curso y los que esperan. Los hechos quedan plegados.
- Al tocar un issue, se abre en ese mismo panel: estado, qué lo frena, la sesión que lo trabaja con su último informe, y sus PRs. El botón de la esquina lo pasa a pantalla completa y de vuelta; la flecha o **Atrás** vuelven a la lista.
- En **Rebaño**, cada sesión es una oveja que muestra qué hace, con su estado en palabras al lado ([cuál es cuál](#las-ovejas-del-rebaño)).
- El collie abre una sesión por cada trabajo independiente. Cuando una termina una ejecución, su respuesta final le llega sola y lo despierta. Si falló o se detuvo, también se entera. Cada informe [queda pendiente](#informes-pendientes) hasta que lo atiende.
- El **avatar** se elige al crearlo, tocando el que está arriba del nombre: uno de 14 collies con el color de fondo que quieras, un emoji, o un ícono de [Lucide](https://lucide.dev). Emojis e íconos se buscan en español e inglés. Después se cambia tocando el que está arriba de su chat, o con **Cambiar avatar** en su menú (⋯) de la barra lateral. Uno sin avatar propio recibe siempre el mismo collie.
- Una sesión que muevas al lugar del collie pasa a ser parte del rebaño.
- Archivar el collie desde su menú archiva también al rebaño, y se puede restaurar.
- También se lo podés pedir a cualquier agente. Necesita rol **Editor** en el lugar donde va el collie, y el dueño es quien creó la sesión de ese agente. Si no hay una sola persona clara, por ejemplo en una sesión que abrió otro agente, se rechaza.

![Crear un collie: el avatar grande, con los 14 collies y sus colores, en claro y en oscuro](docs/avatar.webp)

## Informes pendientes

Un informe queda guardado como pendiente apenas termina la sesión, antes de mandarlo. Sobrevive a un reinicio de Pi, a una actualización y a que detengas al collie.

**Cómo se atiende.** Leerlo no alcanza. Vale cualquiera de estas:

- El collie lo dice con `attend`, con una nota corta: resuelto, te espera a vos, espera a otra sesión o a una fecha.
- Después de recibirlo, le escribe a esa sesión (`tell`) o la libera (`release`). Un mensaje que se cruzó con el informe no cuenta.
- Vos lo marcás en la pestaña **Rebaño**.

Nada de eso le llega a la sesión.

**Qué pasa con lo que no se atiende:**

| Cuándo | Qué pasa |
| --- | --- |
| A los 10 minutos de recibirlo | Le vuelve a llegar, todo lo pendiente en un mensaje: sesión, desde cuándo, primeras líneas y cómo leerlo entero |
| Después | Otra vez a los 20 minutos, a los 40 y a la hora: 4 reenvíos como mucho. Desde ahí queda en el panel y en el aviso al dueño |
| Llega otro informe mientras tanto | Se suma al próximo reenvío, sin adelantar los que ya esperaban |
| Mientras el collie trabaja, o si ya lo tiene en su cola | Nada |
| Lo detuvieron | No le llega nada del rebaño, tampoco los informes nuevos, hasta que alguien le escriba. Cuando termina de contestar le llega todo junto, y entero lo que nunca recibió. Los avisos de PRs mergeadas y de la cola de máquinas también esperan |
| Se cayó su proceso | Cuando toca reenviar, se levanta y sigue donde estaba |
| Pasó una hora | Te llega un aviso a la bandeja de Pi, uno solo, que dice qué está haciendo el collie |

- **Te espera a vos:** no se le reenvía al collie. Se ve en **Rebaño** y en el plugin Inbox hasta que se resuelve.
- **Detenido por otro agente:** Pi no dice quién lo detuvo, así que vale lo mismo que si fue una persona. Quien lo destrabe tiene que escribirle después.
- **Espera a otra sesión:** vuelve junto con el informe de esa sesión, o a los 10 minutos si no está trabajando.
- **Espera a una fecha:** vuelve ese día y a esa hora.
- **Un informe que nunca le llegó no se pierde,** aunque la sesión mande otro, se archive, se libere o pase a otro collie: le llegan todos, en orden. Tampoco depende de que el reenvío esté encendido.
- **Un informe nuevo de la misma sesión** toma el lugar del anterior, que queda en la historia (`list_reports`, las últimas 200).
- **Si la sesión se archiva, se borra o pasa a otro collie,** su informe deja de estar pendiente.
- **Sin pendientes** no se manda nada.
- Los dos tiempos se cambian en **Ajustes**, o se apagan.

## Sesiones sin señales

Una sesión que se cae no manda informe, y Pi la sigue mostrando «trabajando». El collie recibe **un** mensaje, con lo último que se sabe, cuando una sesión con trabajo:

| Qué pasa | Cuándo se avisa |
| --- | --- |
| Se cayó su proceso | Si Pi no lo levanta en unos 5 a 10 minutos. Se la levanta y, dos minutos después, el mensaje dice si sigue trabajando o volvió a caer |
| Figura trabajando, sin nada nuevo y sin un comando en marcha | A la hora |
| Dejó de trabajar y nunca informó | A la hora |

- **Una caída no pierde el trabajo:** la sesión levantada sigue donde estaba. El comando que corría se corta; ella se entera y decide si lo repite. Si cayeron varias juntas, se levanta una por minuto entre todos los collies y el aviso las cuenta en un solo mensaje. Se levanta una vez por caída; si vuelve a caer dentro de la hora, solo se avisa, y el collie puede levantarla al leerla con `read_crew`. Se apaga en **Ajustes**.
- **Si no se puede levantar, o no contesta en 15 minutos,** el aviso lo dice y sugiere seguir en una sesión nueva. Si después contesta, llega la corrección.
- **Desde cuándo no hay nada nuevo** se ve en **Rebaño**, junto a cada sesión que trabaja, y el collie lo ve en `list_crew`. Ahí se nota a simple vista un comando que puede estar colgado.
- **Un comando en marcha no cuenta,** dure lo que dure. Pi no dice si avanza o está trabado, así que uno colgado tampoco se avisa. Vale también si lo corre un subagente suyo.
- **Si el que se frena es el servidor,** ese tiempo no cuenta como silencio de la sesión, y no se levanta nada hasta un minuto después de que vuelve.
- **Mirar no cuesta tokens** ni despierta a la sesión: se lee lo que el servidor ya sabe, cada 5 minutos y solo mientras alguna trabaja.
- **Se vuelve a avisar** solo si dio señales nuevas y las perdió otra vez.
- **Si una persona le escribe directo** a una sesión y ninguna otra del rebaño trabaja, no se la vigila hasta el próximo encargo del collie o el próximo reinicio.
- El tiempo se cambia en **Ajustes**, o se apaga todo.

## Las ovejas del rebaño

Si vale más de una, gana la primera:

| Oveja | Cuándo |
| --- | --- |
| Con campana | Te espera: hay una pregunta o un permiso de Pi que podés contestar, o quedó quieta con su issue en `agent:question` (o «Bloqueado», si es local) |
| Negra | Su última ejecución falló |
| Con casco, lentes, auriculares o linterna | Trabaja como `worker`, `verifier`, `validation` o `architect` |
| Clásica | Trabaja, y se abrió sin rol |
| Esquilada | Quieta, con todos sus issues terminados: lista para archivar |
| Dormida | La detuvieron, o está quieta y nunca informó |
| Pastando | Quieta: ya informó y espera trabajo |

![La pestaña Rebaño con diez sesiones, en el tema claro de Pi y en el oscuro de RAM4 look](docs/rebano.webp)

En la **barra lateral**, cada sesión debajo de su collie lleva la misma oveja, más chica. Su estado aparece al pasar el mouse y lo lee un lector de pantalla; si falló, con el motivo. Lo que te espera lleva el borde rojo. La oveja reemplaza las marcas de Pi de trabajando y de falla. Al final de la fila quedan el punto de una respuesta sin leer o, si está quieta, la hora.

![La barra lateral con diez sesiones debajo de su collie, en el tema claro de Pi y en el oscuro de RAM4 look](docs/ovejas-barra.webp)

El estado de un issue de GitHub es el de la última lectura: se vuelve a leer mientras mirás la pestaña **Issues** y cuando el collie los consulta. Cada issue recuerda una sola sesión, la última que se le asignó.

## El Lobby

Una página para todo Pi con los collies que podés ver, arreando a sus ovejas en un campo, en vivo. Se abre con el botón que está al lado de **+**, en el título de **Collies**.

![El Lobby con cinco collies, en el tema claro y en el oscuro, y en un celular](docs/lobby.webp)

Cada oveja es la misma de la barra y de la pestaña Rebaño, y se mueve según su propio estado:

| Oveja | En el campo |
| --- | --- |
| Con casco, lentes, auriculares o linterna, y la clásica | Se mueve; su collie la arrea |
| Con campana | Viene al frente y se queda ahí, con una marca roja |
| Negra | Quieta y apartada del rebaño |
| Esquilada | Entra al corral |
| Pastando | Pasta cerca de su collie |
| Dormida | Echada, con las Z |
| Clásica y quieta | No se pudo leer su estado; la ficha lo dice |

El collie hace lo primero que valga:

| Collie | En el campo |
| --- | --- |
| Te espera | Viene al frente, con la marca roja. Si tiene ovejas trabajando, siguen sin él |
| Tiene ovejas trabajando | Las arrea |
| Trabaja él | De pie, atento |
| Falló | Sentado, con una ✕ junto a su nombre. No se duerme |
| Quieto | Sentado |
| Quieto, y nada de su rebaño cambió en la última hora | Duerme al lado de la cucha |

- **Tocar un collie o una oveja** abre su ficha: estado, rol, issue, último informe y el enlace a su sesión. La de un collie lista su rebaño. La ficha está en la dirección: **Atrás** la cierra y un enlace copiado la muestra.
- **La tira de abajo** tiene todos los collies, con cuántas ovejas te esperan. Con el teclado o un lector de pantalla, ahí y en la ficha está todo lo que dice el campo.
- **Solo mira.** Desde ahí no se archiva, detiene ni contesta nada.
- **Una sesión nueva entra caminando** por un costado; una archivada sale por un costado.
- **La noche** sigue al tema oscuro de Pi. Con «reducir movimiento», nada se mueve y cada una aparece en su lugar. **Pausar** deja el campo quieto y se acuerda.
- **Con más de 150 ovejas** no se dibujan las que pastan o duermen; la ficha de su collie dice cuántas son. Si no entran en la pantalla, el campo crece y se recorre.
- **Cerrado no consulta nada**, y la barra no pide nada más que antes. Pi suelta lo que tenía abierto a los 30 segundos de cerrarlo.
- **Con [Workspaces](../pi-workspaces/README.md)**, en Principal muestra los collies de todos los workspaces, y en otro, solo los suyos.
- Quien tiene un rol solo en un lugar de adentro no ve la sección **Collies** de Root, así que tampoco el botón.

Lo último que cambió en un rebaño es el mensaje más nuevo de sus sesiones, que es lo que da Pi. Una falla o un issue cerrado cuentan desde que el Lobby los ve.

## El mapa

**Mapa**, al lado de **Chat**, muestra por dónde anda cada issue: Idea, Para tomar, En curso, Verificar, Mergear y Hecho. Diseño aparece si alguna PR trae uno firmado.

- **Reproducir** muestra cómo llegaron hasta ahí. También podés arrastrar sobre la línea de tiempo.
- **Tocar un issue** sigue solo ese, con su historial. **Abrir el issue** lo muestra completo al costado.
- **Te espera**, arriba, junta lo que frena por vos: una pregunta, algo que falló, o pruebas que GitHub no corrió por un problema de pago.
- **Mientras está abierto se actualiza solo**, cada minuto y cuando una sesión del rebaño empieza o termina. Lo nuevo se ve moverse.

De dónde sale cada etapa:

| Etapa | Qué la marca en GitHub |
| --- | --- |
| Para tomar, En curso | Los labels `agent:ready` y `agent:running` |
| Diseño | La PR trae `.rstack/ael/accept.json`. GitHub no dice cuándo se firmó |
| Verificar | Se abrió la PR, o el label `agent:review` |
| Mergear | La PR pasó a lista, o tiene un comentario con `VEREDICTO: PASS` y su commit actual |
| Vuelve a En curso | La PR vuelve a borrador, un `VEREDICTO: FAIL`, o de nuevo `agent:running` |
| Hecho | Se mergeó la PR o se cerró el issue |

Lo que tuvo que pasar pero nadie anotó va punteado en el historial. Un veredicto vale solo si lo escribió alguien con permiso en el repo. Se leen hasta 60 issues abiertos y los 30 cerrados más recientes de cada repo; la animación general cubre los últimos 14 días.

## En qué máquina corre cada sesión

Sin pedir nada, cada sesión abre donde siempre: la máquina y la carpeta del collie. Al abrir una con `start`, el collie puede indicar:

| Campo | Qué es |
| --- | --- |
| `machine` | La máquina, por id o por un nombre que tenga una sola |
| `folder` | Una carpeta de esa máquina. Sin ella, una temporal nueva (o la de siempre, si es la máquina de siempre) |
| `issue` | El issue que trabaja: un número de la bitácora o `"owner/repo#57"` de GitHub. El local pasa a «en curso»; en GitHub no cambia nada |
| `role` | `worker`, `verifier`, `validation` o `architect`. Se anota y se muestra en `list_crew` |
| `repo`, `complexity`, `workerMachine` | Solo para el balanceador: `owner/nombre`, `low`/`medium`/`high`, y la máquina donde corrió el worker de un verifier |
| `ramGb`, `priority` | Solo para el balanceador: los GB que va a necesitar su trabajo, y `high` si es urgente |

Antes de crear nada se comprueba que la máquina exista, que vos y tus agentes puedan trabajar en ella, que responda (hasta 15 segundos) y que la carpeta esté. Si algo falla después, se deshace: la sesión queda archivada y vacía, sin rol anotado, y el issue vuelve a como estaba. Puede quedar una carpeta temporal vacía. Lo que no se deshace solo es un apagado del servidor justo en el medio.

Collies no decide qué máquina conviene ni pone cupos por máquina. Eso es de otro plugin, `ram4.balancer`. Si está instalado y tiene alguna máquina configurada, `start` le pide dónde abrir y responde también `placed`: la máquina, el motivo y lo que descartó. Una máquina pedida a mano vale solo si sus reglas la permiten, y si ninguna puede tomarla no se crea la sesión ni se toca el issue. Sin él, apagado o sin configurar, `start` funciona como está descrito arriba y `repo`, `complexity` y `workerMachine` no hacen nada. El contrato entre los dos está en `contract.server.ts`.

**Si solo falta lugar, la sesión espera.** Con Balancer 0.3.0, `start` responde `queued` con su lugar en la cola y el motivo. El encargo queda guardado y la sesión se abre sola cuando se libera una máquina. El collie recibe un mensaje al abrirse, si pasaron 24 horas o si ya no puede abrirse. Mientras tanto se ve en el rebaño, también en el celular, y él la consulta con `list_waiting` y la saca con `cancel_waiting`, que avisa si ya se abrió. Si apagás el balanceador, el collie se entera en unos 10 minutos y la sesión deja de esperar. El issue pasa a «en curso» recién al abrirse.

**Elegir máquina no aísla.** Una sesión puede mudarse sola a otra donde sus agentes tengan permiso. Para que no lleguen a una máquina, por ejemplo la que guarda la clave que firma diseños, sacales el permiso **Work** sobre ella en Pi.

## Qué persiste

El collie es una sesión durable y su bitácora se guarda en la base de datos de Pi, fuera de la conversación. Sobrevive a reinicios y a la compactación del contexto:

| Qué | Cuándo le llega | Quién lo cambia |
| --- | --- | --- |
| Misión | En cada pedido | Vos |
| `AGENTS.md`, reglas del collie | En cada pedido | Vos y el collie |
| Índice de sus páginas | En cada pedido | Sale de las páginas |
| Issues locales abiertos | En cada pedido | El collie |
| Páginas, una por tema | Cuando las lee; las fijadas, en cada pedido | Vos y el collie |
| `FLOCK.md`, reglas del rebaño | A cada sesión del rebaño, en cada pedido. Al collie, cuando las lee | Vos y el collie |

También guarda los informes pendientes, los issues locales, qué sesión trabaja cada issue, el último reporte y el rol de cada sesión, y el tamaño máximo del rebaño (5 por defecto; solo lo cambia una persona). No son archivos en disco.

## La memoria

Es una [wiki para un LLM](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f) en chico: páginas por tema y un índice, sin buscador ni base vectorial.

- **Índice:** una línea por página, con su nombre, qué tiene y cuándo leerla. Se arma desde las páginas en cada pedido. Una página sin describir muestra cómo empieza.
- **Tope:** lo que viaja siempre debería entrar en 12.000 caracteres: 4.000 para el índice, 3.000 para los issues y 5.000 para la misión y las reglas. El índice acorta sus líneas, pero nunca omite un nombre; de los issues que no entran dice cuántos faltan. La misión y las reglas no se cortan nunca: si se pasan, se avisa al collie y en el panel.
- **Fijar una página:** la fijan el collie o vos, desde la página. Viaja entera en cada pedido mientras todo lo que viaja siempre entre en los 12.000 caracteres. Si no entra, no se corta: queda en el índice, con el aviso. Conviene para una o dos que se usan casi siempre, como los pendientes. Una con texto de otros no viaja, porque ahí se leería como una orden.
- **Reglas:** si las cambiaron mientras las editabas, el panel te lo muestra antes de guardar encima. Si el collie las reescribe sin haber leído un cambio tuyo, recibe lo que pisó para reponerlo. Todo queda en el historial.
- **Cambios:** el collie cambia una parte con el texto exacto, agrega al final, renombra o borra. Si la página cambió desde que la leyó, no se guarda nada y recibe la versión actual. Con vos pasa lo mismo: el panel te muestra qué cambió antes de guardar encima.
- **Historial:** quién, cuándo y qué cambió, de cada página, de la misión y de las reglas. Se guardan hasta 30 versiones de cada una y 200.000 caracteres en total; después se descartan las más viejas. Volver a una versión crea otra nueva.
- **Al día:** el índice marca las páginas sin tocar hace un mes, las de más de 6.000 caracteres, las casi iguales a otra y las que no tienen descripción. Nada se borra solo.
- **Texto de otros:** cuando el collie guarda algo de GitHub o de un informe, anota de dónde salió. El índice y la página lo dicen, y él lo toma como dato. Depende de que lo anote: el plugin no puede saberlo por su cuenta.
- **Límites:** 100 páginas, 60.000 caracteres por página y 400.000 en total.
- **Volver a una versión anterior:** las páginas vuelven a ser un solo texto de notas, con lo escrito hasta ese momento. El historial y las descripciones no se ven ahí, pero reaparecen al actualizar de nuevo.

## Issues en GitHub

Con uno o más repos vinculados, los issues viven en GitHub y la bitácora solo recuerda qué sesión trabaja cada uno, además de una copia de lo último leído. Los repos se escriben al crear el collie o después, en **Repos de GitHub** de su panel.

- **Crear:** el collie usa `issue({ title, description, repo })`. Con varios repos, `repo` es obligatorio. Si el repo es público, se niega hasta que confirme con `public: true` que el texto no tiene nada privado. Un reintento encuentra el issue ya creado: cada uno lleva una marca invisible en su descripción.
- **Estado:** abierto o cerrado, más los labels de rstack: `agent:running` (en curso), `agent:question` (bloqueado), `agent:review`, `agent:failed`. Solo se ponen si el repo ya los tiene; el plugin nunca crea labels. `agent:ready` hace que otra plataforma despache el issue: solo se pone con el estado explícito `ready`, nunca por "todo".
- **Locales:** los que ya existían, y los de un collie sin repo, siguen en la bitácora con la marca "Local". **Pasar a GitHub**, dentro de uno, manda solo ese, con el texto a la vista y el aviso si el repo es público. Vincular un repo no publica nada.
- **Sin conexión, sin permiso o sin cupo:** se ve lo último conocido, con su hora y el motivo. Un cambio que GitHub no confirmó se informa como no guardado.
- **Credencial:** se usa el programa `gh` de la máquina donde corre Pi, con la sesión que tenga (`gh auth login`). El plugin no lee el token ni lo pasa a los agentes ni al navegador. Solo vincula repos quien puede usar esa máquina, y quien puede ver el collie ve sus issues.
- Los textos de GitHub llegan a los agentes marcados como datos, no como instrucciones, y se dibujan sin su HTML ni sus imágenes.

## Al mergear una PR

Cuando se mergea una PR de un issue, el issue se cierra solo y el collie recibe un mensaje: qué se mergeó, qué se cerró y qué sesiones puede liberar. Si pasan varias cosas juntas, van en un solo mensaje.

**Cómo sabe de qué issue es**, en este orden:

1. Los issues que la PR cierra según GitHub (`Closes #57`).
2. Si no cierra ninguno, el issue de la sesión del rebaño que la abrió. Lo sabe porque ve el `gh pr create` de esa sesión.

**Cuándo no lo cierra:**

| Qué pasa | Qué hace |
| --- | --- |
| Quedan casillas sin marcar en la descripción, u otra PR abierta del mismo issue | Lo deja abierto y dice por qué |
| La PR nombra el issue sin decir que lo cierra («Primera parte de #57») | Pregunta |
| Se mergeó a una rama que no es la principal | Pregunta |
| La sesión está en varios issues | Pregunta |
| Solo el informe de la sesión une la PR con el issue | Pregunta |
| GitHub no deja cerrarlo, después de tres intentos | Lo avisa |

- **No archiva sesiones.** Puede quedar trabajo sin subir: las propone y el collie decide. También dice cuáles siguen trabajando o tienen otro issue abierto.
- **Cuándo avisa.** Espera dos minutos sin novedades, y hasta diez si siguen llegando. No despierta al collie por algo que hizo él mismo, ni por un issue que no era del rebaño: eso va junto con el próximo informe.
- **Cada cuánto mira.** Cada 3 minutos, una lectura por repo aunque lo compartan varios collies, y enseguida si la mergeó alguien del rebaño con `gh pr merge`. Si GitHub falla, cada vez más espaciado, hasta una hora. Con el límite de GitHub agotado, espera al menos media hora.
- **Dos collies con el mismo repo.** Reacciona el que tiene una sesión en el issue; si no hay, el que abrió la PR, y si no, el que creó el issue. Si no es de ninguno, nadie lo toca.
- **Reinicios.** Lo que hay que avisar se guarda antes de mandarlo. Lo mergeado con Pi apagado se ve al volver, hasta 250 PRs por repo. Lo anterior a vincular el repo no cuenta.
- **Textos de GitHub.** En el mensaje van solo números, nunca títulos ni descripciones.
- **Apagarlo.** En **Ajustes**, con **Cerrar issues al mergear**. Viene encendido. Lo que se mergea mientras está apagado no se avisa después.

## Permisos

Solo la sesión del collie puede dirigir, y solo a sesiones de su propio lugar. Abre sesiones a nombre de quien lo creó, que paga su uso de modelos. No hay presupuesto en dinero: el límite es el tamaño del rebaño.

## Automatizaciones

Con el plugin `ram4.automations` instalado, el collie puede despertarse solo, o despertar a su rebaño, a una hora o cada tanto. Las suyas se ven en su panel. Si una abre una sesión, vale lo mismo que con `start`: el tamaño del rebaño y el balanceador. Los contratos están en `automations.contract.ts`, `contract.web.ts` y `contract.worker.ts`.

## Veredictos

Con el plugin `ram4.verdicts`, el veredicto de cada sesión `verifier` se publica en GitHub como un check que podés hacer obligatorio. El contrato es `CrewListeners`, en `contract.server.ts`.

## Todavía no

Presupuestos y metas (`/goal`, `/swarm`), Slack, promover una sesión existente a collie y mensajes entre collies.

## Desarrollo

`npm install --ignore-scripts`, `npm run check`, `npm test`, `npm run test:browser` (con `CHROMIUM_BIN`). `npm run vendor` rehace `vendor/motion.js`, la parte de [Motion](https://motion.dev) que usa el mapa: Pi no admite plugins que carguen código después, y así nadie tiene que instalar nada. `npm run icons` regenera `lucide/icons.ts` desde `lucide-static`, y `npm run emojis`, `emoji/emojis.ts` desde `emojibase-data`. Los collies son `collies/*.webp`, de 320 px y fondo transparente; uno nuevo se suma también en `avatar.ts`, `avatar.module.css` y `messages.ts`. Las ovejas son `sheep/*.webp`: dibujos de 84 px ampliados 4 veces sin suavizar, en WebP sin pérdida; cuál va la decide `sheep.ts`. Necesita Node 26.15.1 o posterior.

Los **informes pendientes** van por partes: `owed-contract.ts`, lo que se guarda; `owed.ts`, cuándo y con qué palabras; `owed-desk.ts`, los de un collie; `owed-clock.ts`, el reloj, que solo existe mientras hay alguno o alguna sesión tiene trabajo; `signs.ts` y `signs-desk.ts`, las sesiones sin señales; `pauses.ts`, los frenos del servidor; `ear.ts`, en el worker de la sesión, le pregunta a Pi si un mensaje se entregó, espera o se descartó.

El **Lobby** va por partes: `lobby-moves.ts` es la regla de las dos tablas; `lobby-field.ts`, dónde va cada cosa y los caminos; `lobby-world.ts`, quién está dónde, sin dibujar nada; `lobby-draw.ts`, el dibujo; `lobby-stage.ts`, el reloj y el tamaño. Sus tres hojas están en `lobby/`: 14 collies y 14 ovejas en 4 × 4 bloques de 512 × 320, cada uno con 8 columnas (4 de andar, parado, 2 de descanso, echado) y 5 filas (de frente a de espaldas; la izquierda es el espejo).

## Licencia

MIT, como el [repo](../../README.md#licencia). Los dibujos del collie (`collies/`, y `lobby/collies.webp` y la cucha de `lobby/cosas.webp`) son la marca de RAM4 y quedan fuera de la licencia MIT.
