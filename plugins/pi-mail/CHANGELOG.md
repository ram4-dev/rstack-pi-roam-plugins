# Changelog

## [0.7.0]

- Desde Inbox 0.8.0 podés darle un mail o toda la conversación a un agente, y su respuesta queda acá como borrador. Correo no le manda nada a nadie, y el agente no entra a tu cuenta.

## [0.6.3]

- Con **Ordenar con IA** prendido en Inbox 0.6.0, le pasa lo que no leíste desde ese momento, sin lo que cada mail cita ni su firma. Apagado, nada cambia.
- Guarda aparte, en su copia local, las palabras propias de cada mail nuevo y si Gmail comprobó quién lo manda.

## [0.6.2]

- **Listo** también marca el mail como leído, acá y en el servidor. **Deshacer** lo vuelve a no leído.
- Con Inbox encendido, los borradores de un agente se ven ahí y ya no ponen un «!» en la barra.

## [0.6.1]

- En Inbox, tocar de nuevo un mail que ya estaba abierto lo marca como leído, y también lo que llegó mientras lo mirabas.

## [0.6.0]

- **Correo contesta y envía:** responder, responder a todos, reenviar y escribir uno nuevo, con Cc, Cco, adjuntos, negrita, cursiva y listas. Sale desde la dirección que recibió. También desde Inbox.
- **Solo sale si tocás Enviar.** Hay 10 segundos para deshacer. Ningún agente ni otro plugin puede pedirlo.
- **Una sola vez.** Si algo se corta y no se sabe si salió, lo dice y no lo repite solo.
- Los borradores se guardan solos y siguen en cualquier equipo.
- El borrador de un lector pasa al editor de Correo, con [Agent access](../pi-agent-access/README.md) 0.2.1.
- **No hay que volver a conectar las cuentas.** Se puede volver a 0.5.3: los borradores quedan guardados y reaparecen al actualizar otra vez.
- **Desde un alias o tu dominio, la primera vez pregunta.** Gmail cambia por la principal los que no están en «Enviar correo como». Si pasa, te avisa y no lo vuelve a elegir.

## [0.5.3]

- **Necesitan tu atención** reemplaza a **Te esperan**. Es lo importante que todavía no abriste, aunque no pida respuesta: lo que Gmail marca como importante, lo que te escribe una persona y lo que responde a un mail tuyo. Sale al abrirlo, en Pi o en cualquier otra app. Si lo marcás como no leído, vuelve.
- Los avisos y boletines que Gmail marca como importantes también entran.
- Cada fila dice el motivo. **Listo** (✓) la saca sin abrirla.
- **Avisarme de este remitente: Siempre o Nunca,** en cada mail y después de **Listo**. Se deshace tocándolo otra vez.
- **Primer contacto** también sale al abrirlo.
- El punto de lo no leído es azul; el rojo queda para lo que necesita tu atención.
- Al actualizar entra lo de los últimos 7 días. Se puede volver a 0.5.1, 0.5.0 o 0.4.1.
- `npm run medir` cuenta por motivo, en 2, 7 y 30 días.

## [0.5.2]

- En Inbox, cada mail muestra sus adjuntos, si está destacado, sus etiquetas y a qué dirección llegó, y se marca como leído o no leído desde la fila.
- En Inbox, marcar un mail como no leído ya no dice «Esto ya no está».

## [0.5.1]

- **Te esperan es más estricto.** Cuenta quien ya recibió un mail tuyo, quien te contesta y quien parece una persona. Un servicio que no dice en ningún lado que lo es ya no suma por eso solo.
- **Primer contacto:** cuando no es seguro que te escriba una persona, su fila lo dice y no suma. Están plegados al pie de **Te esperan**, con su cantidad.
- **Este remitente nunca espera respuesta:** se ofrece después de tocar ✓. Se deshace desde cualquiera de sus mails.
- Se actualiza sin volver a conectar ni a bajar el correo, y se puede volver a 0.5.0 o a 0.4.1.
- `npm run medir` cuenta, en una copia del correo, cuántas conversaciones te esperan y por qué. Solo números.

## [0.5.0]

- **Te esperan:** los mails que te escribió una persona, a vos, y todavía no contestaste. Tienen su filtro, junto a **Sin leer**, y el número de la barra cuenta esos y no los sin leer. Los avisos, los boletines y lo que te llega en copia se ven igual, pero no suman.
- **No espera respuesta** (✓) saca uno, hasta que escriban de nuevo.
- **Se suma a [Inbox](../pi-inbox/README.md):** con Inbox encendido, Correo se ve ahí y deja su entrada de la barra. Vuelve si una cuenta te necesita o si te espera un borrador de un agente.
- **Se actualiza sin volver a conectar ni a bajar el correo,** y se puede volver a 0.4.1. Lo que falta saber de los mails que ya estaban se pide de a poco.
- Un disco lleno o que falla un momento ya no hace que la copia se baje de nuevo.

## [0.4.1]

- La entrada de la barra aparece con la barra al volver a abrir Pi, con lo último sin leer, y se pone al día sola. Antes esperaba dos respuestas del servidor.

## [0.4.0]

- Con [Agent access](../pi-agent-access/README.md) instalado, una conversación se le puede pasar a un agente que solo la lee y deja borradores. **Agentes**, junto a la rueda, muestra qué leen y qué te espera. Sin ese plugin no cambia nada, y ningún agente llega al correo.

## [0.3.2]

- Los mails sin leer son más tranquilos: en oscuro, su fondo es un poco más oscuro, y lo que acompaña al nombre y al asunto, un poco más gris.

## [0.3.1]

- En los mails sin leer se lee todo bien, también la dirección, las etiquetas y la hora, en claro y en oscuro.
- Con la paleta RAM4, el puntito de lo no leído y el contador de la barra son rojos.

## [0.3.0]

- Lo que no leíste tiene toda la fila de otro color, no solo el puntito.
- Los mails se ven como los armó quien los manda: con sus estilos, sus fondos, sus botones y sus columnas. Antes se borraban, y cada enlace llevaba su sitio entre paréntesis. En el celular, uno más ancho que la pantalla se achica entero.
- Las imágenes aparecen solas al abrir el mail. Las baja Pi, no tu navegador: quien lo mandó puede saber que se abrió y ve la dirección de internet desde donde corre Pi, que en una casa es la de la casa. No ve el equipo ni el navegador con que lo leés. Las de un píxel, que solo sirven para avisar que lo abriste, no se piden. En Spam siguen esperando a que toques **Mostrar imágenes**.
- También se ven las imágenes que vienen adentro del mail nombradas de otra forma, y los fondos.
- En un mail de solo texto, las direcciones web se pueden tocar.
- Carpetas, etiquetas y direcciones se eligen en una lista propia, con ícono y grupos, en lugar de la del navegador. No llevan flechita: cambian de fondo al acercarte.
- Desde la lista se archiva y se borra: al acercarte a una fila, los dos botones aparecen donde estaba la hora. Se puede deshacer.
- Sin líneas entre filas. Los íconos dicen qué hacen y con qué tecla.
- Mientras llega el correo hay una barra de píxeles, y siluetas donde van a ir las filas.

## [0.2.0]

- Gmail se conecta con una contraseña de aplicación, en tres pasos y con el enlace directo. La app propia de Google queda plegada, para quien ya tiene una. Las cuentas conectadas siguen igual.
- iCloud: a la contraseña pegada se le quita lo que no se ve y se le arreglan los guiones. Se prueba la dirección completa también cuando a la corta le cortan la conexión.
- Antes de enviar una contraseña que no tiene forma de ser para apps, avisa.
- Distingue contraseña rechazada, demasiados intentos y servicio no disponible: antes todo decía que la contraseña fue rechazada.
- «Detalles» en cada error, con un código seguro para copiar.

## [0.1.1]

- Viene apagado: se enciende en Plugins. Al apagarlo, las cuentas conectadas quedan guardadas y dejan de leerse.

## [0.1.0]

- Leer: conectar y quitar cuentas de Gmail e iCloud, bandeja unificada y por cuenta, conversaciones, búsqueda, adjuntos y no leídos en la barra.
- Archivar, mover a la papelera, marcar, destacar, etiquetar y mover, con deshacer.
- Cada conversación dice a qué dirección llegó.

## [0.0.1]

- Prototipo con datos inventados.
