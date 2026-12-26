# GitHub PRs

Tocá una PR en cualquier parte de Pi y se abre al lado del chat: un enlace `https://github.com/OWNER/REPO/pull/N` (o a una de sus páginas), o esa dirección u `owner/repo#N` escritos como texto, en respuestas, mensajes, comandos, la bitácora de un collie o el detalle de un issue. Ctrl/Cmd-clic y el botón **Abrir en GitHub** conservan el comportamiento del navegador.

- En una sesión se abre como una pestaña más del costado. En un collie, o donde no hay un costado con lugar, se abre en un panel propio a la derecha: el chat nunca queda tapado y, si la ventana alcanza, lo demás tampoco. En una pantalla angosta lo cubre todo, y Atrás o **Volver** lo cierran.
- Sin enlace: el botón de PRs de la barra de título, **Abrir una pull request…** en ⌘K o el "+" de la sesión. Pegá la dirección o escribí `owner/repo#N`, o elegí entre las vistas hace poco y las abiertas ahora.
- **Pantalla completa** (de este plugin, o el botón de `ram4.side-fullscreen` si está instalado) agranda el panel sin perder lo que estabas escribiendo; Escape o Atrás vuelven.
- Los textos salen en español o inglés, según el idioma de Pi. Los agentes leen siempre inglés.

El panel muestra la descripción y conversación, checks de CI del commit actual y archivos con diff y comentarios por línea, con su autor y si están resueltos. Refrescá para ver cambios externos.

## Review

En **Files**, tocá el número de una línea para comentarla. Para un rango, tocá otra con Shift o elegí **From line**. **Add to review** la guarda como borrador en Pi: nada sale a GitHub todavía, y sobrevive a recargar. La barra de abajo cuenta los pendientes; en **Overview**, sin ninguno, es una línea debajo del merge. **Finish review…** los manda todos en una sola review, con un resumen opcional, como comentario, pedido de cambios o aprobación. En una PR propia GitHub solo deja comentar.

- Si la PR tiene commits nuevos, los comentarios escritos antes quedan marcados como **Outdated**, con el código sobre el que se escribieron, y no se mandan. Se pueden mover solos si sus líneas siguen iguales, o eligiendo otra línea.
- Si GitHub rechaza la review, los borradores quedan. Si la respuesta se pierde, no se sabe si llegó: el próximo envío (o **Check on GitHub**) la busca primero, por una marca invisible en su texto, y no manda dos.
- Después de enviarla, **Ask a session for changes…** le pasa el link y los comentarios a quien elijas. Con Inbox encendido es su **Pedir a un agente**, igual que en los demás avisos. Nunca lo hace sola.
- **Send to session chat** sigue mandando una nota suelta al agente de la sesión. **Add note** en Overview sigue publicando un comentario general, con confirmación.

## Merge

**Overview** dice en un recuadro si se puede mergear y qué falta: checks, reviews, conversaciones abiertas, conflictos y merge queue, solo lo que esa PR tiene. **Merge…** aparece solo cuando nada lo impide; si no, dice por qué. Pide confirmación con repo, PR, rama destino, método y commit, y mergea exactamente ese commit. Con merge queue, encola y lo dice así. No borra ramas ni activa auto-merge.

Si la PR es un borrador, ahí mismo está **Mark ready for review**, que la marca como lista para revisar con un clic. GitHub les avisa entonces a sus reviewers.

Nunca usa excepciones de administrador. Mergea con `PUT /pulls/{n}/merge-async` y `bypass_rules: false` ([docs](https://docs.github.com/en/rest/pulls/pulls#merge-a-pull-request-asynchronously)), y antes comprueba por su cuenta las reglas de la rama (rulesets y protección clásica), porque a una cuenta exenta GitHub no se las aplica. Una regla que no puede comprobar para una cuenta exenta lo frena. Si ese camino no está disponible, no prueba otro.

## En el Inbox

Con [Inbox](../pi-inbox/README.md) encendido, las pull requests abiertas que te necesitan aparecen ahí, y se abren ahí mismo:

- Las tuyas con checks caídos, cambios pedidos o conflictos, y las de otros que esperan tu revisión.
- **Las que abrió el rebaño de un collie,** solo cuando llevan más de un día trabadas. Se reconocen porque una sesión del rebaño las nombró en un informe a su collie.
- **Las olvidadas no aparecen:** checks que fallaron hace más de 7 días, o conflictos en una que nadie tocó en 7 días.
- GitHub no dice desde cuándo hay un conflicto: se cuenta desde que se vio por primera vez.

Pi le pregunta a GitHub como mucho una vez cada 10 minutos, por todas juntas, y solo mientras hay una página de Pi abierta. Con Inbox apagado no pregunta nada. Mira las 50 tuyas con cambios más recientes y las 50 que esperan tu revisión.

## Agentes

Las herramientas `ram4__github_prs__review__*` dejan leer una PR (`read`), manejar los propios borradores (`drafts`, `comment`, `edit`, `remove`) y mandarlos en una review (`submit`). Los agentes solo comentan: no hay herramienta para aprobar, pedir cambios ni mergear. Cada review de un agente dice en su texto que la escribió un agente y desde qué sesión. Sus borradores van aparte de los tuyos: los ves en el diff como **Agent**, y podés descartarlos.

Se apagan por lugar en Settings, Agent tools, **GitHub PR reviews**. Además, los agentes de la sesión necesitan Work en This device, la máquina cuya cuenta de `gh` se usa.

## Acceso

Necesita `gh` instalado y autenticado con `gh auth login --hostname github.com` en la máquina donde corre el servidor de Pi Roam. Usa la cuenta activa de esa máquina; solo el dueño autenticado de Pi, y los agentes con Work en esa máquina, pueden usarla. Las credenciales no se pasan al navegador ni a los agentes. No admite GitHub Enterprise en esta versión.

Los diffs binarios, truncados por GitHub o fuera de los límites de la vista pueden requerir abrir GitHub.

## Desarrollo

Necesita Node 26.15.1 o posterior y un Pi Roam instalado, que puede ser uno aparte: el [instalador](https://pi.dev/roam/install.sh) con `HOME` y `XDG_DATA_HOME` propios y `--yes --no-enroll`. Desde un clon limpio:

```sh
git clone https://github.com/ram4-dev/rstack-pi-roam-plugins   # en una carpeta que no contenga a Pi Roam
cd rstack-pi-roam-plugins/plugins/pi-github-prs
npm ci --ignore-scripts
npm run link-pi -- ~/.local/share/pi/install/current     # dónde está Pi Roam en esta máquina
npm run check
npm test
CHROMIUM_BIN=/ruta/a/chromium npm run test:browser
```

- `link-pi` cambia el Pi Roam que baja npm por el instalado en esta máquina, sin tocar archivos del repositorio. Repetilo después de cada `npm ci`.
- La carpeta madre del clon no puede contener la instalación de Pi Roam. Pi construye el plugin tomando esa carpeta como raíz y rechaza sus propios archivos si están adentro (`a package's file, imported by path`). `link-pi` lo detecta.
- `PI_ROAM_SHOTS` dice dónde van las capturas de `test:browser`.
- `CAPTAINS=/ruta/a/pi-captains` suma a `test:browser` las pruebas dentro de un collie de verdad, y `PLUGINS_BESIDE` otros plugins al lado (carpetas separadas por `:`).
- Las pruebas usan un GitHub y un `gh` falsos (`test/fake-github.ts`): nunca escriben en el real.

## Instalar y actualizar

`pi-roam plugin install <carpeta>`. Alcanza con el clon: no hace falta `npm ci` ni `node_modules`.

Para actualizar una carpeta ya instalada, cambiala a la versión nueva y **reiniciá el Pi**. Con solo `pi-roam apply`, el plugin queda en `needs install` cuando cambió `package.json`. El reinicio lo resuelve, sin `npm install`: el plugin no tiene dependencias propias de ejecución. La 0.2.0 crea sus tablas al arrancar; la 0.1.0 no guardaba nada. La 0.3.0 no cambia lo guardado; las páginas abiertas durante la actualización se recargan.
