# Machine usage

Cómo están las máquinas conectadas a tu Pi, en la barra lateral y en vivo: CPU, memoria y un gráfico de los últimos 10 minutos. Al tocar una se abre su última hora, con el disco, el swap, la carga, hace cuánto está encendida y cuántas sesiones trabajan ahí.

No hay nada que configurar: las máquinas son las que ya tiene tu Pi. No instala nada en ellas.

## Qué muestra

| | |
| --- | --- |
| **CPU** | Lo que usa de todos sus núcleos, en los últimos 3 segundos |
| **RAM** | Lo que está en uso. Lo que queda es la memoria **disponible**: la que un programa puede pedir sin ir al swap, no solo la que nadie usa |
| **Sin conexión** | No contesta, y desde cuándo. Se vuelve a probar sola. Si nunca contestó, desde que Pi lo notó |
| **–** | Todavía no se sabe. Nunca se muestra un 0 ni un dato viejo en su lugar, y el gráfico deja el hueco |

**Rojo es solo un problema de verdad.** La CPU alta no lo es.

| Aviso | Empieza | Termina |
| --- | --- | --- |
| Poca memoria | Queda menos del 10 %, o de 1 GB si eso es menos, en dos mediciones seguidas. En macOS, cuando el sistema dice que está en su peor nivel | Queda una vez y media eso, dos mediciones seguidas |
| Poco disco | Queda menos del 10 %, o de 10 GB si eso es menos | Queda un cuarto más que eso |

En un contenedor con límites propios, la CPU, la memoria y los núcleos son los del contenedor. La carga no se muestra, porque la que ve es la de su anfitrión.

El disco es el que tiene la carpeta personal del usuario con el que entra Pi.

## Cuándo mide y cuánto cuesta

| | Qué corre en cada máquina |
| --- | --- |
| Con la sección a la vista | Un solo programa que cuenta cada 3 segundos, aunque haya varias pestañas o personas |
| Plegada, con la página oculta o el celular con la barra cerrada | Una medición por minuto, para que el gráfico de la última hora no esté vacío al volver |
| Un día sin que nadie mire | Nada |

- **En la máquina, con Linux:** 1,5 milésimas de segundo de CPU por segundo, el 0,15 % de un núcleo, y 2 MB. Es un `sh` que lee `/proc`; no abre un programa por dato. La medición por minuto cuesta 10 milésimas.
- **En Pi, con 5 máquinas:** cerca de 1 milésima de CPU por segundo, y 100 bytes por segundo a cada pestaña que mira. Plegada, no manda nada. La última hora de cada máquina está en memoria y no se escribe nada en la base. Al reiniciar Pi, el gráfico empieza de nuevo.
- `npm run cost` mide el servidor, los mensajes y las pestañas.

El programa termina solo a los 5 minutos y otro lo releva, así que una conexión cortada no deja nada corriendo.

## Quién lo ve

Las personas que ya ven esas máquinas en ese lugar. Un invitado a una sola sesión no, y los agentes tampoco. Las sesiones que se cuentan son las que ve quien mira.

La página solo puede pedir los datos de una máquina suya: lo que se ejecuta es siempre el mismo programa, y nadie le pasa nada.

## Lo que no hace

- **Windows no se mide:** lo dice en la fila.
- **Una misma máquina puede aparecer dos veces,** si está dos veces en Pi, por ejemplo por Radius y como «This device».
- No guarda historia más allá de una hora ni manda avisos.
- No necesita Balancer. Si lo tenés, cada uno mide por su cuenta.

## Instalar

```sh
git clone https://github.com/ram4-dev/rstack-pi-roam-plugins
pi-roam plugin install ./rstack-pi-roam-plugins/plugins/pi-machine-usage
```

## Desarrollo

```sh
npm install --ignore-scripts
npm run check
npm test
sh test/bash32.sh /tmp/bash32 && BASH32_BIN=/tmp/bash32/bash npm test   # con el sh de macOS
CHROMIUM_BIN=/ruta/a/chromium npm run test:browser
CHROMIUM_BIN=/ruta/a/chromium npm run cost
```
