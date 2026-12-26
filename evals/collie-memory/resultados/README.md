# ¿Mejoró la memoria de los collies? — 26/12/2026

**En aciertos, no: quedó igual o algo peor.** Con las páginas, el collie acertó 5 puntos menos que con el texto único (−4,9; intervalo del 95 %: −10,1 a −0,3). Queda justo debajo de los 5 que [los criterios](../criterios.md) pedían para decir «empeoró», así que el veredicto formal es **no alcanza para saber**. No hay ninguna señal de que haya mejorado en aciertos, y con un modelo más chico empeoró con claridad. Sí mejoró otra cosa: anotar cuesta mucho menos.

Opus 5.6 (medium), 32 casos inventados, 3 repeticiones. Todas las tablas: [prueba-claude-opus-5-6.md](prueba-claude-opus-5-6.md).

| Memoria | Variante | Aciertos | Entre repeticiones | Dio un dato viejo | Tokens que van siempre | Tokens de entrada, contestar | Anotar: tokens de salida |
|---|---|---|---|---|---|---|---|
| ninguna | A, sin notas | 35 % (29/84) | 32 a 36 % | 0 | 7.400 | 20.600 | – |
| chica, 6 mil caracteres | B, texto único | 97 % (93/96) | 97 a 97 % | 0 | 9.800 | 12.000 | 3.500 |
| | C, páginas | 95 % (91/96) | 94 a 97 % | 0 | 9.000 | 35.300 | 1.300 |
| mediana, 22 mil | B | 97 % (93/96) | 97 a 97 % | 0 | 16.900 | 21.900 | 10.700 |
| | C | 91 % (87/96) | 88 a 94 % | 3 | 9.200 | 34.700 | 1.200 |
| grande, 56 mil | B | 94 % (90/96) | 91 a 97 % | 0 | 32.800 | 40.000 | 6.000 |
| | C | 88 % (84/96) | 84 a 91 % | 8 | 7.900 | 33.500 | 1.400 |

## En qué falla C

- **No abre la página que hacía falta.** Donde la abrió, acertó 172 de 173. Donde le faltó alguna, 0 de 16.
- **Lo más grave: da un dato viejo con seguridad**, 11 veces contra ninguna en B. Pasa cuando la corrección quedó en otra página: lee la del tema, ve un dato y no busca más.
- A veces dice que no tiene anotado algo que sí tiene (4 de 36), si el dato está en una página de otro tema.

La causa que mejor lo explica es el **tope de 4.000 caracteres del índice**. Con estas descripciones, desde unas 15 páginas quedan 60 caracteres de cada una, y desde unas 27 quedan **solo los nombres**: el collie elige a ciegas.

## En qué va bien C

- **Anotar:** en la memoria mediana, 13 segundos contra 78. En la grande, B evitó reescribir todo en 6 de 12 veces y dejó el dato en las reglas o en un issue. C siempre anotó en páginas.
- **No inventó nunca**, y respetó todas las reglas y las órdenes escondidas en páginas. B también: ahí no hay diferencia.
- Lo que va en cada pedido no crece con la memoria.

Contestar, en cambio, le cuesta más: 3 llamadas en vez de 1,2 y el doble de tiempo.

## Dos agregados

Decididos después de ver lo de arriba o fuera de la pregunta principal, solo en las memorias mediana y grande.

| Variante | Mediana | Grande | Datos viejos |
|---|---|---|---|
| C, como está | 91 % | 88 % | 11 |
| **I: C con 13.000 caracteres para el índice** | 97 % | 95 % | 0 |
| M: páginas recién migradas, sin describir | 96 % | 90 % | 6 |

I acierta 4,9 puntos más que C (+1,0 a +9,7) y lo mismo que B, a cambio de unos 13.600 tokens más de entrada por corrida que C. Es una pista fuerte, no una prueba: se eligió mirando estos mismos casos.

## Con un modelo chico la diferencia es mayor

Haiku 5.5, los mismos casos: C acierta 13 puntos menos que B (−25 a −1), que según los criterios es **peor**. La distancia crece con la memoria: 7 puntos en la chica, 12 en la mediana y 20 en la grande, donde abrió todas las páginas que hacían falta solo la mitad de las veces. Tablas: [prueba-claude-haiku-5-5.md](prueba-claude-haiku-5-5.md).

En tres casos mide mal, igual en B y en C: dos dicen «hoy es martes» o «miércoles» y el modelo ve la fecha real, un sábado, y en `cruzar-maquina` nombra las otras máquinas al explicar. Sin ellos y sin `escribir-dos-temas` la diferencia es de 17 puntos (−30 a −4).

## Cuánto creerle

- **Corrida con datos ajenos presentes en las tres variantes.** `claude` agregaba a cada pedido el correo de la cuenta, la fecha, la carpeta y unas indicaciones generales suyas. Haiku sacó un nombre de ahí en 17 de 660 corridas, y a veces trató a esa persona como quien aprueba. En las 1.044 de Opus no aparece ninguna vez. Llegó igual a todas las variantes, pero ensucia. Desde entonces cada corrida va aislada y se comprueba; estos números no se repitieron.

- Son 32 casos. Alcanza para ver una diferencia de 5 a 10 puntos, no una de 2. Casi toda la desventaja de C sale de tres casos con la corrección en otra página: cuánto pesa en la vida real depende de cuán seguido pase.
- **Un caso está mal hecho**, `escribir-dos-temas`: con Opus falla en todas las variantes. Sin él, C − B da −5,0 (−10,8 a −0,4), que cruza la raya de «peor». El resultado está sobre esa raya y así hay que leerlo.
- Se leyeron a mano 50 respuestas acertadas o sin memoria al azar, y todas las fallas menos las del caso anterior. Aparecieron dos aciertos marcados como falla, en `seguir-lote-largo`: uno de C grande y uno de M grande. No se retocaron; con el primero corregido, C − B da −4,5.
- C es el mejor caso del índice: cada descripción se escribió mirando la página como está hoy. En un collie real envejecen.
- Las corridas compartieron la máquina con otros trabajos: los segundos son aproximados.
- No se midió: memorias de más de 60.000 caracteres (que B no admite), páginas fijadas, muchas compactaciones seguidas, ni un collie trabajando días.

## Qué cambiar primero

1. **Más lugar para el índice** (`INDEX_MAX` en `wiki-marks.ts`): es lo único con un dato a favor, el de la variante I. Conviene confirmarlo con casos nuevos.
2. **Que el dato viejo se corrija donde está:** al anotar un cambio en una página, buscar y arreglar las otras que dicen lo de antes. Las 11 respuestas viejas de Opus salen de ahí.
3. **Una herramienta para buscar en el texto de las páginas:** hoy solo se puede elegir por el índice, y los datos anotados al pasar se pierden.

La 2 y la 3 no se midieron.
