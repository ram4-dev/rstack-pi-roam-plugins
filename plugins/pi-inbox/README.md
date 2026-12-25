# Inbox

Una sola lista con lo que te espera: tus chats de WhatsApp y lo que te piden tus agentes. Cada persona ve solo lo suyo.

**Viene apagado**, hasta que se sume Correo. Para usarlo, encendé **Inbox** en Plugins. [Mail](../pi-mail/README.md) sigue por ahora en su propia entrada, y la lista lo dice.

## Uso

- **En la barra:** una entrada, **Inbox**. El número rojo son las conversaciones que te esperan. WhatsApp y la bandeja de Pi dejan de mostrar la suya.
- **La lista:** una fila por conversación, de la más nueva a la más vieja, con su servicio y su cuenta. Un grupo sube una vez, no con cada mensaje. En rojo, solo lo que te espera.
- **Filtros:** Todo, Te esperan o Sin leer, y por servicio. La próxima vez está el último que usaste, en cualquier equipo.
- **Buscar:** en todos los servicios a la vez.
- **Abrir:** al lado, en una pestaña; en el celular, a pantalla completa. Mirar un chat no avisa que lo leíste.
- **Contestar:** ahí mismo. Al pie dice por dónde sale, desde qué cuenta y para quién. A un agente se le contesta con el formulario de Pi.
- **Al acercarte a una fila:** no espera respuesta, silenciar y archivar, según el servicio. Se deshacen por unos segundos.
- **Teclas:** `/` busca, `j` y `k` recorren la lista, `Enter` abre.

Qué cuenta como «te espera» en un chat está en [WhatsApp](../pi-whatsapp/README.md#uso). Lo que pide un agente espera siempre.

## Lo que piden los agentes no se pierde

Sigue estando en la bandeja de Pi: acá solo se muestra. El botón de Pi se oculta mientras Inbox puede mostrar **todos** los pedidos. Si algo falla, vuelve solo. Los ya contestados están ahí: **Agentes** → **La bandeja de Pi**, o Cmd+K.

En el menú del celular compartido con Radius, la bandeja de Pi se ve siempre.

## Si algo falla

| Dice | Qué hacer |
| --- | --- |
| WhatsApp no está vinculado, o te necesita | **Abrir WhatsApp**. Mientras tanto vuelve a su entrada de la barra |
| WhatsApp no tiene conexión | Nada: se ve lo que ya estaba, y vuelve a intentar |
| Lo que piden tus agentes no se pudo leer acá | Abrí la bandeja de Pi |

## Qué se guarda

El último filtro, en tus preferencias. Ningún mensaje, ni lo que buscás. Los agentes no tienen ninguna herramienta de Inbox.

**Si lo apagás,** todo vuelve a como estaba, sin recargar.

## Instalar

```sh
pi-roam plugin install ./pi-inbox
```

Necesita WhatsApp 0.2.0 o posterior para mostrar tus chats, y 0.2.1 para que WhatsApp no aparezca dos veces en la barra. Sin WhatsApp, muestra lo de los agentes.

## Desarrollo

```sh
npm install --ignore-scripts
npm run check
npm test
CHROMIUM_BIN=/ruta/a/chromium npm run test:browser   # necesita también las dependencias de pi-whatsapp
```

Cómo está hecho, y cómo sumar un servicio: [DESIGN.md](DESIGN.md).
