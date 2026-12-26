# rstack-pi-roam-plugins

Los plugins de [Pi Roam](https://pi.dev/roam) que usamos para desarrollar con [rstack](https://github.com/ram4-dev/rstack): agentes que dirigen a otros, en qué máquina corre cada sesión, PRs, automatizaciones y la barra lateral.

[![12 plugins para Pi Roam. Ver el video, dura 1:15](docs/video.webp)](https://github.com/ram4-dev/rstack-pi-roam-plugins/releases/download/video/rstack-pi-roam-plugins.mp4)

El botón descarga el video (24 MB).

## Plugins

Necesitan Pi Roam 1.10.0 o posterior.

| Plugin | Qué hace |
| --- | --- |
| [Collies](plugins/pi-captains/README.md) | Agentes de larga vida que dirigen un rebaño de sesiones y siguen el trabajo como issues |
| [Verdicts](plugins/pi-verdicts/README.md) | El veredicto del verifier, como check obligatorio en GitHub |
| [Balancer](plugins/pi-balancer/README.md) | Elige en qué máquina se abre cada sesión. Lee la config de rstack |
| [Automations](plugins/pi-automations/README.md) | Mensajes y sesiones que arrancan solos, a una hora o cada tanto |
| [GitHub PRs](plugins/pi-github-prs/README.md) | Leer, revisar y mergear una PR al lado del chat |
| [Harnesses](plugins/pi-antigravity/README.md) | Usar Claude Code, Codex, OpenCode o Antigravity en una sesión de Pi |
| [Workspaces](plugins/pi-workspaces/README.md) | Varios espacios en un Pi, cada uno con sus collies y sesiones |
| [Dictado](plugins/pi-dictado/README.md) | Hablar en vez de escribir: lo transcribe Hex en una máquina tuya y nunca se envía solo. **Viene apagado** |
| [Limits](plugins/pi-limits/README.md) | Los límites de uso de cada proveedor de modelos, siempre arriba, y los tokens y el costo que hay detrás |
| [Machine usage](plugins/pi-machine-usage/README.md) | La CPU, la memoria y el disco de cada máquina conectada, en vivo en la barra, con un gráfico chico |
| [Working sessions](plugins/pi-working-sessions/README.md) | Las sesiones que están trabajando, juntas en la barra |
| [Side full screen](plugins/pi-side-fullscreen/README.md) | Pantalla completa para lo que está abierto al lado del chat |
| [RAM4 look](plugins/pi-ram4-look/README.md) | Viste todo Pi con la identidad de RAM4: íconos, siete paletas y el collie mini contando en qué anda el agente |
| [Glass look](plugins/pi-glass-look/README.md) | Viste todo Pi de vidrio: lo que flota deja ver lo que hay detrás y lo que se lee queda firme. **Viene apagado** |
| [Mail](plugins/pi-mail/README.md) | Gmail y iCloud en la barra: lee, ordena, contesta y envía. **Viene apagado**: se enciende en Plugins |
| [WhatsApp](plugins/pi-whatsapp/README.md) | Tu WhatsApp en la barra, con una IA que resume y propone respuestas. Cliente no oficial. **Viene apagado** |
| [Agent access](plugins/pi-agent-access/README.md) | Pasarle una conversación del correo a un agente que solo la lee y deja borradores. Necesita Mail |
| [Server access](plugins/pi-server-access/README.md) | Qué agentes pueden usar el equipo donde corre Pi: cortarlo, devolverlo o prestarlo por una hora. **Viene apagado** |
| [Inbox](plugins/pi-inbox/README.md) | Una sola lista con tu correo, tus chats de WhatsApp y lo que te piden tus agentes. **Viene apagado** |
| [Modelos por fecha](plugins/pi-model-order/README.md) | Ordena los modelos del más nuevo al más viejo |
| [Visuals](plugins/pi-visuals/README.md) | Los agentes contestan con gráficos, flujos y comparaciones dentro del chat, y con menos texto |
| [Dino](plugins/pi-dino/README.md) | El juego del dinosaurio, con ranking público |
| [Batalla](plugins/pi-battle/README.md) | Batallas cortas por turnos contra otra persona de tu Pi o contra la máquina; el nivel sale de tus tokens. **Viene apagado** |
| [Recordatorios](plugins/pi-recordatorios/README.md) | Mensajes programados desde la terminal. Automations lo reemplaza |

En su propio repo: [Mobile](https://github.com/ram4-dev/pi-roam-mobile), junto con la app.

## Instalar

Un plugin corre con acceso a todos los datos de tu Pi: instalá solo lo que vayas a usar.

**Los que elijas**, desde un clon:

```sh
git clone https://github.com/ram4-dev/rstack-pi-roam-plugins
cd rstack-pi-roam-plugins
pi-roam plugin install ./plugins/pi-captains
pi-roam plugin install ./plugins/pi-balancer
```

**Todos juntos:** `pi-roam plugin install git:github.com/ram4-dev/rstack-pi-roam-plugins`.

- No hace falta `npm install`.
- Collies, Balancer y Automations se integran entre sí, pero cada uno funciona solo.
- Harnesses y Modelos por fecha cambian el mismo selector de modelos. Harnesses ya los ordena por fecha: elegí uno.

## Contribuir

[CONTRIBUTING.md](CONTRIBUTING.md) dice cómo avisar de un error, preparar el entorno y mandar un cambio.

## Licencia

[MIT](LICENSE). Lo que viene de otros conserva la suya:

- el selector de modelos de Pi Roam, en [Harnesses](plugins/pi-antigravity/picker/LICENSE) y [Modelos por fecha](plugins/pi-model-order/LICENSE);
- los íconos de [Lucide](plugins/pi-captains/lucide/LICENSE);
- Rubik y JetBrains Mono, OFL, en [RAM4 look](plugins/pi-ram4-look/README.md#licencias). El logo y el collie que trae son la marca de RAM4 y quedan fuera de la licencia MIT, igual que los dibujos del collie de [Collies](plugins/pi-captains/README.md#licencia);
- las bibliotecas de [Mail](plugins/pi-mail/vendor/LICENSES.txt) y de [WhatsApp](plugins/pi-whatsapp/vendor/LICENSES.txt).
