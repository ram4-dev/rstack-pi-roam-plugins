# Server access

Qué agentes pueden usar el equipo donde corre tu Pi, y cómo cortarlos.

En Pi, toda sesión nace con ese permiso, aunque trabaje en otra máquina. Con él, un agente puede correr comandos en ese equipo, leer lo que Pi guarda, instalar plugins y entrar como vos.

**Viene apagado.** Para usarlo, encendé **Server access** en Plugins. Al encenderlo no le quita el permiso a nadie: todas siguen como hoy, y cortás cuando quieras.

![La pantalla en una computadora](docs/oscuro.webp)

## Uso

**Acceso al servidor**, en la barra. La ven y la usan solo los dueños del Pi.

- **Pueden usarlo:** las sesiones con permiso ahora, según Pi. Dice desde cuándo y si están trabajando.
- **Cortar:** antes de hacerlo te muestra qué deja de andar. Si otras sesiones que ella pudo abrir siguen con permiso, ofrece cortarlas también.
- **Cortar todo ahora:** a todas, y a las que se abran después, hasta que lo devuelvas. Mientras dura, arriba dice **Cortado para todos desde las 14:05**.
- **Devolver a todos:** deja lo que había antes de cortar todo. La que ya estaba sin permiso sigue sin permiso. También podés devolverlo solo a algunas.
- **Por una hora:** se corta solo, también si Pi se reinició. Si estaba apagado, al arrancar.
- **Devolver:** a una, o a todas las que cortaste una por una.
- **Sesiones nuevas:** nacen con permiso **Todas**, como hace Pi, o **Ninguna**: lo tienen solo las que vos elijas.
- **Qué se hizo acá:** quién cortó o devolvió, y cuándo.

<img alt="Cortado para todos, en el celular" src="docs/celular.webp" width="300">

## Qué hace Cortar

Primero quita el permiso, a todas las que correspondan. Después cierra lo que tenían en marcha, sin que eso demore ningún corte.

| | |
| --- | --- |
| Comandos nuevos, y mudarse a ese equipo | Se niegan |
| Lo que está haciendo ahí | Se frena |
| Terminales y programas que empezaron sus agentes ahí | Se cierran |
| Servidores MCP que corren un programa en ese equipo, si una sesión sin permiso los puede usar | Se apagan **para todas las sesiones**. Vuelven solos cuando ninguna sin permiso los pueda usar |
| La sesión, y su trabajo en otras máquinas | Siguen. No se archiva nada |

**Solo se cierra lo que es seguro de un agente:** lo que cuelga de su sesión, lo que lleva la marca que este plugin les pone a sus programas (en Linux, mientras está encendido) y las terminales que abrió él. Lo demás se muestra con un botón **Cerrar** y no se toca, porque puede ser tuyo.

**La pantalla dice «Cortado para todos» solo cuando Pi confirma que ninguna tiene permiso.** Si le falta alguna, dice cuántas y cuáles, y sigue intentando sola. Si un servidor MCP no se pudo apagar, por ejemplo porque está fijado en un archivo de configuración, lo nombra.

### Lo que no deshace

- **Un plugin que instaló, una clave que copió, una tarea programada** o un programa que escondió.
- **Un programa que un servidor MCP haya dejado suelto:** se muestra, si se ve, y no se cierra solo.
- **Entrar por otro lado:** ssh desde otra máquina, o un agente en el equipo que aloja a este.

Si desconfiás de un agente, además reiniciá el equipo entero y revisá tus plugins, personas y dispositivos.

## Un agente no se lo devuelve

- No tiene ninguna herramienta de este plugin, y sin permiso no puede instalar ni apagar plugins.
- No puede pedir por su cuenta el rol de administrar todo Pi, que es el que pasa por encima.
- Una sesión que podría haber abierto uno sin permiso nace sin permiso. También las que abre un [collie](../pi-captains/README.md) que no lo tiene.
- Una sesión que podría haber abierto una con permiso prestado lo tiene solo hasta que venza ese préstamo.
- Si otro agente se lo devuelve por fuera, se corta de nuevo y queda anotado.

**Uno que administra todo Pi pasa por encima del corte.** La pantalla lo avisa y, al cortar, ofrece sacarle ese rol. Al devolver podés reponerlo, y **Devolver a todos** lo repone; uno prestado por un rato no vuelve. Un collie sin ese rol sigue dirigiendo su rebaño.

**Lo que no impide:** que un agente sin permiso le pida algo por mensaje a otro que sí lo tiene. Y uno con permiso puede apagar este plugin, como puede todo lo demás.

## Qué deja de andar al cortar

- Los agentes no instalan ni actualizan plugins. Lo hacés vos en Plugins, o prestás el permiso una hora.
- No comentan PRs con [GitHub PRs](../pi-github-prs/README.md). Vos sí.
- Una sesión que se abre en ese equipo no corre comandos ahí. Si Balancer o los valores por defecto las abren ahí, elegí otra máquina.

Los respaldos, el correo, los chats y las automatizaciones siguen: los hace Pi.

## Si lo apagás o falla

- **Vos nunca perdés el acceso:** solo se cambia el de los agentes.
- **Lo cortado sigue cortado.** Pi no tiene otra pantalla para devolverlo: antes de apagarlo o quitarlo, tocá **Devolver a todos** y, si quedan otras sin permiso, **Devolver a todas estas**.
- **Los servidores MCP que apagó siguen apagados,** con una dirección que no responde. Vuelven al devolver el permiso con el plugin encendido.
- **Las sesiones nuevas nacen con permiso,** y los préstamos no vencen hasta que vuelva. Al encenderlo se corta lo que corresponde.

## Qué se guarda

Lo que elegiste para cada sesión, cómo se llegaba a los servidores MCP que apagó y las últimas 200 líneas del registro, con el nombre de la persona y de la sesión. Ningún comando.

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

`guard.ts` corta, devuelve y vigila, con una tarea aparte para cada cosa. `rows.ts` sigue todas las sesiones, que Pi entrega de a 50. `limits.ts` pone los tiempos máximos, `processes.ts` mira y cierra programas, `mcp.ts` apaga y repone servidores MCP y `store.ts` guarda. Quién puede usar el equipo se le pregunta siempre a Pi. `terminals.ts` y `mcp.ts` copian contratos que Pi no exporta: si cambian, la pantalla dice qué no pudo mirar o apagar.
