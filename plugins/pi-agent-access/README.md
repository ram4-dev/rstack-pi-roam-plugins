# Agent access

Le pasás una conversación de tu correo a un agente que solo puede leerla y dejarte borradores. Lo cortás con un toque.

No tiene entrada en la barra: aparece dentro de [Mail](../pi-mail/README.md). Otros plugins de mensajes se le pueden sumar.

> **Viene apagado y todavía no conviene encenderlo.** Si el plugin se actualiza o falla al cargar, un lector puede recuperar herramientas con salida, como MCP. Se está corrigiendo.

## Uso

- **Pasar una conversación:** abrila en Correo y tocá el robot. Elegís si recibe solo lo que hay ahora o también lo que llegue, para quién la lee y qué querés. Arranca un **lector**: una sesión nueva, con un modelo directo de Pi.
- **Dar acceso a carpetas o etiquetas:** en Correo, el robot de arriba → **Dar acceso a un agente**. Hasta que lo cortes, por un día o por una semana.
- **Borradores:** esperan en la conversación y en **Agentes**; en la barra se ve `!`. Se editan antes de usarlos. **Correo todavía no envía:** el botón copia el texto.
- **Ver qué contestó:** **Abrir**, junto al nombre del lector.
- **Cortar:** en la conversación o en **Agentes**. Desde ese momento no lee nada más.

### Para un captain

Elegí el captain en **Para quién la lee**. El captain nunca ve los mensajes: le pregunta a su lector, el lector anota lo importante, y la nota te espera a vos. Cruza cuando tocás **Pasar al captain**; antes la podés editar.

### Un resumen cada mañana

1. Dale acceso a un agente a tu bandeja, hasta que lo cortes.
2. En **Automatizaciones**, creá una que le mande un mensaje a esa sesión cada mañana: «Resumime lo que no leí».

El lector sabe pedir solo lo no leído, y no marca nada como leído.

## Qué puede y qué no

| | Lector | Vos |
| --- | --- | --- |
| Leer | Solo lo que le abriste | Lo tuyo |
| Dejar un borrador | Sí | Lo editás, lo usás o lo descartás |
| Enviar, borrar, reenviar | No existe para él | Sí |
| Terminal, archivos, internet, GitHub, MCP, otros agentes | No, tampoco después de cortarlo | |

**Por qué tan poco:** los mensajes los escriben otras personas y pueden traer órdenes para el agente. Un aviso no lo evita con seguridad; que no tenga con qué obedecerlas, sí.

## Qué riesgo queda

- **Puede equivocarse o ser engañado.** Leé el borrador y la nota antes de usarlos. La pantalla nombra a qué sitios llevan los enlaces y avisa si hay caracteres que no se ven.
- **No toques los enlaces que escriba.** Un enlace puede llevar tus datos en la dirección, y tocarlo los manda. Mirarlo no: ni la respuesta, ni el borrador, ni la nota cargan nada de otro sitio.
- **Un lector con dos temas puede mezclarlos.** Mejor uno por tema.
- **Lo que le pasás a un captain ya está del otro lado,** y él sí tiene terminal.
- **Lo que lee queda en su sesión.** La podés abrir vos y quien administre este Pi: Pi no deja cerrarle una sesión a un Admin. También entra en la copia de seguridad y va al proveedor del modelo.
- **Un agente con terminal en el equipo donde corre Pi,** o que pueda instalar plugins, puede saltearse todo esto.

Claude Code, Codex, OpenCode y Antigravity no sirven de lector: no reciben las herramientas de Pi. El formulario no los ofrece.

## Instalar

```sh
pi-roam plugin install ./pi-agent-access
```

No necesita `npm install`. Para los captains hace falta Captains 0.8.1.

**Si lo apagás,** los lectores que ya existen quedan sin archivos, comandos ni terminales, que se apagaron en su sesión, pero recuperan las demás herramientas de Pi. Archivalos antes.

## Desarrollo

```sh
npm install --ignore-scripts
npm run check
npm test
```

Las pruebas de navegador están en Mail (`test/agents.browser.ts`). Cómo está hecho y cómo sumar otro servicio: [DESIGN.md](DESIGN.md).
