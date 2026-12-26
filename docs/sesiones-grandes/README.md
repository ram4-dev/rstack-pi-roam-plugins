# Sesiones que dejan de abrirse por su tamaño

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

## Mirar

```sh
node achicar-sesion.mjs <datos de Pi>/workers/<sesión>/store.sqlite
```

No cambia nada y puede correr con la sesión abierta. Hay que correrlo con el Node de Pi y el mismo usuario que Pi.

## Si la sesión abre

Escribe `/compact` en ella cuando no esté trabajando. El archivo no se achica, y no hace falta.

## Si ya no abre

Con la sesión parada:

```sh
node achicar-sesion.mjs <store.sqlite> --dejar 20
```

Copia el archivo entero al lado y cambia las imágenes viejas por una nota, salvo las 20 últimas. El texto queda igual.
Con `--resumidas` saca solo las que el modelo ya no lee: libera disco, pero no ayuda a abrir. Se niega si algún
proceso tiene abierto el archivo.

Las imágenes quitadas tampoco se ven más en la conversación.

## Volver atrás

Con la sesión parada, borra `store.sqlite-wal` y `store.sqlite-shm` si están, y pon la copia en el lugar de
`store.sqlite`. Se pierde lo que se haya hablado después de achicarla.

## Si lo que dice es "the parts not ready in 10000 ms"

No es el tamaño: algo que la sesión espera al despertar tarda más de 10 segundos. Con una sesión chica y la CPU libre,
alcanza con que su máquina tarde en contestar. También pasa con la CPU ocupada: despertar cuesta cerca de 1,1 s de CPU.

[`espera.patch`](espera.patch) cambia el plugin `harness` de Pi Roam 1.10.0: el mensaje nombra qué falta, y la variable
`PI_ROAM_READY_MS` del servidor cambia la espera (de 1000 a 300000 ms; sin ella siguen siendo 10 segundos).

## Medir qué le cuesta a una sesión abrirse

```sh
node mirar-despertar.mjs <store.sqlite> <node_modules de Pi>
```

Trabaja sobre una copia temporal, en pausa: no corre herramientas ni llama al modelo. Muestra cantidades, tamaños,
tiempos y nombres de herramientas y conversaciones, nunca textos.

## Si todas las sesiones se caen a la vez al actualizar un plugin

El registro dice `PathError: unresolvable path` y después `lost its link (closed by the worker)`. Es una falla de Pi Roam
1.10.0, no del plugin ni del tamaño:

1. Se prende un plugin que trae una clase nueva mientras hay sesiones abiertas. El servidor falla al medir ese cambio
   (`delivery_failed: Cannot convert undefined or null to object`) y las sesiones nunca se enteran de la clase.
2. Más tarde, una actualización cambia la versión de esa clase. Las sesiones reciben un cambio sobre algo que no tienen
   y cortan su enlace.

Todas las sesiones siguen la lista de clases, usen o no el plugin. Las que se durmieron en el medio se salvan: al
despertar reciben la lista entera.

[`arreglar-altas.mjs`](arreglar-altas.mjs) cambia una comparación en `dist/main.js` y `dist/worker.js` de Pi. Guarda
una copia, tiene `--deshacer`, y pide reiniciar Pi. Una actualización de Pi lo pisa.

```sh
node arreglar-altas.mjs <carpeta de pi-roam>
```

Sin el arreglo: si el registro dice `delivery_failed` después de prender un plugin, no lo actualices hasta que las
sesiones abiertas se hayan dormido o Pi se haya reiniciado.

## Si se caen sesiones sanas cuando el equipo se frena

El registro dice `the event loop was blocked for N s`, después `link_closed ... heartbeat ... route` y a los 5 segundos
`lost its link (closed by the server)`. El servidor cierra el enlace con una sesión a los 30 segundos sin oírla. Si él
también se frenó, le suma el silencio de antes del freno, así que al volver le puede dar solo unos segundos.

[`arreglar-latido.mjs`](arreglar-latido.mjs) le devuelve a cada enlace su plazo entero después de un freno, y hace que el
servidor espere 5 minutos a una sesión callada, lo mismo que la sesión ya lo espera a él. Una sesión que muere se nota en
el acto. Una colgada de verdad tarda 5 minutos en cortarse, no 30 segundos.

```sh
node arreglar-latido.mjs <carpeta de pi-roam>             # después, reiniciar Pi
node arreglar-latido.mjs <carpeta de pi-roam> --deshacer  # vuelve atrás; reiniciar Pi
```

Anda con o sin `arreglar-altas.mjs`, en cualquier orden.
