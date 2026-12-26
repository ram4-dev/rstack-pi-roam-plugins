# Sesiones que no abren o se caen

Herramientas y arreglos para Pi Roam 1.10.0. Todos los números son de pruebas con datos inventados.

## Si pesa mucho lo que tiene en contexto

Lo que pesa no es el archivo: son las imágenes que siguen **en contexto**, las leídas después del último resumen. Al
despertar, la sesión las carga todas juntas y arma con ellas un pedido al modelo. Medido en Pi Roam 1.10.0, con
imágenes de 0,55 MB y un modelo de mentira que rechaza pedidos de más de 32 MB, como el de Anthropic:

| Archivo | Imágenes en contexto | Memoria máxima del proceso |
| --- | --- | --- |
| 61 MB | 60 MB | 516 MB |
| 102 MB | 101 MB | 792 MB |
| 132 MB | 132 MB | 996 MB |
| 201 MB | 200 MB | 1344 MB |
| 132 MB, ya resumida | 5,5 MB | 180 MB |
| 132 MB, con `/compact` como lo primero al despertar | 132 MB, después 5,5 MB | 372 MB |

### Mirar

```sh
node achicar-sesion.mjs <datos de Pi>/workers/<sesión>/store.sqlite
```

No cambia nada y puede correr con la sesión abierta. Hay que correrlo con el Node de Pi y el mismo usuario que Pi.

### Si la sesión abre

Escribe `/compact` en ella cuando no esté trabajando. El archivo no se achica, y no hace falta.

### Si ya no abre

Con la sesión parada:

```sh
node achicar-sesion.mjs <store.sqlite> --dejar 20
```

Copia el archivo entero al lado y cambia las imágenes viejas por una nota, salvo las 20 últimas. El texto queda igual.
Con `--resumidas` saca solo las que el modelo ya no lee: libera disco, pero no ayuda a abrir. Se niega si algún
proceso tiene abierto el archivo.

Las imágenes quitadas tampoco se ven más en la conversación.

### Volver atrás

Con la sesión parada, borra `store.sqlite-wal` y `store.sqlite-shm` si están, y pon la copia en el lugar de
`store.sqlite`. Se pierde lo que se haya hablado después de achicarla.

## Si lo que dice es "the parts not ready in 10000 ms"

No es el tamaño: algo que la sesión espera al despertar tarda más de 10 segundos. Con una sesión chica y la CPU libre,
alcanza con que su máquina tarde en contestar. También pasa con la CPU ocupada: despertar cuesta cerca de 1,1 s de CPU.

[`arreglar-pi.mjs`](#los-arreglos) hace que el mensaje nombre qué falta y que espere 30 segundos. La variable
`PI_ROAM_READY_MS` del servidor lo cambia (de 1000 a 300000 ms).

## Medir qué le cuesta a una sesión abrirse

```sh
node mirar-despertar.mjs <store.sqlite> <node_modules de Pi>
```

Trabaja sobre una copia temporal, en pausa: no corre herramientas ni llama al modelo. Muestra cantidades, tamaños,
tiempos y nombres de herramientas y conversaciones, nunca textos.

## Si todas las sesiones se caen a la vez al actualizar un plugin

El registro dice `PathError: unresolvable path` y después `lost its link (closed by the worker)`. Es una falla de Pi Roam,
no del plugin ni del tamaño:

1. Se prende un plugin que trae una clase nueva mientras hay sesiones abiertas. El servidor falla al medir ese cambio
   (`delivery_failed: Cannot convert undefined or null to object`) y las sesiones nunca se enteran de la clase.
2. Más tarde, una actualización cambia la versión de esa clase. Las sesiones reciben un cambio sobre algo que no tienen
   y cortan su enlace.

Todas las sesiones siguen la lista de clases, usen o no el plugin. Las que se durmieron en el medio se salvan: al
despertar reciben la lista entera.

Lo corrige [`arreglar-pi.mjs`](#los-arreglos). Sin el arreglo: si el registro dice `delivery_failed` después de prender
un plugin, no lo actualices hasta que las sesiones abiertas se hayan dormido o Pi se haya reiniciado.

## Si se caen sesiones sanas cuando el equipo se frena

El registro dice `the event loop was blocked for N s`, después `link_closed ... heartbeat ... route` y a los 5 segundos
`lost its link (closed by the server)`. El servidor cierra el enlace con una sesión a los 30 segundos sin oírla. Si él
también se frenó, le suma el silencio de antes del freno, así que al volver le puede dar solo unos segundos.

[`arreglar-pi.mjs`](#los-arreglos) le devuelve a cada enlace su plazo entero después de un freno, y hace que el
servidor espere 5 minutos a una sesión callada, lo mismo que la sesión ya lo espera a él. Una sesión que muere se nota en
el acto. Una colgada de verdad tarda 5 minutos en cortarse, no 30 segundos.

`bash mirar-freno.sh <pid del servidor>` dice en qué espera el servidor cuando se frena. Solo lee.

En una medición de casi dos horas en un equipo con disco mecánico, el hilo principal esperó al disco en el 2 % de los
segundos, con dos tercios de esas esperas juntas en 20 minutos. La peor racha, de 20 segundos, fue sin nada del servidor
en swap y sin traer páginas de memoria: era el disco saturado, no el swap del servidor. El swap creció después, dentro
del mismo rato. SQLite corre en ese hilo, así que cualquier espera del disco frena a todo el servidor.

## Los arreglos

| Falla | 1.10.0 | 1.11.0 | 1.12.0 |
| --- | --- | --- | --- |
| Todas se caen al actualizar un plugin | Sí | Sí | El caso conocido, corregido |
| Un freno corta sesiones sanas | Sí | Sí | Sí |
| Espera fija de 10 segundos | Sí | Sí | Sí |

En 1.10.0 está probado; en 1.12.0 se reprodujo el corte por un freno, y lo demás se miró en el código.

[`arreglar-pi.mjs`](arreglar-pi.mjs) pone los tres juntos. Solo acepta 1.10.0, donde se probó, y si algún archivo no es
como lo conoce no cambia ninguno. Una actualización de Pi los pisa.

```sh
node arreglar-pi.mjs <carpeta de pi-roam> [--mirar | --deshacer]
```

También reconoce los tres puestos por separado, con los programas de antes:

- `--mirar` los da por arreglados. En `runtime.ts` avisa que la espera es de 10 segundos si no está `PI_ROAM_READY_MS`.
- `--deshacer` deja los archivos como vinieron con Pi.
- Sin opciones los lleva a la forma de ahora: 30 segundos aunque no esté la variable. No es urgente, y pide reiniciar.

[`aplicar-con-guardia.sh`](aplicar-con-guardia.sh) los aplica, reinicia Pi con el mismo puerto y entorno, y mira que
vuelva. Si no vuelve, los deshace y reinicia otra vez. Si no hay nada que aplicar, no reinicia. Reiniciar
corta los procesos de sesión; las que trabajaban retoman cuando Pi vuelve. Se corre con el usuario de Pi, desde una terminal del equipo, no desde una sesión:

```sh
setsid nohup bash aplicar-con-guardia.sh <install>/current > ~/arreglo-pi.log 2>&1 < /dev/null &
```

[`upstream/latido.md`](upstream/latido.md) tiene lo necesario para informar a Pi Roam la que falta: el corte por un freno.
