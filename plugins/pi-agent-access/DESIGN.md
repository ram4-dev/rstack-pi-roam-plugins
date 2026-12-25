# Acceso de los agentes: diseño

El uso está en el [README](README.md); acá, cómo está hecho y por qué.

## El lector no es una sesión

En 0.1 era una sesión de Pi con sus salidas tapadas por un bloqueo del plugin. Todo lo que fallaba la destapaba: recargar el plugin, un error al cargarlo, ocultarlo en la sesión, moverla al lugar de un collie, cambiarle el modelo por otro programa. Tapar mejor no lo arregla, porque el bloqueo vive en el mismo código que puede faltar.

Ahora el plugin le pregunta al modelo desde el servidor (reader.ts). Lo que el modelo puede pedir es una lista escrita ahí, y se ejecuta por nombre ahí mismo: lo que no está no existe, tampoco lo que agregue un plugin de mañana. Sin el plugin no queda nada andando.

**Lo que se pierde:** el chat completo de Pi, con sus pasos y su compactación. A cambio, la conversación está dentro de Correo.

## Archivos

| Parte | Archivo |
| --- | --- |
| Las reglas: quién lee qué, la cola y los borradores | desk.ts |
| La línea con lo que leyó | `reading.ts` |
| El modelo y sus cuatro herramientas | reader.ts |
| Un pedido al modelo, con la clave de su persona | model.ts |
| Lo que sobrevive a un reinicio | store.ts |
| Quién llama, y el reloj | server.ts, daily.ts |
| Lo que recibe un collie | worker.ts |
| Las sesiones de 0.1 | legacy.ts, contract-v1.ts |
| Lo que se le enchufa | contract.server.ts |
| Pantallas, una vez para todos los servicios | parts.tsx, chat.tsx, open-sheet.tsx, drafts.tsx, warnings.ts |

## Cómo se garantiza

1. **Dos permisos que no comparten nada.** El de personas tiene todo. El de agentes, dos cosas para un collie: ver qué lectores tiene y preguntarles. Cada método comprueba otra vez quién llama.
2. **Cada lectura se comprueba** contra lo guardado, y otra vez al volver del servidor de correo: si se cortó mientras tanto, no se entrega. Cortar también interrumpe el pedido al modelo.
3. **Se envía lo que se vio.** El pedido lleva el borrador, su versión, el destino que mostraba la página y el texto. Si algo cambió, no sale. La página no reemplaza sola lo que la persona está leyendo: avisa, apaga el botón y espera que toque **Ver cómo está ahora**. El botón tarda 0,8 segundos en responder a un texto recién llegado.
4. **El collie no recibe nada escrito por terceros** sin que su persona lo deje pasar: ni la respuesta, ni el asunto.
5. **Solo proveedores de Pi.** Se admite por el tipo del proveedor (pi.), y no por una lista de los que no: otro plugin puede traer un programa con herramientas propias.
6. **Paga quien puede.** En cada pedido se comprueba que la persona pueda abrir sesiones en el lugar desde donde creó el lector, y que ahí se ofrezca ese modelo a una sesión nueva. Es la misma regla con la que Pi deja abrir una sesión: el permiso **Usar** de un proveedor es de los agentes de un lugar, y no hay uno por persona.
7. **Mirar no manda nada.** Todo lo que escribe un lector se muestra como texto, sin imágenes ni enlaces. En el chat de un collie, Pi muestra las imágenes como enlaces y las reglas de su página (CSP) rechazan las de otro sitio. Lo comprueba test/agents.browser.ts de Correo, con un servidor que cuenta las conexiones.

## Qué pasa si…

| Caso | Qué hace |
| --- | --- |
| Se actualiza, falla o se apaga con un lector trabajando | Se detiene y al volver lo dice. No repite la pregunta sola |
| Falla solo la parte de los agentes (worker.ts) | Los lectores siguen: no viven ahí. Los collies no pueden preguntar |
| Pi estaba apagado a su hora | Pregunta una vez al volver |
| El modelo no termina | 16 pedidos y 40 llamadas por pregunta, 8 minutos en total |
| Alguien pregunta de más | Cinco preguntas en espera por lector; a la vez trabajan dos lectores por persona con lo que ella pidió, y uno con lo que pidió un collie o la hora. Nadie ocupa el lugar de otro |
| Un collie pregunta sin parar | 24 preguntas y un millón de tokens por día y por lector, contando la hora diaria. Se guarda: reiniciar no da más. La pantalla lo dice, y hasta cuándo |
| Se quitó la cuenta, o Correo está apagado | Lo dice y no llama al modelo |
| Nadie mira las respuestas diarias | A las siete se apaga la hora |
| Un mail enorme, o muchas lecturas | 200.000 tokens por pregunta, sumando todos sus pedidos: cada uno vuelve a llevar lo leído. Se cuenta antes de mandar, por el largo del texto, y vale lo que dice el proveedor cuando es más. Una lectura trae solo lo que deja lugar para contestar; la línea dice cuánto leyó (`reading.ts`). Un minuto por lectura |
| Quedaron mensajes afuera, o sin el final | Lo muestra la línea, que está siempre (ver «La línea») |
| El proveedor informa un gasto imposible | Se normaliza al entrar: entero, y si no puede ser, vale la estimación propia. Una fila con una cuenta dañada vuelve a empezar esa cuenta |
| No se puede guardar el corte | El corte va en su propia tabla y primero. Si falla, el lector no lee por ahora, pero la pantalla dice que NO quedó cortado |
| Una sesión de 0.1 no se puede archivar | Reintenta sin reiniciar. Sale de la tabla de accesos, nunca de lo que diga una conversación. Mientras tanto, y con el plugin apagado o sin poder cargar, esa sesión puede usar sus herramientas: ningún plugin controla a las demás por esto |

## La línea

Cada texto de un lector va con lo que leyó para escribirlo. No juzga si alcanza: el modelo puede decir que leyó todo, y un mail puede pedírselo, así que la falta de un aviso no probaría nada.

- **Sale de lo que se entregó** (`desk.ts`), por carpeta y por filtro. Lo de esta pregunta va aparte de lo de antes en la conversación, y una lectura solo reemplaza a otra si leyó tantos, de tantos, como ella. De antes se muestran hasta doce lecturas; si hay más, dice cuántas.
- **Se fija cuando se escribe:** con lo que el modelo tenía al pedirle ese texto. Lo que pide leer en el mismo paso que la nota, o después, no cuenta para ella.
- **No se puede imitar:** en la página va fuera del texto del lector. Al collie le llega primero, y cada renglón de la nota empieza con `>`. De una conversación no se dice el asunto, que lo escribe otra persona; el nombre de una carpeta va entre comillas y sin saltos.
- **Un mensaje que no llegó no cuenta como leído.** Si Correo no puede traerlo, pone en su lugar el comienzo y un texto fijo. Se lo reconoce por ese texto, en un solo lugar (`onlyStart`). Lo correcto a futuro es que el contrato de Correo lo diga con un dato; hasta entonces, `test/mail.test.ts` falla si el texto cambia.
- **Cuenta lo que el servicio entrega.** Correo mira los 500 mensajes más nuevos de cada carpeta: lo más viejo no se lee ni se cuenta.

## Sumar un servicio

En el servidor, contribuir a ram4.agent-access.sources desde una copia de contract.server.ts:

| | |
| --- | --- |
| scopes | Las carpetas, etiquetas o canales de esa persona. Sus nombres los puede ver un collie: que no sean texto de terceros |
| describe | Uno de esos, o una conversación; nada si no es suya |
| read | Sus mensajes, todos o los no leídos |
| send (opcional) | A dónde y como quién sale, y enviarlo una vez. Sin esto, el borrador se copia, o pasa al editor del servicio si su página ofrece `onWrite` (`mail.web.ts`), como Correo: así el envío queda en manos de la persona y de un solo código |

Todo pedido lleva a la persona dueña y el servicio lo filtra por ella. Este plugin no ve ninguna clave de correo.

En la página, servir un registro propio con la forma de ram4.mail.agent-parts y dibujar ahí las piezas. Falta una línea acá, en web.tsx, que contribuya a ese registro.

## Límites

- Hasta 50 mensajes por lectura, 8.000 caracteres por mensaje y 120.000 en total; dice cuántos quedaron afuera.
- Se guardan las últimas 60 vueltas de cada lector y se muestran 20. El modelo recibe las más nuevas, hasta 24.000 caracteres.
- Un borrador por conversación y lector: el nuevo reemplaza al anterior.
