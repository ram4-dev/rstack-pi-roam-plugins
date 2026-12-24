# Agent access

Le pasás una conversación de tu correo a un agente que solo puede leerla y dejarte borradores. Lo cortás con un toque.

No tiene entrada en la barra: aparece dentro de [Mail](../pi-mail/README.md). Otros plugins de mensajes se le pueden sumar.

> **Viene apagado** hasta que pase su nueva revisión de seguridad.

## Uso

- **Pasar una conversación:** abrila en Correo y tocá el robot. Elegís si recibe solo lo que hay ahora o también lo que llegue, para quién la lee, qué querés y con qué modelo.
- **Dar acceso a carpetas o etiquetas:** en Correo, el robot de arriba → **Dar acceso a un agente**. Hasta que lo cortes, por un día o por una semana.
- **Un resumen cada mañana:** al dar acceso, **También cada día, a esta hora**. Si Pi estaba apagado, le pregunta una sola vez al volver. Con siete respuestas sin mirar, deja de preguntarle solo.
- **Seguir preguntando:** el lector contesta ahí mismo, dentro de Correo.
- **Borradores:** esperan en la conversación y en **Agentes**; en la barra se ve !. Se editan antes de usarlos. **Correo todavía no envía:** el botón copia el texto.
- **Cortar:** desde ese momento no lee nada más, aunque estuviera leyendo. Sus respuestas quedan a la vista hasta que toques **Borrar**.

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
- **Cada pregunta gasta de tu proveedor.** Un collie y la hora diaria suman hasta 24 por día en cada lector; las tuyas no tienen tope. Si la cuenta o la conversación ya no está, no se le pregunta al modelo.
- **Un agente con terminal en el equipo donde corre Pi,** o que pueda instalar plugins, puede saltearse todo esto.

**Modelos:** los directos de Pi. Los de Claude Code, Codex, OpenCode, Antigravity o de cualquier otro plugin no se ofrecen, porque traen herramientas propias. Tampoco sirve un proveedor con dirección propia, que solo se puede usar desde una sesión: el lector lo dice.

## Instalar

sh
pi-roam plugin install ./pi-agent-access


No necesita npm install. Para los collies hace falta Collies 0.8.1.

**Si venís de 0.1:** cada lector era una sesión. Al actualizar, esas sesiones se archivan solas, y sus accesos y borradores siguen: elegí un modelo para que el lector continúe. Lo que habían leído queda en la sesión archivada. Mientras no se logra archivar, y también si la restaurás, no tiene herramientas: solo puede contestar. Lo impiden este plugin y, si está apagado, Correo 0.4.1. Con los dos apagados nada lo impide: borrala si no la necesitás.

## Desarrollo

sh
npm install --ignore-scripts
npm run check
npm test


Las pruebas de navegador están en Mail (test/agents.browser.ts). Cómo está hecho y cómo sumar otro servicio: [DESIGN.md](DESIGN.md).
