# Inbox

Una sola lista con todos tus avisos: tu correo, tus chats de WhatsApp, lo que te piden tus agentes y lo que avisan los demás plugins. Cada persona ve solo lo suyo.

**Viene apagado.** Para usarlo, encendé **Inbox** en Plugins.

## Uso

- **En la barra:** una entrada, **Inbox**. El número rojo son las conversaciones que necesitan tu atención. Correo, WhatsApp y la bandeja de Pi dejan de mostrar la suya.
- **La lista:** todo junto. Arriba, lo que necesita tu atención; debajo, el resto, de lo más nuevo a lo más viejo. Cada fila dice de qué servicio y cuenta es.
- **Listo:** saca una fila de atención con un toque, y se deshace. **Marcar todo como listo** las saca a todas, después de confirmar.
- **Más opciones:** mantené apretada una fila o deslizala a la izquierda; con el mouse, botón derecho.
- **Cómo se lee:** lo no leído tiene fondo, un punto y negrita; lo leído queda en gris; lo abierto, con un borde. Lo que necesita tu atención resalta más que todo, con el punto rojo y el motivo.
- **Filtrar:** el botón junto a la búsqueda. Mientras hay un filtro, la lista lo dice y ofrece **Ver todo**. Al volver a entrar no queda ninguno.
- **Buscar:** en todos los servicios a la vez.
- **Abrir:** al lado, en una pestaña, y la lista se angosta. La flecha junto a **Inbox** la devuelve a todo el ancho; en el celular, a pantalla completa. Mirar un chat no avisa que lo leíste.
- **Un mail** se abre como en Correo: queda leído, con sus imágenes y sus enlaces. Si tu versión de Correo todavía no envía, lo dice al pie.
- **Contestar:** ahí mismo. En un chat, al pie dice por dónde sale, desde qué cuenta y para quién; en un mail lo dice su editor. A un agente se le contesta con el formulario de Pi.
- **Primer contacto:** quien te escribe por correo por primera vez y quizá no es una persona. No suma; está plegado al pie de **Necesitan tu atención**.
- **Al acercar el mouse a una fila:** leído o no leído, silenciar, archivar y borrar, según el servicio. Se deshacen por unos segundos. Después de **Listo** en un mail podés elegir **Siempre** o **Nunca de este remitente**.
- **Teclas:** `a` pide a un agente, `/` busca, `j` y `k` recorren la lista, `Enter` abre. En un mail: `e` archiva, `#` borra, `u` lo marca como leído o no leído; abierto, `s` lo destaca.

**Qué necesita tu atención:** un mail importante, [hasta que lo abrís](../pi-mail/README.md#qué-necesita-tu-atención); un [chat](../pi-whatsapp/README.md#uso), hasta que lo mirás; el pedido de un agente, hasta que contestás o lo pasás a **Listo**. Un pedido en **Listo** queda en la lista como **Sin contestar**. Si la sesión se archiva o el pedido vence, sale solo.

## Qué avisa cada uno

| De | Qué entra |
| --- | --- |
| Correo y WhatsApp | Todo; arriba, lo que necesita tu atención |
| Agentes | Sus preguntas y permisos |
| Sesiones | Las que fallaron, y las que te contestaron y no leíste |
| Collies | El collie que falló. Una sesión de su rebaño, solo si falló y el collie no la miró en media hora. Que un collie contestó se ve sin leer, pero no suma: también contesta a su rebaño y a sus automatizaciones |
| Automatizaciones | La que falló, se pausó sola o espera lugar, y los avisos que pediste |
| Límites | Cuando uno pasa el 90 %, una vez por renovación |
| Pull requests | Las tuyas abiertas con checks caídos, cambios pedidos o conflictos, y las que esperan tu revisión. Las que abrió el rebaño de un collie, solo si llevan más de un día trabadas |
| Borradores de agentes | Cada borrador y cada respuesta de un lector |

- **Repetido:** tres o más avisos del mismo remitente se ven como uno; tocalo para ver cada uno.
- **Lo mismo dicho dos veces** aparece una vez: la pregunta de una sesión gana a que haya contestado.

## Pedir a un agente

En cada aviso, menos en lo que te pregunta un agente: al acercar el mouse, en el menú de la fila, o arriba con el aviso abierto.

1. **Qué querés:** una sugerencia, tus palabras o las dos.
2. **Quién lo hace:** una sesión nueva, un collie o una sesión que ya está. Recuerda lo último que elegiste para ese tipo de aviso. Una sesión nueva empieza donde siempre; con Balancer, él elige la máquina.
3. **Lo que recibe:** a la vista antes de mandar. De un mail o un chat va el último mensaje, o la conversación si lo pedís; de una pull request, el motivo y el enlace; de algo que falló, el error y el enlace. Los adjuntos no van.

- **Quién lo tiene:** el aviso lo dice y sale de atención. Vuelve cuando el agente contesta, falla o se frena. **Listo** lo cierra.
- **Un borrador:** con **Preparame una respuesta**, tocá **Usar como borrador** y queda en la caja de siempre. Sale solo si lo mandás vos.
- **Solo vos podés pedirlo.** El agente recibe una copia de lo que viste, marcada como texto de otra persona. Por esto no entra a tu cuenta ni a tu Inbox. Es un agente como cualquier otro: puede hacer lo que esa sesión ya podía.
- **Si parece traer una clave** o un código, lo avisa antes. No lo frena.
- **Qué se guarda:** quién lo tiene, de quién era el aviso y su asunto. Lo que mandaste queda en la conversación de esa sesión. Una sesión nueva es privada si podés hacerla así; un collie o una sesión que ya está la lee quien la pueda ver.

## Ordenar con IA

Apagado hasta que lo prendas, con el botón de la estrella al lado de los filtros. Antes de prenderlo dice qué se manda y a quién.

| | |
| --- | --- |
| Qué sale | De cada mensaje nuevo sin leer: remitente (en un mail, nombre y dominio), asunto y primeras palabras, hasta 240 letras. Una sola vez |
| Qué va tapado siempre | Todo número (`#`), enlace, dirección de correo y @usuario, también en el asunto y en el nombre. Solo salen palabras comunes; lo que no parece una palabra también se tapa |
| Qué no se manda | Un mensaje que habla de códigos, claves, ingresar, verificar o recuperar, o que responde a otro que habla de eso. Un número dictado con palabras, una palabra suelta que no es de uso común, o uno en otro alfabeto. Un mail donde algo parece una cita y no se sabe dónde empieza |
| Qué no sale nunca | Adjuntos, contactos, ubicaciones, lo citado de un mail, el nombre del grupo, los chats silenciados o archivados, y lo que llegó antes de prenderlo o mientras el plugin no estaba |
| A quién | Al modelo que elijas entre los proveedores de tu Pi. El panel muestra la dirección exacta; si cambia o manda a otra, no se manda nada |
| Tope por día | 300 mensajes y 3 centavos de dólar; de una sola conversación, 60 |

**Qué no garantiza.** Un secreto puede salir si está escrito de una forma que no reconoce, aunque el mensaje lo anuncie. También una firma o un domicilio. Lo demás del mensaje sale como está escrito: si alguien cuenta algo privado en sus primeras palabras, sale. De un mail se quitan las firmas más comunes, no todas.

**Lo que cuesta taparlo.** Lo que no se manda sigue con las reglas de siempre. Suele ser un aviso de acceso o un código, y a veces algo importante.

- **Primero las reglas:** los remitentes en **Siempre** o **Nunca** y las reacciones como «jaja» u «ok» no se mandan. **Siempre** y **Nunca** ganan también sobre lo ya ordenado.
- **Espera 20 segundos** antes de mirar uno nuevo, por si el siguiente dice de qué se trataba.
- **Justo antes de mandar** se vuelve a mirar: si lo leíste, lo silenciaste o lo archivaste, no sale.
- **Vos ganás:** **Es importante** y **No es importante** (mantené apretada la fila, o botón derecho) corrigen y se recuerdan para ese remitente y ese tipo de mensaje.
- **Un aviso urgente de un desconocido** (algo que falla, vence, se debe o te piden) se muestra con «fijate que sea real». En WhatsApp, desconocido es un número que no guardaste. «Aviso de seguridad» a secas, solo si Gmail comprobó quién lo manda y ya te escribía hace tiempo.
- **Si falla,** tarda o no hay saldo, siguen las reglas de siempre y lo dice una vez, arriba de la lista.
- **Se puede equivocar.** Lo que saca de atención sigue en la lista, sin leer y con el motivo.
- **Qué se guarda:** una palabra por mensaje («pregunta», «charla»), un mes. Ni el texto ni quién lo mandó.

**Con qué proveedor.** Con cualquiera de los que Pi trae, también uno compatible (Compatible endpoint). Usa el que ya está cargado en Ajustes, Modelos, sin pedirte la clave.

**Quién pregunta.** Una sesión propia de Inbox, que se crea al prenderlo y se borra al apagarlo. No tiene herramientas ni conversación: cada mensaje va solo y no queda escrito ahí. No aparece en la barra, en Inbox ni en los conteos de sesiones. Solo pueden encontrarla el dueño y quien sea Admin de todo el Pi, por ejemplo al elegir a mano una sesión en GitHub PRs o en Automatizaciones.

**Si Pi se actualiza en ese momento,** el mensaje que ya salió no se manda otra vez: sigue con las reglas de siempre. Si lo que se actualiza es Inbox, los que todavía esperaban su turno quedan igual, sin salir. Los que llegan después se ordenan como siempre.

La sesión ocupa unos 110 a 140 MB de memoria mientras trabaja y se apaga sola a los 5 minutos sin mensajes.

**Si Pi no sabe el precio** del modelo, cuenta uno alto (0,35 dólares por millón de entrada). El tope de 3 centavos puede llegar entonces antes que el de 300 mensajes.

## Lo que piden los agentes no se pierde

Sigue estando en la bandeja de Pi: acá solo se muestra. El botón de Pi se oculta mientras Inbox puede mostrar **todos** los pedidos. Si algo falla, vuelve solo. Los ya contestados están ahí: **Agentes** → **La bandeja de Pi**, o Cmd+K.

En el menú del celular compartido con Radius, la bandeja de Pi se ve siempre.

## Si algo falla

| Dice | Qué hacer |
| --- | --- |
| Correo o WhatsApp te necesita | **Abrir**. Mientras tanto vuelve a su entrada de la barra |
| WhatsApp no tiene conexión | Nada: se ve lo que ya estaba, y vuelve a intentar |
| Lo que piden tus agentes no se pudo leer acá | Abrí la bandeja de Pi |

## Qué se guarda

Qué avisos pasaste a **Listo**, por su identificador, en tus preferencias. Ningún mensaje, ni lo que buscás. Los agentes no tienen ninguna herramienta de Inbox.

**Si lo apagás,** todo vuelve a como estaba, sin recargar.

## Instalar

```sh
pi-roam plugin install ./pi-inbox
```

Necesita Correo 0.5.0 (0.6.2 para que **Listo** también lo marque como leído) y WhatsApp 0.2.1 o posteriores. Si falta uno, muestra los demás; uno más viejo sigue en su propia entrada, y la lista lo dice.

## Desarrollo

```sh
npm install --ignore-scripts
npm run check
npm test
CHROMIUM_BIN=/ruta/a/chromium npm run test:browser   # necesita también las dependencias de pi-whatsapp y de pi-mail
```

Cómo está hecho, y cómo sumar un servicio: [DESIGN.md](DESIGN.md).
