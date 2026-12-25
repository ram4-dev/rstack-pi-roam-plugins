# Agent access

Le pasás una conversación de tu correo a un agente que solo puede leerla y dejarte borradores. Lo cortás con un toque.

No tiene entrada en la barra: aparece dentro de [Mail](../pi-mail/README.md). Otros plugins de mensajes se le pueden sumar.

> **Viene apagado** hasta que pase su nueva revisión de seguridad.
>
> **¿Usaste la 0.1?** Encendé la 0.2 una vez, o archivá a mano esos lectores, antes de seguir. Está explicado en [Instalar](#instalar).

## Uso

- **Pasar una conversación:** abrila en Correo y tocá el robot. Elegís si recibe solo lo que hay ahora o también lo que llegue, para quién la lee, qué querés y con qué modelo.
- **Dar acceso a carpetas o etiquetas:** en Correo, el robot de arriba → **Dar acceso a un agente**. Hasta que lo cortes, por un día o por una semana.
- **Un resumen cada mañana:** al dar acceso, **También cada día, a esta hora**. Si Pi estaba apagado, le pregunta una sola vez al volver. Con siete respuestas sin mirar, deja de preguntarle solo.
- **Seguir preguntando:** el lector contesta ahí mismo, dentro de Correo.
- **Borradores:** esperan en la conversación y en **Agentes**; en la barra se ve !. Se editan antes de usarlos. En Correo, **Pasar al editor** lleva el texto a tu respuesta: ahí lo ves, lo cambiás y lo enviás vos.
- **Cortar:** desde ese momento no lee nada más, aunque estuviera leyendo. Si no se pudo guardar, dice que NO quedó cortado. Sus respuestas quedan a la vista hasta que toques **Borrar**.

### Para un collie

Elegí el collie en **Para quién la lee**. El collie le pregunta a su lector, el lector anota lo importante, y la nota te espera a vos. Cruza cuando tocás **Pasar al collie**; antes la podés editar. El collie nunca ve los mensajes, ni el asunto: solo sabe si es una conversación o cómo se llama la carpeta.

## Qué puede y qué no

| | Lector | Vos |
| --- | --- | --- |
| Leer | Solo lo que le abriste | Lo tuyo |
| Dejar un borrador | Sí | Lo editás, lo usás o lo descartás |
| Enviar, borrar, reenviar | No existe para él | Sí |
| Terminal, archivos, internet, GitHub, MCP, otros agentes | No existen para él | |

**El lector no es una sesión de Pi.** Es este plugin preguntándole a un modelo, con cuatro cosas que puede hacer: ver qué tiene abierto, leerlo, dejar un borrador y dejar una nota. No hay herramientas tapadas que se puedan destapar. Si el plugin se actualiza, falla o se apaga, el lector se detiene.

**Por qué tan poco:** los mensajes los escriben otras personas y pueden traer órdenes para el agente. Un aviso no lo evita con seguridad; que no tenga con qué obedecerlas, sí.

## Qué riesgo queda

- **Puede equivocarse o ser engañado.** Leé el borrador y la nota antes de usarlos. La pantalla nombra los sitios que aparecen y avisa si hay caracteres que no se ven. Nada de lo que escribe se puede tocar ni carga algo de otro sitio.
- **Un lector con dos temas puede mezclarlos.** Mejor uno por tema.
- **Lo que le pasás a un collie ya está del otro lado,** y él sí tiene terminal. Ahí los enlaces sí se pueden tocar.
- **Lo que lee va al proveedor del modelo.** Pi guarda las preguntas, las respuestas, los borradores y el asunto, no los mensajes. Entran en su copia de seguridad.
- **Cada pregunta gasta de tu proveedor.** Una pregunta usa hasta unos 200.000 tokens, contando todo lo que se le manda al modelo y lo que contesta. Un collie y la hora diaria suman hasta 24 preguntas y un millón de tokens por día en cada lector, y el día empieza a las 0 UTC; las tuyas no tienen tope diario. La pantalla dice cuándo se llegó a uno. Si la cuenta o la conversación ya no está, no se le pregunta al modelo.
- **Puede no haber leído todo, aunque diga que sí.** Mirá la línea que va antes de cada texto: está explicada abajo.
- **Un agente con terminal en el equipo donde corre Pi,** o que pueda instalar plugins, puede saltearse todo esto.

**Modelos:** los directos de Pi. Los de Claude Code, Codex, OpenCode, Antigravity o de cualquier otro plugin no se ofrecen, porque traen herramientas propias. Tampoco sirve un proveedor con dirección propia, que solo se puede usar desde una sesión: el lector lo dice.

## Qué leyó

Cada respuesta, borrador y nota lleva antes una línea con lo que el lector leyó para escribirlo. La pone el plugin contando lo que entregó, no el modelo:

- «Leyó: 15 de los 50 mensajes más nuevos que Correo entrega de «Bandeja» (iCloud).»
- «No leyó ningún mensaje para esto.»
- «Leyó: 5 de los 500 mensajes más nuevos que Correo entrega de «Bandeja» (iCloud); de otros 35 solo el asunto o el comienzo: Correo no pudo traerlos.»
- «En esta pregunta: solo no leídos: 1 de 1, entre los mensajes más nuevos que Correo entrega de «Bandeja» (iCloud). Antes: 15 de los 50 mensajes más nuevos que Correo entrega de «Bandeja» (iCloud).»

La línea no dice si alcanza: eso lo decidís vos. **Incompleto** es un mensaje muy largo del que no recibió el final. En un borrador o una nota, la línea es la de cuando se escribió ese texto, y no cambia si después lee más. Al collie le llega la misma, antes de la nota y separada de ella.

**Correo entrega solo los 500 mensajes más nuevos de cada carpeta.** Los más viejos no se leen ni entran en la cuenta, tampoco si están sin leer.

## Instalar

sh
pi-roam plugin install ./pi-agent-access


No necesita npm install. Para los collies hace falta Collies 0.8.1.

**Si usaste 0.1, hacé una de estas dos cosas antes de seguir:**

1. Encendé 0.2 una vez. Archiva sola las sesiones de esos lectores, y sigue intentando si alguna no se puede.
2. O archivá a mano esas sesiones: se llaman «Lector: …» o «Lector de …».

En 0.1 cada lector era una sesión de Pi, con tus mensajes adentro. Lo que le impedía usar otras herramientas era el plugin: si 0.2 está apagado, o encendido pero no logra cargar, nada lo impide. Fijate que esas sesiones hayan quedado archivadas. Sus accesos y borradores siguen en 0.2: elegí un modelo para que el lector continúe. Si restaurás una de esas sesiones, vuelve a ser una común con ese correo adentro: borrala si no la necesitás.

## Desarrollo

sh
npm install --ignore-scripts
npm run check
npm test


Las pruebas de navegador están en Mail (test/agents.browser.ts). Cómo está hecho y cómo sumar otro servicio: [DESIGN.md](DESIGN.md).
