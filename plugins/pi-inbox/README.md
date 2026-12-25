# Inbox

Una sola lista con lo que necesita tu atención: tu correo, tus chats de WhatsApp y lo que te piden tus agentes. Cada persona ve solo lo suyo.

**Viene apagado.** Para usarlo, encendé **Inbox** en Plugins.

## Uso

- **En la barra:** una entrada, **Inbox**. El número rojo son las conversaciones que necesitan tu atención. Correo, WhatsApp y la bandeja de Pi dejan de mostrar la suya.
- **La lista:** una fila por conversación, de la más nueva a la más vieja, con su servicio y su cuenta. Un grupo sube una vez, no con cada mensaje.
- **Cómo se lee:** lo no leído tiene fondo, un punto y negrita; lo leído queda en gris; lo abierto, con un borde. Lo que necesita tu atención resalta más que todo, con el punto rojo y el motivo.
- **Filtros:** Todo, Necesitan tu atención o Sin leer, y por servicio. La próxima vez está el último que usaste, en cualquier equipo.
- **Buscar:** en todos los servicios a la vez.
- **Abrir:** al lado, en una pestaña, y la lista se angosta. La flecha junto a **Inbox** la devuelve a todo el ancho; en el celular, a pantalla completa. Mirar un chat no avisa que lo leíste.
- **Un mail** se abre como en Correo: queda leído, con sus imágenes y sus enlaces. Si tu versión de Correo todavía no envía, lo dice al pie.
- **Contestar:** ahí mismo. En un chat, al pie dice por dónde sale, desde qué cuenta y para quién; en un mail lo dice su editor. A un agente se le contesta con el formulario de Pi.
- **Primer contacto:** quien te escribe por correo por primera vez y quizá no es una persona. No suma; está plegado al pie de **Necesitan tu atención**.
- **Al acercarte a una fila:** listo, leído o no leído, silenciar, archivar y borrar, según el servicio. Se deshacen por unos segundos. Después de **Listo** en un mail podés elegir **Siempre** o **Nunca de este remitente**.
- **Teclas:** `/` busca, `j` y `k` recorren la lista, `Enter` abre. En un mail: `e` archiva, `#` borra, `u` lo marca como leído o no leído; abierto, `s` lo destaca.

**Qué necesita tu atención:** un mail importante, [hasta que lo abrís](../pi-mail/README.md#qué-necesita-tu-atención); un [chat](../pi-whatsapp/README.md#uso) o un pedido de un agente, hasta que contestás.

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

El último filtro, en tus preferencias. Ningún mensaje, ni lo que buscás. Los agentes no tienen ninguna herramienta de Inbox.

**Si lo apagás,** todo vuelve a como estaba, sin recargar.

## Instalar

```sh
pi-roam plugin install ./pi-inbox
```

Necesita Correo 0.5.0 (0.5.3 para que un mail salga al abrirlo) y WhatsApp 0.2.1 o posteriores. Si falta uno, muestra los demás; uno más viejo sigue en su propia entrada, y la lista lo dice.

## Desarrollo

```sh
npm install --ignore-scripts
npm run check
npm test
CHROMIUM_BIN=/ruta/a/chromium npm run test:browser   # necesita también las dependencias de pi-whatsapp y de pi-mail
```

Cómo está hecho, y cómo sumar un servicio: [DESIGN.md](DESIGN.md).
