# Changelog

## [0.8.0]

- **Pedir a un agente** en cada aviso que no sea la pregunta de uno: un mail, un chat, una pull request, un límite o algo que falló. Está en la fila, en su menú y arriba de lo abierto. Tecla `a`.
- Elegís qué querés, con sugerencias según el aviso, y quién lo hace: una sesión nueva, un collie o una sesión. Recuerda lo último que elegiste. Antes de mandar ves todo lo que recibe.
- El aviso dice quién lo tiene y sale de **Necesitan tu atención**. Vuelve cuando el agente contesta o falla, y la respuesta se lee ahí mismo.
- **Preparame una respuesta** vuelve como borrador: lo mirás y lo mandás vos. Necesita Correo 0.7.0 y WhatsApp 0.4.0.

## [0.7.0]

- **Ordenar con IA con cualquier proveedor de tu Pi,** también uno compatible, como nan. Usa el que ya cargaste: no hay que volver a poner la clave.
- La clave ya no se pide desde Inbox. Pregunta una sesión propia, sin herramientas, donde no se escribe ningún mensaje. No aparece en la barra ni en Inbox, y se borra al apagarlo.
- A un modelo que piensa antes de contestar se le pide que no lo haga: gasta menos y contesta enseguida.

## [0.6.0]

- **Ordenar con IA,** apagado hasta que lo prendas. Un modelo de tu Pi dice qué mensaje nuevo de Correo y WhatsApp te necesita: algo que se rompió, que vence hoy, o alguien que te pide algo. Lo que es charla o publicidad deja de sumar. Necesita Correo 0.6.3 y WhatsApp 0.3.1.
- **Qué sale:** el remitente, el asunto y las primeras palabras (240 letras como mucho) de cada mensaje nuevo, una sola vez, con todo número, enlace y dirección tapado. Lo que habla de códigos o claves no se manda. Antes de prenderlo dice quién lo recibe.
- **Tiene tope:** 300 mensajes y 3 centavos de dólar por día. Al llegar, o si la IA falla, siguen las reglas de siempre.
- **Se corrige:** **Es importante** y **No es importante**, en el menú de cada fila, ganan y se recuerdan para ese remitente. **Siempre** y **Nunca** no se consultan con la IA.
- Se apaga con un toque, desde la línea que avisa que está prendido.
- Al abrir, la pregunta de una sesión ya no aparece un instante como «Te contestó» antes de mostrarse.

## [0.5.0]

- **Pull requests que te necesitan,** con GitHub PRs 0.8.0: te pidieron una revisión, pidieron cambios, hay conflictos o fallaron los checks. Una fila por pull request, que se abre ahí mismo. **Listo** la saca hasta que le pase algo nuevo.
- Un límite o un borrador abierto ya no dice al pie que tu respuesta sale por ahí.

## [0.4.0]

- **Todo en la misma lista:** además del correo, los chats y las preguntas de tus agentes, las sesiones que fallaron o te contestaron y no leíste, los avisos de tus collies y de las automatizaciones, los límites por agotarse y los borradores que te dejan los agentes. Cada plugin da lo suyo; si uno no está, no se nota.
- **Una sola fila por cosa:** una sesión que te pregunta y además contestó aparece una vez.
- **Lo repetido se agrupa:** tres o más avisos del mismo remitente se ven como uno, que se abre con un toque.
- Tocar un aviso lleva al lugar exacto y lo saca de atención.
- **Listo** en un mail también lo marca como leído, con Correo 0.6.2. **Deshacer** lo vuelve a no leído.

## [0.3.0]

- **Listo, siempre a la vista:** cada fila que necesita tu atención tiene su botón, también en el celular. Un toque y sale, en Correo, WhatsApp y Agentes, con **Deshacer**.
- **Marcar todo como listo,** con confirmación.
- **Mantener apretada una fila,** deslizarla a la izquierda o el botón derecho del mouse muestran todo lo que se puede hacer, con palabras: leído, no leído, archivar y lo demás.
- **Un pedido de un agente en Listo** sale de atención y sigue en la lista, como **Sin contestar**. No se le contesta nada.
- **Una sola lista al abrir:** arriba lo que necesita tu atención, y debajo el resto por hora. Ya no abre con el último filtro. Los filtros están detrás de un botón, se ve cuando hay uno puesto y se quitan con un toque o al salir.
- El número de la barra, el de la lista y las filas dicen siempre lo mismo.
- Volver a tocar un mail que ya estaba abierto en otra pestaña lo saca de atención. Antes quedaba pegado.

## [0.2.4]

- Con un Correo que envía, ya no dice al pie de un mail para quién sale: lo dice su editor, y puede ser otro.
- Las teclas no actúan mientras escribís en ese editor.

## [0.2.3]

- **Necesitan tu atención** es el nuevo nombre de «Te esperan». Esas filas son las que más resaltan, con el punto rojo y el motivo. Nada más es rojo en la lista.
- **Un mail necesita tu atención** si es importante y no lo abriste, con Correo 0.5.3. Los chats y los pedidos de tus agentes siguen con su regla.
- El ✓ se llama **Listo**. Después se puede elegir **Siempre** o **Nunca de este remitente**, y deshacerlo.

## [0.2.2]

- **Lo no leído se ve de un vistazo,** como en Correo: fondo propio, un punto, y el nombre, el asunto y la hora en negrita. Lo leído queda sin fondo y más gris. Lo abierto tiene un borde.
- **Te espera** es una etiqueta roja, aparte de leído o no leído. Nada más es rojo en la lista.
- **La lista usa todo el ancho,** en un renglón por conversación, hasta que abrís algo. La flecha junto a **Inbox** vuelve a ella y conserva las pestañas. En el celular, dos renglones.
- **Vuelve lo que Correo ya mostraba** en cada fila: adjuntos, destacado, etiquetas, cuántos mails tiene y a qué dirección llegó. Necesita Correo 0.5.2.
- **Marcar como leído o no leído** desde la fila, y las teclas de Correo: `e`, `#`, `u` y `s`.
- Al archivar o borrar un mail abierto se cierra su pestaña, y se puede deshacer. Antes quedaba una pestaña vacía.

## [0.2.1]

- **Primer contacto,** con Correo 0.5.1: quien te escribe por primera vez y quizá no es una persona no suma. Está plegado al pie de **Te esperan**.
- Después de tocar ✓ en un mail se puede decir que ese remitente nunca espera respuesta, y deshacerlo.

## [0.2.0]

- **Correo está en la lista,** con sus cuentas: se lee, se archiva y se busca junto con lo demás. Necesita Correo 0.5.0. Todavía no envía: la lista lo dice.
- Un servicio sin cuentas se dice en una línea, y no como un problema.

## [0.1.0]

- Una sola lista con tus chats de WhatsApp y lo que te piden tus agentes, con un número: lo que te espera.
- Filtros, búsqueda en todo, abrir y contestar ahí mismo. Recuerda el último filtro.
- Correo todavía no está: sigue en su entrada, y la lista lo dice.
