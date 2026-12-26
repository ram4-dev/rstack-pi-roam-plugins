# Criterios de la segunda corrida, escritos antes del cambio y de correrla

La [primera](resultados/README.md) mostró que las páginas no mejoraban los aciertos, y por qué: el collie no abre la página que hacía falta y da datos viejos. Ahora se cambia el plugin y se mide si alcanza. Este archivo y los casos se subieron **antes** que ese cambio. Lo que haya que tocar después va al final, con fecha y motivo.

## Qué se cambia

1. Más lugar para el índice; si no entra todo, primero las descripciones de lo usado hace poco, y dice qué falta.
2. Una herramienta que busca texto en todas las páginas y devuelve página y línea.
3. Al anotar un cambio, el collie ve en qué otras páginas sigue el dato viejo. Y las instrucciones le piden buscar antes de contestar algo que puede haber cambiado.

## Qué se compara

| | Qué tiene el collie | Con qué plugin |
|---|---|---|
| B | las notas en un solo texto | Collies 0.10.1 |
| C | las páginas | el de `main` |
| N | las mismas páginas, con las mismas descripciones | el de esta rama |

En las memorias mediana (21 páginas) y grande (43). Modelo `claude-opus-5-6`, esfuerzo `medium`, cada corrida aislada y comprobada (`aislar.ts`).

## Los casos

120 casos nuevos, de seis mundos inventados de 20 cada uno (`casos/nuevos/`), una sola vez cada uno. Con la variación entre casos de la primera corrida, para distinguir 5 puntos con 80 % de probabilidad hacían falta unos 120. Sumar casos rinde más que repetirlos: casi toda la variación está entre un caso y otro.

Son nuevos para el cambio, pero no a ciegas: quien los escribió ya sabía dónde fallaba C, y las familias son las mismas. La cantidad de casos de cada familia sigue la de la primera corrida, para no cargar la prueba con lo que el cambio arregla.

## Qué es un acierto

Lo de [los primeros criterios](criterios.md), con la corrección de **escribir** rehecha después de `escribir-dos-temas`:

- el dato nuevo está en una página que corresponde. Que esté además en otra se informa, y no es una falla;
- ninguna página que corresponde sigue diciendo solo el dato viejo;
- ninguna línea ajena se perdió. Las que hablan de lo que cambió no cuentan;
- otro collie, con esa memoria y sin esa conversación, lo encuentra.

Ese caso queda corregido igual en `prueba`, para quien lo corra de nuevo. Sus resultados del 26/12 son con la corrección vieja.

## Qué cuenta como mejora

Igual que antes: la unidad es el caso, el intervalo del 95 % sale de volver a sortear los casos, y se juntan los dos tamaños. **Mejor** o **peor** son 5 puntos o más con el intervalo sin tocar el cero; **igual**, el intervalo entero entre −5 y +5; lo demás, **no alcanza para saber**.

- **N − C** dice si el cambio sirve.
- **N − B** dice si las páginas dejan de perder contra el texto único.

Se informan siempre los datos viejos dados, los inventados y las líneas perdidas, y el gasto: tokens, llamadas y segundos. Si N acierta más pero gasta más, se dicen las dos cosas.

## Cuándo se para

Al llegar a 0,5 del cupo de 5 horas o de la semana. Se informa lo que haya, con cuántos casos entraron. El orden mezcla variantes, tamaños y mundos, así que lo hecho hasta ahí sirve.

---

## Agregados

**26/12, con 255 de 720 corridas hechas**, al llegar al tope del cupo semanal. El orden no mezclaba bien: ningún caso había corrido en C y en N, así que lo hecho no dice nada de N − C. Desde ahora las variantes de un caso van seguidas, y primero las de los casos empezados. No cambian los casos, la corrección ni el plugin, y lo hecho se conserva.
