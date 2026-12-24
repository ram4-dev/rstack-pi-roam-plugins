# Limits

Cuánto queda de los límites de cada proveedor de modelos, siempre a la vista en la barra del título. Al tocarla se despliega cuándo se renueva cada ventana y qué se consumió: tokens, costo, modelos y sesiones, de hoy, 7 y 30 días.

![La barra: Codex 5 h 88 % y semanal 64 %, Anthropic 5 h 42 %](docs/barra.webp)

| Límites | Consumo |
|---|---|
| ![El panel en oscuro, con las ventanas de cada proveedor](docs/oscuro.webp) | ![El panel en claro, con 30 días de consumo](docs/claro.webp) |

Los datos de las capturas son inventados.

## Qué muestra

- **La barra:** por cada proveedor, su marca y el uso de la ventana corta y la semanal, con su nombre real (`5 h`, `día`, `sem`). Avisa con color e ícono al 80 % y al 95 %. Un `?` marca un dato viejo o una consulta que falló.
- **Si no entra**, dice menos en vez de empujar: primero los más tranquilos pasan a una sola ventana, y después se cuentan (`+2`). Las pestañas de la sesión conservan su lugar. En el celular va uno solo, el que está más cerca de su límite.
- **El panel:** todas las ventanas con su hora de renovación y la del último dato, y el consumo.
- **Un proveedor que no da un límite lo dice**, con el motivo, y su consumo está en el panel. Nunca hay un porcentaje estimado.
- **Ocultar:** un proveedor, desde el panel; toda la barra, en Preferencias. Con la barra oculta no se consulta nada; el panel sigue en el menú de comandos, "Límites de uso…".

Los proveedores son los que funcionan en el lugar que estás viendo.

## De dónde sale cada dato

| Proveedor | Ventanas | Fuente | ¿Documentada? |
|---|---|---|---|
| Anthropic, con suscripción | 5 h, semanal y semanal de un modelo | `GET api.anthropic.com/api/oauth/usage`, la que usa Claude Code | **No para esto**: puede cambiar |
| Anthropic, con clave de API | ninguna: [topes por minuto y gasto mensual](https://platform.claude.com/docs/en/api/rate-limits) | – | – |
| OpenAI, con ChatGPT | [5 h en Plus](https://developers.openai.com/siwc/token-sharing-open-source/profiles-and-sessions) y semanal, pero no se informan: OpenAI [manda a su página](https://developers.openai.com/siwc/ui-ux-guidelines) | – | – |
| OpenAI, con clave de API | ninguna: [topes por minuto](https://developers.openai.com/api/docs/guides/rate-limits) | – | – |
| OpenAI Codex (el proveedor de Pi) | las del plan, con su duración | `GET chatgpt.com/backend-api/wham/usage`, la que usa [Codex](https://github.com/openai/codex/blob/main/codex-rs/backend-client/src/client.rs) | **No**: puede cambiar |
| Radius | 5 h, día, semana o mes de los presupuestos que te tocan | `GET /v1/organizations/{id}/budgets/usage` de su API | Sí |
| Endpoint compatible | – | Pi entrega su clave solo para un pedido a un modelo | – |
| Codex (harness) | las del plan, con su duración | `account/rateLimits/read` de [`codex app-server`](https://github.com/openai/codex/blob/main/codex-rs/app-server/README.md), en cada máquina | Sí |
| Claude Code (harness) | 5 h, semanal y semanal de un modelo | [`/usage`](https://code.claude.com/docs/en/agent-sdk/typescript#sdkusagereport) de `claude -p`, en cada máquina | Sí, como experimental |
| Antigravity (harness) | [5 h y semanal](https://antigravity.google/docs/cli/commands/usage/), sin leer todavía: el formato de `agy usage --json` no está documentado | – | – |
| OpenCode (harness) | depende del proveedor que use | – | – |

Ninguna consulta usa un modelo ni gasta cuota.

- **Los encabezados de las respuestas** que Pi recibe traen algunos de estos datos, pero Pi no se los da a los plugins.
- **Un proveedor de Pi con dirección, encabezados o modelos propios** cuenta como un endpoint compatible: Pi no da su credencial fuera de un pedido.

## Consumo

Durable, el motor de las sesiones de Pi, ya suma los tokens y el costo de cada conversación. El worker de cada sesión le pasa ese total al servidor, como mucho cada 20 segundos mientras trabaja, y se guarda lo que creció, por hora. No se lee ninguna conversación.

- **Cuenta desde que se instala.** De una sesión anterior se cuenta lo nuevo, no lo que ya llevaba: Pi no guarda cuándo lo gastó.
- **Cada persona ve la suma de las sesiones que puede leer.** Los límites son de la cuenta: los ve quien ve al proveedor.
- **El costo es a precio de API.** Una suscripción no lo cobra.
- **Lo que entra a un harness es una estimación** de Harnesses por el largo del chat, y sale marcado.
- **Dos cuentas de un mismo proveedor** suman juntas en el consumo: Durable guarda el proveedor, no la cuenta. Sus límites sí van separados.
- Se guardan 32 días.

## Credenciales

La de un proveedor de Pi se le pide a Pi (`authorize`) en el servidor, para una consulta a la dirección de ese proveedor, y no se guarda. La de un harness no sale de su máquina. A la página llegan porcentajes, horas y dólares; al registro, el id del proveedor y una palabra (`refused`).

## Cada cuánto consulta

Solo mientras alguien tiene la barra a la vista, y de a una por vez, con 3 segundos entre una y otra: un proveedor cada 10 minutos, una máquina cada 20. Vuelve a consultar cuando una ventana se renueva. Si falla, espera el doble cada vez, hasta 4 horas, y respeta lo que el proveedor pida. **Actualizar** consulta ya, una vez por minuto como mucho.

Con 500 sesiones y un mes de uso, en una máquina de 4 núcleos: abrir el panel en "Hoy" lleva unos 20 ms, en "30 días" unos 300 ms, y lo guardado ocupa cerca de 1 MB (`test/cost.measure.ts`).

## El código

`ask-provider.ts` y `ask-machine.ts` preguntan, `read.ts` lee cada respuesta, `poller.ts` decide cuándo. `worker.ts` cuenta lo que gasta una sesión, `store.ts` lo guarda y `report.ts` lo suma. `bar.tsx`, `room.ts` y `panel.tsx` son la pantalla.

Los tests nunca usan una cuenta real: `test/apart.ts` les da un HOME propio, sin los CLIs de quien los corre. Los de navegador usan los plugins Harnesses y RAM4 look de este repo.
