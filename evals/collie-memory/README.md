# Evals de la memoria de los collies

Miden si un collie recuerda y decide mejor según cómo le llegan sus notas: sin notas (A), en un solo texto como hasta Collies 0.10.1 (B), en páginas con índice como hoy (C), en páginas con el cambio que estés probando (N), y en páginas recién migradas que nadie describió (M).

**Gastan** del cupo de la suscripción con la que esté abierto `claude` en esa máquina. Por eso no corren en el CI ni con `npm test`, y viven fuera de `plugins/`: no viajan con el plugin.

- Qué cuenta como acierto y como mejora: [criterios.md](criterios.md) y [criterios-2.md](criterios-2.md), escritos antes de correrlas.
- Lo que dio: [resultados/](resultados/).

## Correrlas

Hace falta Node 26.15.1, `claude` con la sesión abierta y el historial de git entero, porque B sale del commit de la 0.10.1. Primero, el Pi de prueba como dice [CONTRIBUTING](../../CONTRIBUTING.md#preparar-el-entorno), enlazado también acá:

```sh
PI="$(cd ../pi-roam/node_modules/@earendil-works && pwd)"   # desde la raíz del repo
for p in plugins/pi-captains evals/collie-memory; do mkdir -p "$p/node_modules"; ln -sfn "$PI" "$p/node_modules/@earendil-works"; done
```

Después, en esta carpeta:

```sh
npm run revisar                                            # sin modelo: los casos y la corrección están bien
npm run correr -- --casos ajuste --tamanos chica --tope 1  # una prueba chica
npm run correr -- --casos prueba --variantes A,B,C --repeticiones 3 --tope 90
npm run informe -- resultados/prueba-claude-opus-5-6.jsonl
```

| Opción | Qué elige | Si no se pone |
|---|---|---|
| `--casos` | `ajuste`, para probar; `nuevos`, 120 casos en seis mundos; `prueba`, los 32 primeros | `ajuste` |
| `--solo` | casos o familias, separados por comas | todos |
| `--variantes` | `A` sin notas, `B` texto único, `C` páginas con el plugin de `main`, `N` páginas con el de tu rama, `M` recién migradas | `A,B,C` |
| `--tamanos` | `chica,mediana,grande` | los tres |
| `--repeticiones` | cuántas veces cada caso | 1 |
| `--modelo`, `--esfuerzo` | los de `claude` | `claude-opus-5-6`, `medium` |
| `--tope` | dólares a precio de lista; una suscripción no los cobra | 3 |
| `--cupo-5h`, `--cupo-semana` | parte del cupo de la suscripción, de 0 a 1, en la que para | 0.8 y 0.5 |
| `--minutos` | cuánto empieza cosas nuevas antes de parar | sin límite |
| `--a-la-vez` | corridas juntas | 3 |
| `--main` | de qué rama sale `C` | `origin/main` |
| `--salida` | el archivo de resultados | `resultados/<casos>-<modelo>.jsonl` |

Cada corrida agrega una línea al archivo, y con el mismo archivo sigue donde quedó. Para también si la suscripción empieza a cobrar aparte. Si `TMPDIR` es una ruta larga, usá una corta: Pi abre ahí sus sockets.

**Al cambiar la memoria de Collies**, corré `--casos nuevos --variantes C,N`: `C` es el plugin de `main`, y `N` el de tu rama. Si `about` y `when` pasan a pedirse de otra forma, borrá `casos/indice.json`, dejalo en `{}` y corré `npm run describir`.

## Cómo está hecho

- `world.ts` levanta un Pi Roam de verdad con el plugin de cada versión, le da a cada collie su memoria por las mismas funciones que usan sus herramientas, y le habla.
- `provider/` y `bridge.ts` le pasan cada pedido, tal como lo armó Pi Roam, a `claude`, sin ninguna instrucción de Claude Code. Las herramientas que pide el modelo las corre Pi Roam.
- `casos/` tiene los hechos y las preguntas, todos inventados; `relleno.ts`, las páginas que agrandan la memoria; `corregir.ts` marca las respuestas, sin ningún modelo.

### Aislamiento

`aislar.ts` le da a cada corrida una configuración vacía de `claude`: sin instrucciones, memoria, hooks, skills, correo, fecha ni carpeta. Después lee el registro de lo que `claude` mandó de verdad. Si hay algo que no sea del collie, la corrida **falla y no se guarda**, con el motivo en pantalla.

La corrida del 26/12 es anterior a esto: ver sus [resultados](resultados/README.md#cuánto-creerle).

Las respuestas crudas (`resultados/*.jsonl`) quedan solo en tu disco. El repo es público: subí el informe, no los crudos.

### Lo que no es igual a un collie real

- `claude` agrega una línea que dice que es un agente de Claude, un contador de tokens y una herramienta que nunca se usa. Nada más: ver «Aislamiento».
- Lo que cambia del pedido a mitad de una corrida (el índice después de escribir, por ejemplo) le llega pegado al resultado de la herramienta.
- Los ids de la sesión se reemplazan por otros fijos, para que pedidos iguales aprovechen el caché.
- El collie no tiene máquina ni carpeta, así no puede buscar las respuestas en el disco. Las sesiones de su rebaño existen, pero no trabajan.
- El resumen de la compactación es fijo y no dice nada útil: es el peor caso, donde todo depende de la memoria.
- El formato de respuesta (`DATO: …`, o `sin nota`) está en las reglas del dueño de las tres variantes: le recuerda a todas que se puede decir que no está.
