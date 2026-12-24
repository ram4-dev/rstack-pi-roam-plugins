# WhatsApp en Pi: diseño

El uso está en el [README](README.md). Sigue el molde de [Mail](../pi-mail/DESIGN.md).

| Parte | Archivo |
| --- | --- |
| Conexión con WhatsApp, y todo lo que se envía | `line.ts` |
| Copia local (SQLite) y archivos | `copy.ts` |
| Lo que 0.2.0 le suma a la copia, y cómo | `shape.ts` |
| Lo que toma otra bandeja | `source.web.ts` |
| Claves del dispositivo, cifradas | `keys.ts` |
| Qué dice cada mensaje | `words.ts` |
| De quién es cada línea | `hub.ts` |
| IA | `ai.ts` |
| Contrato, permisos y rutas | `contract.ts`, `server.ts` |

## Privacidad

- Una línea no es una cosa de Pi: no aparece en listas, búsquedas ni herramientas de agentes. Los dos permisos son «solo personas».
- Todo pedido se resuelve por la persona que llama, también los archivos. Otra persona con rol Admin no ve nada.
- La página avisa «hay algo nuevo» con un número, sin decir qué.
- Baileys corre sin registro: el suyo nombra personas y mensajes.

## Claves

Cambian con cada mensaje, demasiado para la bóveda. Van en la base de la copia, cada una con AES-256-GCM y atada a su lugar. La clave que las abre está en `Secrets`. Si no se puede leer, no se borra nada: se dice y se vuelve a probar.

## Cambiar la copia sin perder el vínculo

Las claves viven en el mismo archivo que los chats: perderlo es vincular de nuevo. Y 0.1.2 **borra** un archivo cuya versión no conoce. Por eso 0.2.0:

- **No toca nada de lo que había.** Lo nuevo va en dos tablas al lado (`wait`, `mark`), y la versión del archivo sigue en 1. 0.1.2 lo abre como si nada.
- **Copia antes las claves**, selladas igual, a `<id>.keys`. Se borra cuando la conexión vuelve: unas claves viejas no sirven para mucho más.
- **Todo o nada**, en una transacción. Si no se puede (sin lugar, disco que falla), las tablas se hacen en memoria: anda igual, y se reintenta al próximo arranque.
- **Un archivo dañado** en el medio se rehace con esas claves: se pierden los chats, no el vínculo.
- **Al volver de 0.1.2**, que no sabe de esas tablas, se repasa lo que quedó sin leer y sus menciones.

`test/upgrade.test.ts` parte de una copia hecha por el 0.1.2 publicado y la corta en cada paso con `SIGKILL`, sin lugar, con un disco que deja de escribir y con el archivo dañado; en cada caso la abren las dos versiones. `test/upgrade.browser.ts` actualiza un Pi con una página y una sesión abiertas, y vuelve.

**Una versión futura tiene que hacer lo mismo:** sumar al lado y no cambiar `user_version`.

## Te esperan

La regla es una consulta (`WAITS`, `copy.ts`), sin IA. Lo que ya estaba leído al actualizar o al vincular no cuenta. Un grupo ocupa el lugar del primer mensaje sin leer, y sube de nuevo si te nombra. `@todos` no cuenta como nombrarte.

## Para otra bandeja

`source.web.ts` es todo el trato: filas, filtros, un chat para leer y contestar, y las acciones. Importa solo de Pi, y quien lo usa se queda con una copia. Con `instead`, WhatsApp saca su entrada de la barra mientras la otra esté a la vista. Pregunta como quien mira la página: no hay un camino nuevo hacia los chats.

El contrato del escritorio está en su versión 2, que solo suma. La 1 se sigue aceptando: una página abierta con 0.1.2 no se queda esperando.

## Enviar

- El único camino es `send`, un método de personas. La IA y los agentes no llegan a él.
- Sin confirmación en 45 s se dice que no es seguro. **No hay reintento:** podría llegar dos veces.
- Mostrar un chat no avisa nada. Se avisa cuando la persona lo dice, o después de que salió su respuesta.
- Archivar y silenciar cambian acá recién cuando WhatsApp lo aceptó.

## Reconectar

Espera creciente, de 1 segundo a 5 minutos. Se detiene, sin insistir, si el teléfono la desvinculó, si otro usa el mismo vínculo o si WhatsApp la rechaza. Si pide otra versión, prueba una sola vez con la que usa su página.

## Vincular con un código

- **Cómo se presenta.** WhatsApp contesta 400 a un pedido hecho como `Desktop (Mac OS)`, que es lo que manda Baileys 7.3.0, y acepta `Chrome (Mac OS)`. Se vio contra WhatsApp el 24/12/2026, con números que no son de nadie. `scripts/vendor.mjs` cambia solo ese pedido; el dispositivo se registra igual como Desktop.
- **Cuánto dura.** WhatsApp Web muestra cada código tres minutos, y WhatsApp cerró una conexión sin vincular a los 210 s. Acá vence a los tres y se escucha medio minuto más. Con un código pedido, los QR no cortan la espera.
- **Un corte** vuelve con las mismas claves y el mismo código, como lo prevé Baileys. WhatsApp Web, en cambio, pide otro: si el teléfono lo rechaza, hay un botón.
- **Un intento fallido** borra sus claves: el siguiente empieza limpio.
- **Detalles** lleva la etapa, el código de cierre y la respuesta de WhatsApp si es una conocida. Nunca el número, el código ni un texto del servidor.

## Una persona, dos números

WhatsApp nombra a cada uno por su teléfono o por un número propio (`@lid`). Acá vale el teléfono apenas se conoce, y los dos chats se juntan. Una edición vale solo si viene de quien escribió el mensaje.

## IA

- Una pregunta suelta a un modelo, **sin herramientas**: lo peor que puede hacer un mensaje malicioso es torcer un texto que la persona lee antes de usar.
- Los chats van marcados como material de otros, y esas marcas no se pueden falsificar desde un mensaje.
- El modelo tiene que ser uno que una sesión nueva pueda usar en ese espacio. El plugin le pide al proveedor el acceso para ese pedido (`authorize`) **desde el servidor**. Pi lo prevé para sus agentes; acá lo usa el código del plugin por un clic de la persona. No se guarda ni sale del servidor.
- Los errores del proveedor se reducen a una palabra: podrían repetir una clave.

## Biblioteca

`vendor/whatsapp-libs.cjs` es Baileys y un generador de QR, en las versiones que fija `package-lock.json`, también las indirectas, con su WebAssembly adentro. Con las mismas versiones sale el mismo archivo: `npm run vendor:check` lo comprueba. Pesa 7 MB y suma unos 63 MB de memoria al cargar (medido en Node 26, Linux x86_64).

## Medido

20.000 mensajes inventados en 300 chats, en un servidor x86_64: 1,9 s en escribirse, 67 ms la mayor pausa de Pi y 9 MB en disco. La lista tarda 3 ms y una búsqueda, 16 ms.

Con 50.000 mensajes en 400 chats, 289 de ellos esperando (`npm run bench`):

| | 0.1.2 | 0.2.0 |
| --- | --- | --- |
| Lista, 50 filas | 2,3 ms | 3,1 ms |
| Solo los que te esperan | | 4,0 ms |
| Buscar | 9,5 ms | 11,6 ms |
| Número de la barra | menos de 0,1 ms | 1,2 ms |

**Falta:** una primera sincronización con un teléfono real, que además descarga y descifra, y su costo en la notebook.
