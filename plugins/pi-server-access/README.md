# Server access

Qué agentes pueden usar el equipo donde corre tu Pi, y cómo cortarlos.

En Pi, toda sesión nace con ese permiso, aunque trabaje en otra máquina. Con él, un agente puede correr comandos en ese equipo, leer lo que Pi guarda, instalar plugins y entrar como vos.

**Viene apagado.** Para usarlo, encendé **Server access** en Plugins. Al encenderlo no le quita el permiso a nadie: todas siguen como hoy, y cortás cuando quieras.

![La pantalla en una computadora](docs/oscuro.webp)

## Uso

**Acceso al servidor**, en la barra. La ven y la usan solo los dueños del Pi.

- **Pueden usarlo:** las sesiones con permiso ahora, según Pi. Dice desde cuándo y si están trabajando.
- **Cortar:** a una. Antes te muestra qué deja de andar. Si otras sesiones que ella pudo abrir siguen con permiso, ofrece cortarlas también.
- **Cortar todo ahora:** a todas, y a las que se abran después, hasta que lo devuelvas. Mientras dura, arriba dice **Cortado para todos desde las 14:05**.
- **Devolver:** a una.
- **Devolver a todos:** deshace **Cortar todo ahora**, y nada más. Las que cortaste a mano siguen cortadas.
- **Qué se hizo acá:** quién cortó o devolvió, y cuándo.

<img alt="Cortado para todos, en el celular" src="docs/celular.webp" width="300">

## Qué hace Cortar

Primero quita el permiso, a todas las que correspondan. Después cierra lo que tenían en marcha, sin que eso demore ningún corte.

| | |
| --- | --- |
| Comandos nuevos, y mudarse a ese equipo | Se niegan |
| Lo que está haciendo ahí | Se frena |
| Terminales y programas que empezaron sus agentes ahí | Se cierran |
| Servidores MCP que corren un programa en ese equipo, si una sesión sin permiso los puede usar | Se apagan **para todas las sesiones**, hasta que devuelvas |
| La sesión, y su trabajo en otras máquinas | Siguen. No se archiva nada |

**Solo se cierra lo que es seguro de un agente:** lo que cuelga de su sesión, lo que lleva la marca que este plugin les pone a sus programas (en Linux, mientras está encendido) y las terminales que abrió él. Lo demás se muestra con un botón **Cerrar** y no se toca, porque puede ser tuyo.

**La pantalla dice «Cortado para todos» solo cuando Pi confirma que ninguna tiene permiso.** Si le falta alguna, dice cuántas y cuáles, y sigue intentando sola, salvo con las que administran Pi. Si un servidor MCP no se pudo apagar, por ejemplo porque está fijado en un archivo de configuración, lo nombra.

## Qué hace Devolver

**El plugin nunca da permiso por su cuenta.** Antes de cortar guarda una foto de lo que esa sesión tenía. Al tocar **Devolver** repone esa foto, ni más ni menos: el permiso, su rol propio en el equipo y el de administrar todo Pi, si se lo sacó. Si Pi se detiene a mitad de camino, al arrancar termina lo que tocaste.

- **Lo que cambie durante el corte no se suma,** lo haga quien lo haga: si alguien le da permiso a una cortada, se corta de nuevo y queda anotado. Para dárselo, usá **Devolver**.
- **Si ya estaba sin permiso antes de Cortar todo,** sigue sin permiso después, y la pantalla lo dice. Si querés, dáselo desde Pi cuando termine el corte.
- **Las archivadas:** ahí no se les puede devolver. Al restaurarlas dicen que quedaron sin permiso, con un botón para devolvérselo.
- **Las que se abrieron durante el corte** quedan como Pi las haría en ese lugar, sin rol propio, salvo las que pudo abrir una que sigue cortada.
- **Los servidores MCP** vuelven cuando ninguna sin permiso los pueda usar, aunque los hayas movido de lugar. Si uno no se puede prender, la pantalla dice por qué, con un botón **Reintentar**.
- **Un rol de administrar prestado por un rato** no vuelve.

## Lo que cortar no deshace

- **Un plugin que instaló, una clave que copió, una tarea programada** o un programa que escondió.
- **Un programa que un servidor MCP haya dejado suelto:** se muestra, si se ve, y no se cierra solo.
- **Entrar por otro lado:** ssh desde otra máquina, o un agente en el equipo que aloja a este.

Si desconfiás de un agente, además reiniciá el equipo entero y revisá tus plugins, personas y dispositivos.

## Un agente no se lo devuelve

- No tiene ninguna herramienta de este plugin, y sin permiso no puede instalar ni apagar plugins.
- No puede pedir por su cuenta el rol de administrar todo Pi, que es el que pasa por encima.
- Una sesión que podría haber abierto uno sin permiso nace sin permiso. También las que abre un [collie](../pi-captains/README.md) que no lo tiene.
- Si otro agente se lo devuelve por fuera, se corta de nuevo y queda anotado.

**Uno que administra todo Pi pasa por encima del corte.** La pantalla lo avisa y, al cortar, ofrece sacarle ese rol. **Devolver** lo repone. Un collie sin ese rol sigue dirigiendo su rebaño.

**Lo que no impide:** que un agente sin permiso le pida algo por mensaje a otro que sí lo tiene. Y uno con permiso puede apagar este plugin, como puede todo lo demás.

## Qué deja de andar al cortar

- Los agentes no instalan ni actualizan plugins. Lo hacés vos en Plugins.
- No comentan PRs con [GitHub PRs](../pi-github-prs/README.md). Vos sí.
- Una sesión que se abre en ese equipo no corre comandos ahí. Si Balancer o los valores por defecto las abren ahí, elegí otra máquina.

Los respaldos, el correo, los chats y las automatizaciones siguen: los hace Pi.

## Si lo apagás o falla

- **Vos nunca perdés el acceso:** solo se cambia el de los agentes.
- **Lo cortado sigue cortado,** y los servidores MCP que apagó, apagados. Pi no tiene otra pantalla para devolverlo: antes de quitarlo, devolvé el permiso a las que lo tengan cortado.
- **Las sesiones nuevas nacen con permiso.** Al encenderlo se cortan las que corresponda.

## Qué se guarda

Lo que tenía cada sesión cortada, cómo se llegaba a los servidores MCP que apagó y las últimas 200 líneas del registro, con el nombre de la persona y de la sesión. Ningún comando.

Fuera de Linux no se ven los programas sueltos, y la pantalla lo dice.

## Instalar

```sh
pi-roam plugin install ./pi-server-access
```

Necesita Pi Roam 1.10.0 o posterior.

## Desarrollo

```sh
npm install --ignore-scripts
npm run check
npm test                                             # necesita al lado a pi-captains y pi-balancer
CHROMIUM_BIN=/ruta/a/chromium npm run test:browser   # y a pi-ram4-look
```

`guard.ts` guarda la foto, corta y devuelve. `roles.ts` lee y escribe los roles de Pi, y `running.ts` cierra lo que una sesión tiene en marcha. `rows.ts` sigue todas las sesiones, que Pi entrega de a 50. `limits.ts` pone los tiempos máximos, `processes.ts` mira y cierra programas, `mcp.ts` apaga y repone servidores MCP y `store.ts` guarda. Quién puede usar el equipo se le pregunta siempre a Pi. `terminals.ts` y `mcp.ts` copian contratos que Pi no exporta: si cambian, la pantalla dice qué no pudo mirar o apagar. `test/crash.test.ts` detiene Pi en uno de cada cuatro pasos; con `STRIDE=1`, en todos.
