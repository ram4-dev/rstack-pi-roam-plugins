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
