# Changelog

## [0.4.0]

- Desde Inbox 0.8.0 podés darle un mensaje o el chat a un agente, y su respuesta queda escrita en la caja del chat para que la mandes vos.

## [0.3.1]

- Con **Ordenar con IA** prendido en Inbox 0.6.0, le pasa lo que no leíste desde ese momento, menos los chats silenciados o archivados. Apagado, nada cambia.

## [0.3.0]

- **Mirar un chat lo saca de Te esperan,** en Pi o en el teléfono, aunque no contestes. Vuelve si escriben de nuevo o si lo marcás como no leído en el teléfono. En Pi sigue sin avisarle a nadie que lo leíste.
- En Inbox, un chat que ya miraste se ve leído, y se puede marcar como no leído. Eso queda solo en Pi.

## [0.2.2]

- La entrada de la barra aparece con la barra al volver a abrir Pi, con los que te esperaban, y se pone al día sola. Antes esperaba dos respuestas del servidor.

## [0.2.1]

- Cuando Inbox muestra los chats, WhatsApp tampoco aparece entre las cosas de la barra.

## [0.2.0]

- **Mirar un chat ya no avisa que lo leíste.** Arriba dice que todavía no se sabe. Se avisa al contestar o con **Marcar como leído**.
- **Te esperan:** los chats donde la última palabra no es tuya y los grupos que te nombraron, con su filtro. El número de la barra cuenta esos, y no los sin leer. **No espera respuesta** saca uno, hasta que escriban de nuevo.
- **Archivar y silenciar,** también en el teléfono; lo que cambies ahí se ve acá.
- **Se actualiza sin volver a vincular,** y se puede volver a 0.1.2. Si algo falla en el medio, todo sigue como estaba.
- Un error al leer el disco, o una copia hecha por una versión posterior, ya no borra las claves del dispositivo.
- Otra bandeja puede mostrar estos chats (`source.web.ts`).

## [0.1.2]

- **Vincular con un código funciona:** WhatsApp rechazaba todos los pedidos por el nombre con que se presentaba el plugin.
- El código dura lo que WhatsApp lo acepta, unos tres minutos: se ve cuánto queda, se copia con un botón y se puede pedir otro. Ya no muere cuando vencen los QR, ni por un corte breve, ni al recargar la página.
- El número se muestra completo antes de pedirlo. En Argentina agrega el 9 y saca el 0 y el 15; en México agrega el 1. Donde una cuenta puede estar escrita de dos formas, se puede probar la otra.
- En el celular, el código es la primera opción, con los pasos de Android y de iPhone.
- Cada falla dice lo suyo: rechazo, demasiados intentos, corte, demora o una cuenta que pide llave de acceso. **Detalles** tiene un código para copiar, sin tu número.

## [0.1.1]

- Actualiza `ws`, la conexión con WhatsApp, a 8.23.4: corrige dos fallas con las que un servidor malicioso podía trabar Pi.

## [0.1.0]

- Tu WhatsApp en la barra: chats, grupos, búsqueda, fotos, audios y documentos, y responder con texto.
- Se vincula con un QR o con un código, como un dispositivo más.
- IA: resume un chat, propone una respuesta, contesta preguntas y dice qué tenés pendiente. No envía nada.
