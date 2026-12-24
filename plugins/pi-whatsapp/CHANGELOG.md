# Changelog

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
