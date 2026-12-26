# Balancer

El balanceador elige en qué máquina se abre una sesión nueva de Pi: entre las que habilitaste, la de mayor prioridad que tenga lugar y, a igual prioridad, la más libre. Si ninguna tiene, la sesión [espera en una cola](#la-cola) y se abre sola. Lo usan los collies y cualquier agente. Una sesión no se muda después de abrirse.

## Empezar

1. Instalalo (abajo) y abrí **Ajustes globales → Balancer**.
2. Entrá en cada máquina y elegí si **recibe sesiones**. Una máquina nueva entra **apagada**.
3. Poné prioridad, cupo, mínimos y roles.

Si usás rstack, no hace falta: con su `dispatch.json` en el equipo donde corre Pi, el balanceador lo toma solo.

Mientras no haya archivo ni toques ninguna máquina, Collies sigue abriendo donde siempre.

## Qué se configura

Lo cambian personas con rol Admin en Pi; los agentes lo leen, y lo único que pueden cambiar es **No usarla cuando esté ocupada**. Si hay un `dispatch.json` de rstack, manda él ([abajo](#con-el-archivo-de-rstack)).

| Por máquina | Qué hace | Al habilitarla |
| --- | --- | --- |
| Recibe sesiones | Apagada, sí o **nunca** | apagada |
| Pausada | Termina lo que tiene y no recibe más | no |
| Prioridad | Alta, normal o último recurso | normal |
| Sesiones a la vez | Por CPU y RAM, o un número | por CPU y RAM |
| Frenar cuando está cargada | No recibe otra mientras le falta CPU o memoria | sí |
| RAM disponible y disco libre mínimos | En GB de 1024³ bytes | RAM según su tamaño (1 hasta 8 GB, 1,5 desde ahí) y disco 3 |
| CPU en uso, como máximo | Opcional | sin límite |
| No usarla cuando esté ocupada | Más de un % de CPU en uso, menos de unos GB de RAM disponible, o las dos | sin regla |
| Roles | Worker, verifier, validación | los tres |

Además: que un verifier vaya a otra máquina que su worker, y **excepciones por repo** (las únicas máquinas que usa y hasta qué complejidad).

**No usarla cuando esté ocupada:** se deja de usar mientras se cumple **todo** lo que pongas. Con «CPU en uso, más de 50 %» y «RAM disponible, menos de 7 GB», una máquina con la CPU al 62 % y 9 GB disponibles se sigue usando; con 5,8 GB, no. Lo que quede en «No cuenta» no se mira. En cambio, la CPU máxima y la RAM mínima de arriba descartan cada una por su cuenta.

**Los mínimos son lo que queda libre después de abrir.** Con 1,5 GB de mínimo, una máquina recibe otra sesión si tiene 2,5 disponibles: 1 para ella y 1,5 que no se tocan. De lo disponible se descuenta lo prometido y todavía no gastado: las sesiones recién abiertas, las que dijeron cuánto necesitan (`ramGb`) y los comandos que corren con [`heavy-turn`](https://github.com/ram4-dev/rstack/blob/main/docs/heavy-turn.md) de rstack.

**El swap** frena si está usado más de la mitad y además queda menos de un cuarto de la RAM. El que quedó de un mal momento, con memoria de sobra, no cuenta. En macOS se mira la presión de memoria que informa el sistema.

**Por CPU y RAM:** no hay un número de sesiones. La máquina recibe mientras tenga la RAM mínima disponible y su CPU no esté saturada; cada sesión recién abierta se cuenta como 1 núcleo y 1 GB durante 3 minutos. Una sesión quieta casi no usa nada, así que puede haber muchas abiertas: cada una gasta tokens. Quien quiera un tope pone un número.

**Una máquina solo para un repo:** nombrala en la línea de ese repo y dejala afuera de `*/*`.

```json
"repos": {
  "acme/tienda": { "oficina": "high" },
  "*/*": { "taller": "high" }
}
```

**El cupo limita al abrir.** Una sesión abierta no se mueve ni se frena. Lo que satura una máquina suele ser que varias corran a la vez una suite o un build; eso se ordena con turnos en la máquina, no con el cupo.

**Una misma máquina puede aparecer dos veces en Pi**, por ejemplo por Radius y como «This device». El balanceador las reconoce por el identificador del sistema y el nombre del equipo: comparten el cupo, y si una está en nunca, la otra tampoco se elige. Se le pregunta a cada una al arrancar el servidor, en cada medición y, si no se la mide, cada 10 minutos. Lo que contestó a un servidor anterior no sirve para unirlas: hasta que las dos respondan, cuentan como distintas.

**Si detrás de un nombre ahora responde otra máquina** (por ejemplo, moviste este Pi a otra computadora y «This device» es otra), queda apagada, salvo que estuviera en nunca. Ajustes lo avisa hasta que una persona vuelva a elegir. Conserva sus límites y sus excepciones por repo, así que revisalos. Un cambio de nombre del equipo no cuenta como otra máquina.

## Con el archivo de rstack

Si existe `~/.config/rstack/dispatch.json` en el equipo donde corre Pi, o la ruta de `RSTACK_DISPATCH`, **ese archivo decide**. Se lee al arrancar, cuando cambia y antes de cada elección. No hay que reiniciar ni apretar nada. El formato es el de rstack: ver «Dónde corre cada rol» en su README.

| En el archivo | En el balanceador |
| --- | --- |
| Rol `worker`, `verifier` o `validation` | Recibe sesiones de esos roles |
| Solo `captain`, o no figura | No recibe nunca |
| `maxSessions` | El cupo; si falta, deciden la CPU y la RAM |
| `minFree`, `verifier.separateMachine`, `repos` | Lo mismo, tal cual |
| `minFree` y `max` de una máquina | Sus propios mínimos y máximos, sobre los generales |
| `max.swapPercent`, `max.cpuWaitPercent` | Swap usado y espera de CPU con los que deja de recibir: 50 y 60 si falta |
| `queue.hours`, `queue.pauseSeconds` | Cuánto espera una sesión en la cola y la pausa entre dos: 24 y 60 si falta |
| `"*/*"` en `repos` | Las únicas máquinas de **todo lo demás**: los repos sin línea propia y el trabajo que no nombra ninguno |

- **El nombre tiene que coincidir con una sola máquina de Pi,** sin distinguir mayúsculas ni acentos. Las que no coinciden se avisan y no frenan al resto.
- **Sin `minFree`** queda libre 1 GB de RAM en máquinas de hasta 8 GB, 1,5 desde ahí, y 3 de disco. Con `0` no hay mínimo.
- **`max`, `queue` y los límites por máquina piden Balancer 0.3.0** y el rstack que los trae. Con una versión anterior el archivo no es válido y sigue valiendo lo último.
- **Ajustes muestra esos campos sin dejar cambiarlos.** Prioridad, pausa, CPU máxima, cuándo está ocupada y el freno por carga no existen en rstack: siguen en Ajustes. Un **nunca** puesto a mano le gana al archivo.
- **Un error nunca permite más.** Con el archivo roto, a medio escribir o borrado, sigue valiendo lo último válido, también después de reiniciar, y lo avisan Ajustes y la herramienta `machines`. Si nunca hubo uno válido, no se abre nada.
- **Para dejar de usarlo,** borralo y elegí en Ajustes **Volver a configurar acá**.

**Quien pueda escribir ese archivo puede cambiar adónde van las sesiones.** Es a propósito: así lo configura quien administra rstack. Por eso los agentes de un rebaño no deben tener el permiso **Work** en el equipo donde corre Pi.

## Cómo elige

1. Descarta las que no pueden, cada una con su motivo: nunca, apagada, pausada, sin permiso para quien pide, sin ese rol, repo o complejidad, cupo lleno, sin respuesta, bajo el mínimo de RAM o disco, CPU sobre el máximo, **ocupada** según lo que pusiste, o **frenada por carga**.
2. Se queda con la prioridad más alta que tenga alguna.
3. Dentro de ella, mira lo más lleno de cada máquina (CPU ahora, CPU del último minuto, RAM o cupo) y elige la que lo tenga menos lleno. Así pesa también el trabajo que este Pi no ve, como el de Capy.

**El freno mira el último minuto, no un pico.** Se activa cuando el trabajo esperó CPU el 60 % del tiempo o más (`/proc/pressure/cpu`, `some avg60`); donde el sistema no lo dice, con 2 tareas por núcleo o más de carga media. También cuando faltó memoria: en Linux, esperó el 10 % del tiempo o más y queda un cuarto de la RAM o menos; en macOS, según el nivel que informa el sistema.

La medición vale 30 segundos. Se mide a todas a la vez, con un tope de 8 segundos por máquina y 10 en total; la que no contesta queda fuera de esa decisión. Cada sesión recién abierta suma 1 núcleo y 1 GB durante 3 minutos, hasta que se note en la medición.

Una medición imposible, como más RAM disponible que la que tiene, vale como no contestar. Si una sesión no se pudo abrir en una máquina, esa no recibe otras por 5 minutos.

## La cola

Cuando una sesión que piden un collie, una automatización o un agente no tiene lugar en ninguna máquina, espera acá y se abre sola en la primera que se libere.

- **En orden de llegada,** primero las urgentes (`priority: "high"`). A las 2 horas cualquiera pasa a urgente. Nadie nuevo se le adelanta en una máquina que le sirve.
- **De a una,** con 60 segundos entre una y otra, para que la medición muestre la anterior.
- **Una grande no espera para siempre:** mientras no entra pasan las que sí. A la media hora se le guarda la máquina con más memoria disponible. Cada máquina se guarda 10 minutos por hora en total, sean cuales sean las que esperan.
- **Con `folder`, espera a una máquina que tenga esa carpeta.** Las que no la tienen no cuentan como intento.
- **Si nadie abre la que ya tiene máquina** en 2 minutos, pierde el turno y pasa al final. Una automatización en pausa sale de la cola.
- **Quien la pidió recibe un mensaje** cuando se abre, si pasaron 24 horas o si ya no puede abrirse.
- **Sobrevive a un reinicio** sin perder ni repetir ninguna.
- **No todo se encola.** Si ninguna regla la deja (repo, rol, complejidad, pausada) o no entra nunca por tamaño, se rechaza al momento.

Se ve en **Ajustes globales → Balancer**, también en el celular: el lugar, quién la pidió y qué espera. Un Admin la sube, la baja o la cancela. Las de un collie se ven además en su rebaño.

**Lo que no pasa por la cola:** las sesiones que abrís vos, y las que un agente crea con la herramienta normal de Pi.

## Aviso de máquina sin lugar

Si una máquina donde trabajan sesiones baja de sus mínimos o se queda en swap más de un minuto, al dueño del Pi le llega un aviso a la bandeja: qué falta y qué ocupa más memoria, con la sesión de cada proceso si se puede saber por la carpeta donde corre. Avisa una vez, y de nuevo solo si estuvo bien 10 minutos. La CPU no avisa.

## Las sesiones que abrís vos

Si no elegís máquina, una sesión nueva abre en la que tenga más lugar. Cada minuto, el balanceador pone esa máquina en **Session defaults** de Pi, así que vale también para las que abre un agente con la herramienta normal y para un collie nuevo sin máquina elegida.

- **Los roles no cuentan,** porque una sesión tuya no tiene: una máquina que solo tiene `validation` también las recibe. Las que están en nunca o son solo de collie, no.
- **No te frena:** si ninguna tiene lugar, usa la menos llena de las habilitadas. No usa una **ocupada** según lo que pusiste. Si no queda ninguna, «This device».
- **No toca una carpeta** puesta en esos valores, ni los valores propios de un proyecto o lugar.
- Las que abras dentro del mismo minuto pueden ir a la misma máquina.
- Se apaga en Ajustes, en **Repartir también las que abrís vos**: vuelven a «This device».

## Qué ocupa lugar

- **Ocupa:** una sesión trabajando o esperando una respuesta, la haya abierto quien la haya abierto, en la máquina donde trabaja ahora.
- **No ocupa:** la que terminó su turno, aunque nadie la haya liberado; los collies que ya abrieron algo con el balanceador, y las abiertas como `architect`.
- **Si una terminada se retoma,** vuelve a contar aunque pase el cupo. No se frena, pero no entra otra hasta que baje.

El lugar se reserva antes de abrir, de a una elección por vez, así que dos pedidos simultáneos no toman el mismo. La reserva sobrevive a un reinicio. Vence a los 2 minutos si la sesión no llegó a crearse y a los 5 si nadie le dio trabajo.

## Herramientas para agentes

En code mode, bajo `ram4__balancer__sessions`:

- `open({ workspace, name, role?, repo?, complexity?, workerMachine?, machine?, folder?, model?, shared?, ramGb?, priority?, queue? })` crea la sesión como la herramienta normal `pi__sessions__session__make`, con los permisos, el modelo y la privacidad de quien la pide. Responde `{ opened: "yes", session, machine, folder, why, discarded }`, `{ opened: "queued", id, place, why, discarded }` si [espera](#la-cola), o `{ opened: "no", why, discarded }` si ninguna máquina puede tomarla. `ramGb` es lo que va a necesitar su trabajo; con `queue: false` no espera. Pedir una `machine` vale solo si las reglas la permiten.
- `waiting()` lista las que pidió ese agente y esperan, y `cancel_waiting({ id })` saca una.
- `set_busy({ machine, cpuPercent, ramGb })` cambia cuándo no se usa una máquina por estar ocupada. Es para cuando una persona lo pidió. `machine` es un id o un nombre de las que ve ese agente; `null` no cuenta, y las dos en `null` quitan la regla. Vale para todos y responde la regla escrita.
- `machines({ workspace?, role?, repo?, complexity?, workerMachine? })` responde `{ file, machines }`: el estado de `dispatch.json` y las máquinas que puede usar, con su regla, cuándo está ocupada (`busy`), cupo, sesiones, medición y por qué no recibiría una ahora.

La sesión creada espera un mensaje, igual que con la herramienta normal.

## Con Collies

Desde Collies 0.6.0, si este plugin está instalado y configurado, `start` le pide la máquina y responde `placed`: dónde, por qué y qué descartó. Desde 0.16.0, si no hay lugar la sesión espera en la cola; con uno anterior, falla con el motivo. Los contratos son registros de Collies, `ram4.captains.crew-placer` y `crew-queue`, copiados acá en `captains.ts` y `crew-queue.ts`. El aviso de que llegó su turno es de este plugin: `contract.server.ts`. Con un Collies anterior, o sin él, el balanceador funciona igual para los demás agentes; el log de Pi anota una vez `registry_undeclared`, sin consecuencias.

## Con Automatizaciones

Con `ram4.automations` instalado, elige también la máquina de las sesiones que abren las automatizaciones de una persona, con los permisos de esa persona. Si no hay lugar, la automatización espera, desde su 0.3.0 en la misma cola. Los contratos están copiados en `automations.ts` y `crew-queue.ts`.

## Lo que no hace

- **Excluir no es bloquear.** Nunca elige una máquina excluida, pero un agente con permiso ahí podría mudarse solo. Ajustes avisa cuál lo tiene todavía; para impedirlo, en el lugar donde trabaja sacale el rol a los agentes desde **Share**, o desactivá la máquina ahí con **Disable here**.
- **No ve las sesiones de otras plataformas,** como Capy. Se notan en CPU y RAM, no en el cupo: mientras convivan, conviene un cupo más bajo.
- **No frena lo que ya está abierto.** Un build lanzado sin `heavy-turn` puede llenar una máquina igual: el balanceador deja de mandarle sesiones y avisa.
- Solo lista las máquinas que están en Pi, no las que alguien agregó dentro de un proyecto.
- Mide macOS y Linux.

## Instalar

```sh
git clone https://github.com/ram4-dev/rstack-pi-roam-plugins
pi-roam plugin install ./rstack-pi-roam-plugins/plugins/pi-balancer
```

No necesita `npm install` para funcionar.

## Desarrollo

Con Node 26.15.1 o posterior:

```sh
npm install --ignore-scripts
npm run check
npm test                 # de a un archivo; captains.test.ts necesita CAPTAINS_DIR o ../pi-captains
CHROMIUM_BIN=/ruta/a/chromium npm run test:browser
```
