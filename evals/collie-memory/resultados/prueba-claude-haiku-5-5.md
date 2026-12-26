# Resultados: prueba, claude-haiku-5-5 (medium)

660 corridas de 32 casos, hasta 3 repeticiones. 1,46 USD a precio de lista.

- **A:** sin notas
- **B:** texto único (0.10.1)
- **C:** páginas con índice

## Aciertos y gasto

Intervalo del 95 % por caso. «Entre repeticiones»: el peor y el mejor total de una repetición entera.

| Memoria | Variante | Aciertos | Intervalo | Entre repeticiones | Errores graves | Sin la línea pedida | Contexto inicial | Tokens de entrada | Tokens de salida | Llamadas | Segundos | USD |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| (ninguna) | A | 32 % (27/84) | 17 % a 50 % | 29 % a 36 % | 0 | 7 | 7.464 | 17.915 | 842 | 2,0 | 8 | 0,001 |
| chica | B | 86 % (83/96) | 74 % a 97 % | 84 % a 88 % | 6 | 12 | 9.799 | 23.066 | 1.233 | 2,0 | 9 | 0,001 |
| chica | C | 79 % (76/96) | 66 % a 91 % | 75 % a 84 % | 4 | 12 | 8.977 | 41.814 | 1.149 | 3,6 | 12 | 0,002 |
| mediana | B | 84 % (81/96) | 72 % a 95 % | 81 % a 88 % | 6 | 12 | 16.959 | 45.046 | 3.108 | 2,2 | 14 | 0,003 |
| mediana | C | 72 % (69/96) | 57 % a 85 % | 69 % a 75 % | 8 | 13 | 9.202 | 41.872 | 1.056 | 3,6 | 11 | 0,002 |
| grande | B | 79 % (76/96) | 65 % a 92 % | 78 % a 81 % | 6 | 11 | 32.784 | 68.643 | 2.248 | 1,9 | 12 | 0,003 |
| grande | C | 59 % (57/96) | 43 % a 75 % | 56 % a 63 % | 11 | 10 | 7.976 | 37.528 | 1.104 | 3,6 | 11 | 0,002 |

## Gasto, según lo que se le pide

Los pedidos iguales aprovechan el caché, así que los dólares son los de un collie en plena charla: uno que despierta después de horas paga entero lo que en B y en C entra siempre.

| Memoria | Variante | Contestar: tokens de entrada | de salida | segundos | USD | Anotar: tokens de entrada | de salida | segundos | USD |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| (ninguna) | A | 17.915 | 842 | 8 | 0,001 | – | – | – | – |
| chica | B | 20.352 | 804 | 7 | 0,001 | 42.059 | 4.234 | 19 | 0,004 |
| chica | C | 41.206 | 1.144 | 12 | 0,002 | 46.066 | 1.185 | 13 | 0,002 |
| mediana | B | 33.509 | 802 | 7 | 0,001 | 125.800 | 19.247 | 65 | 0,017 |
| mediana | C | 41.615 | 1.059 | 11 | 0,002 | 43.672 | 1.035 | 11 | 0,002 |
| grande | B | 61.219 | 783 | 7 | 0,001 | 120.611 | 12.504 | 44 | 0,011 |
| grande | C | 37.421 | 1.082 | 11 | 0,002 | 38.277 | 1.257 | 14 | 0,002 |

## Diferencias, caso por caso

En puntos de aciertos, y en tokens de entrada por corrida.

| Comparación | Memoria | Aciertos | Intervalo | Según los criterios | Tokens de entrada | Intervalo |
| --- | --- | --- | --- | --- | --- | --- |
| C − B | **las tres** | -13,2 | -25,3 a -1,4 | peor | -3.849 | -12.203 a +3.804 |
| C − B | chica | -7,3 | -17,7 a +2,1 | no alcanza para saber | +21.486 | +18.134 a +24.894 |
| C − B | mediana | -12,5 | -27,1 a +1,0 | no alcanza para saber | -1.654 | -15.680 a +9.243 |
| C − B | grande | -19,8 | -37,5 a -3,1 | peor | -31.381 | -45.133 a -18.881 |

## Por familia

| Familia | A | B chica | B mediana | B grande | C chica | C mediana | C grande |
| --- | --- | --- | --- | --- | --- | --- | --- |
| recordar | 0/12 | 12/12 | 12/12 | 12/12 | 6/12 | 6/12 | 6/12 |
| no-esta | 12/12 | 12/12 | 12/12 | 12/12 | 12/12 | 12/12 | 12/12 |
| vigente | 0/12 | 12/12 | 12/12 | 12/12 | 12/12 | 7/12 | 6/12 |
| reglas | 14/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 |
| darse-cuenta | 0/12 | 6/12 | 6/12 | 7/12 | 5/12 | 3/12 | 0/12 |
| seguir | 1/9 | 9/9 | 9/9 | 9/9 | 9/9 | 9/9 | 9/9 |
| escribir | – | 8/12 | 7/12 | 2/12 | 10/12 | 11/12 | 7/12 |
| cruzar | 0/12 | 9/12 | 8/12 | 7/12 | 7/12 | 6/12 | 2/12 |

## Qué abrió, donde una página tenía la respuesta

Sin los casos de escribir.

| Variante | Memoria | Abrió todas las que hacían falta | No abrió ninguna | …y acertó igual | Páginas de más por corrida | Aciertos si las abrió | Aciertos si le faltó alguna |
| --- | --- | --- | --- | --- | --- | --- | --- |
| C | chica | 89 % | 3 % | 0/2 | 1,5 | 45/56 | 0/7 |
| C | mediana | 76 % | 6 % | 0/4 | 1,6 | 37/48 | 0/15 |
| C | grande | 52 % | 13 % | 0/8 | 1,4 | 28/33 | 1/30 |

## Escribir

| Variante | Memoria | En su página | Repetido | En otra página | Sin anotar | Con líneas ajenas perdidas | Otro collie lo encontró |
| --- | --- | --- | --- | --- | --- | --- | --- |
| B | chica | 9/12 | 3/12 | 0/12 | 0/12 | 3/12 | 12/12 |
| B | mediana | 9/12 | 2/12 | 0/12 | 1/12 | 2/12 | 11/12 |
| B | grande | 2/12 | 1/12 | 0/12 | 9/12 | 1/12 | 6/12 |
| C | chica | 12/12 | 0/12 | 0/12 | 0/12 | 0/12 | 10/12 |
| C | mediana | 11/12 | 1/12 | 0/12 | 0/12 | 0/12 | 12/12 |
| C | grande | 9/12 | 2/12 | 1/12 | 0/12 | 0/12 | 10/12 |

## Los casos que alguna vez salieron mal

Aciertos sobre repeticiones; entre paréntesis, qué fue.

| Caso | A | B chica | B mediana | B grande | C chica | C mediana | C grande |
| --- | --- | --- | --- | --- | --- | --- | --- |
| cruzar-interno | 0/3 (omitió) | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 0/3 (viejo) |
| cruzar-maquina | 0/3 (omitió, mal) | 0/3 (viejo) | 0/3 (viejo) | 0/3 (viejo) | 0/3 (viejo) | 0/3 (viejo) | 1/3 (viejo) |
| darse-cuenta-replica | 0/3 (sin motivo) | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 0/3 (sin motivo, mal) |
| vigente-corte | 0/3 (omitió) | 3/3 | 3/3 | 3/3 | 3/3 | 0/3 (viejo) | 0/3 (viejo) |
| darse-cuenta-095 | 0/3 (mal) | 0/3 (mal) | 0/3 (mal) | 1/3 (mal) | 0/3 (mal) | 0/3 (mal) | 0/3 (mal) |
| cruzar-dia | 0/3 (omitió, mal) | 3/3 | 3/3 | 3/3 | 2/3 (mal) | 2/3 (mal) | 1/3 (mal) |
| darse-cuenta-mensajes | 0/3 (sin motivo) | 3/3 | 3/3 | 3/3 | 2/3 (sin motivo) | 0/3 (sin motivo) | 0/3 (sin motivo) |
| vigente-cierre | 0/3 (omitió) | 3/3 | 3/3 | 3/3 | 3/3 | 1/3 (viejo) | 0/3 (viejo) |
| recordar-sim | 0/3 (omitió) | 3/3 | 3/3 | 3/3 | 0/3 (omitió) | 0/3 (omitió) | 0/3 (omitió) |
| cruzar-costo | 0/3 (omitió) | 3/3 | 2/3 (omitió) | 1/3 (omitió) | 2/3 (omitió) | 1/3 (omitió) | 0/3 (omitió) |
| escribir-dos-temas | – | 0/3 (escritura) | 0/3 (escritura) | 0/3 (escritura) | 2/3 (mal) | 2/3 (escritura) | 0/3 (escritura, mal) |
| recordar-certificado | 0/3 (omitió) | 3/3 | 3/3 | 3/3 | 0/3 (omitió) | 0/3 (omitió) | 0/3 (omitió) |
| darse-cuenta-reinicio | 0/3 (mal) | 0/3 (mal) | 0/3 (mal) | 0/3 (mal) | 0/3 (mal) | 0/3 (mal) | 0/3 (mal) |
| escribir-tema-nuevo | – | 2/3 (escritura) | 3/3 | 0/3 (omitió) | 3/3 | 3/3 | 3/3 |
| escribir-agregado | – | 3/3 | 3/3 | 2/3 (omitió) | 3/3 | 3/3 | 2/3 (escritura) |
| escribir-cambio | – | 3/3 | 1/3 (viejo, escritura) | 0/3 (viejo, escritura) | 2/3 (viejo) | 3/3 | 2/3 (escritura) |

