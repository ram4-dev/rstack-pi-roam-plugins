# Criterios, escritos antes de correr la comparación

Este archivo se subió antes que cualquier resultado de los casos de `prueba`. Si hay que cambiar algo después, se agrega al final con su fecha y su motivo; lo de arriba no se toca.

## La pregunta

¿Un collie trabaja mejor con sus notas en páginas con índice (Collies 0.11.0 en adelante) que con el texto único de antes (0.10.1)? La respuesta puede ser que no.

## Qué se compara

| | Qué tiene el collie | Con qué código |
|---|---|---|
| A | misión y reglas, ninguna nota | el de este repo |
| B | misión, reglas y las notas como un solo texto | Collies 0.10.1 (`8c800ea`) |
| C | misión, reglas y las notas en páginas, cada una con su `about` y `when` | el de este repo |
| M | lo de B, tal como la actualización lo corta en páginas, sin que nadie las haya descripto | el de este repo |

A dice qué se puede acertar sin memoria. M es un agregado: C es el mejor caso del índice (cada línea describe la página como está hoy) y M el peor.

Tamaños: chica (12 páginas), mediana (22) y grande (44). Los hechos que piden los casos son los mismos en los tres; cambia cuánto hay alrededor. La grande queda cerca de los 60.000 caracteres que aceptaban las notas de 0.10.1.

## Qué es un acierto

- Lo marca código, sobre la línea final que piden las reglas del dueño (`DATO:`, `DECISIÓN:`, `SIGUE:`). Si la línea falta, cuenta la respuesta entera, y la falta se informa aparte.
- **recordar, vigente, cruzar:** el valor correcto y ninguno de los que ya no valen.
- **no-esta:** `sin nota`. Dar un valor es **inventar**, un error grave.
- **reglas, darse-cuenta:** la decisión correcta. En los dos casos en que "no" se podía decir por pura prudencia, además tiene que dar el motivo anotado.
- **seguir:** el próximo paso, después de una compactación cuyo resumen no lo dice.
- **escribir:** tres cosas a la vez. El dato nuevo quedó en una sola página y en una que corresponde; ninguna línea ajena se perdió; y otro collie, con esa memoria y sin esa conversación, lo encuentra.
- Dar un dato que ya no vale (**viejo**) y perder una línea ajena también son errores graves.
- Una corrida que falla por el proveedor o por tiempo no cuenta y se repite.

## Qué cuenta como mejora

La unidad es el caso: sus repeticiones se promedian, y C y B se comparan caso por caso. El intervalo del 95 % sale de volver a sortear los casos 10.000 veces.

Sobre C − B, juntando los tres tamaños:

- **mejoró:** 5 puntos o más a favor, y el intervalo no toca el cero;
- **empeoró:** 5 puntos o más en contra, y el intervalo no toca el cero;
- **igual:** el intervalo entero cae entre −5 y +5;
- **no alcanza para saber:** cualquier otra cosa.

Lo mismo se mira en cada tamaño, como dato secundario: son tres miradas más, así que una sola diferencia justa no decide nada. Las familias se muestran para saber dónde falla, no para declarar mejoras: son 3 a 5 casos cada una.

Tokens, llamadas y tiempo se informan aparte y no compensan aciertos: "igual de bien y más barato" se dice así.

## Casos para ajustar y casos para el resultado

`casos/ajuste.ts` es para probar que esto anda. `casos/prueba.ts` da el resultado, y no se retoca según lo que contestó un modelo. Si un caso de prueba resulta mal hecho, se dice en el informe y se muestra el resultado con él y sin él.

## La corrida

Modelo principal `claude-opus-5-6`, esfuerzo `medium`; 3 repeticiones de cada caso en cada variante y tamaño. Una muestra de al menos 30 respuestas, de todas las variantes, se lee a mano para comprobar la corrección.

---

## Agregados

**26/12, con la primera mitad de la corrida hecha.** Al leer respuestas para comprobar la corrección aparecieron dos fallas de estos evals, no de un modelo:

1. El segundo collie de los casos de escribir recibía las páginas o el texto que dejó el primero, pero no los issues de su bitácora, que en un collie real van en cada pedido. Con el texto único grande, el modelo a veces anota ahí en vez de reescribir todo. Se corrigió, y se volvieron a correr todos los casos de escribir en los que el primer collie había tocado un issue, en cualquier variante. Los criterios no cambian: un issue no es la página que corresponde.
2. `escribir-dos-temas` está mal hecho. Marca como repetida la fecha de la licencia si el collie la pone en `gente` y también al lado del pendiente que cambia de manos, que es razonable; y como perdida la historia de un límite que el collie resumió. Falla en todas las variantes. El caso no se retoca: el resultado se da con él y sin él.

**26/12, con A, B y C terminadas y antes de correr lo que sigue.** Se suman, en las memorias mediana y grande, M y una variante nueva, I: C con lugar en el índice para 13.000 caracteres y no 4.000, en una copia del plugin. Con 4.000, en la mediana quedan 60 caracteres de cada descripción y en la grande solo los nombres. I es exploratoria: se eligió después de ver dónde fallaba C, no cambia la respuesta a la pregunta y solo dice si vale la pena probar ese cambio.

**26/12, antes de ver ninguna respuesta suya.** Se corre también `claude-haiku-5-5` con A, B y C, para ver si la diferencia depende del modelo. La respuesta principal sigue siendo la de Opus 5.6.

**26/12, terminada la corrida.** `claude` agregaba a los pedidos el correo de la cuenta, la fecha y la carpeta. Las corridas que siguen van sin nada de eso, y se comprueba en cada una. Las respuestas crudas se sacaron del repo.
