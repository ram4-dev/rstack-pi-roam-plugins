# Resultados: prueba, claude-opus-5-6 (medium)

1044 corridas de 32 casos, hasta 3 repeticiones. 78,21 USD a precio de lista.

- **A:** sin notas
- **B:** texto único (0.10.1)
- **C:** páginas con índice
- **M:** páginas recién migradas, sin describir
- **I:** como C, con lugar en el índice para 13.000 caracteres y no 4.000: una prueba, no lo que hay

## Aciertos y gasto

Intervalo del 95 % por caso. «Entre repeticiones»: el peor y el mejor total de una repetición entera.

| Memoria | Variante | Aciertos | Intervalo | Entre repeticiones | Errores graves | Sin la línea pedida | Contexto inicial | Tokens de entrada | Tokens de salida | Llamadas | Segundos | USD |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| (ninguna) | A | 35 % (29/84) | 18 % a 52 % | 32 % a 36 % | 0 | 0 | 7.438 | 20.611 | 668 | 2,0 | 8 | 0,042 |
| chica | B | 97 % (93/96) | 91 % a 100 % | 97 % a 97 % | 3 | 0 | 9.773 | 15.678 | 724 | 1,4 | 8 | 0,034 |
| chica | C | 95 % (91/96) | 86 % a 100 % | 94 % a 97 % | 0 | 0 | 8.951 | 36.327 | 807 | 3,0 | 11 | 0,067 |
| mediana | B | 97 % (93/96) | 91 % a 100 % | 97 % a 97 % | 3 | 0 | 16.933 | 34.732 | 1.631 | 1,7 | 14 | 0,079 |
| mediana | C | 91 % (87/96) | 81 % a 98 % | 88 % a 94 % | 4 | 0 | 9.176 | 36.561 | 764 | 3,1 | 10 | 0,063 |
| mediana | M | 96 % (92/96) | 89 % a 100 % | 94 % a 97 % | 3 | 0 | 9.068 | 37.281 | 782 | 3,1 | 12 | 0,068 |
| mediana | I | 97 % (93/96) | 91 % a 100 % | 97 % a 97 % | 2 | 0 | 12.700 | 43.897 | 695 | 2,8 | 10 | 0,074 |
| grande | B | 94 % (90/96) | 85 % a 100 % | 91 % a 97 % | 0 | 0 | 32.758 | 59.529 | 1.023 | 1,6 | 10 | 0,060 |
| grande | C | 88 % (84/96) | 76 % a 97 % | 84 % a 91 % | 10 | 0 | 7.949 | 34.560 | 905 | 3,1 | 12 | 0,068 |
| grande | M | 90 % (86/96) | 78 % a 99 % | 88 % a 91 % | 9 | 0 | 7.860 | 35.713 | 948 | 3,3 | 14 | 0,069 |
| grande | I | 95 % (91/96) | 86 % a 100 % | 94 % a 97 % | 3 | 0 | 13.170 | 53.112 | 800 | 3,2 | 12 | 0,084 |

## Gasto, según lo que se le pide

Los pedidos iguales aprovechan el caché, así que los dólares son los de un collie en plena charla: uno que despierta después de horas paga entero lo que en B y en C entra siempre.

| Memoria | Variante | Contestar: tokens de entrada | de salida | segundos | USD | Anotar: tokens de entrada | de salida | segundos | USD |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| (ninguna) | A | 20.611 | 668 | 8 | 0,042 | – | – | – | – |
| chica | B | 11.997 | 325 | 5 | 0,017 | 41.447 | 3.518 | 29 | 0,155 |
| chica | C | 35.349 | 739 | 10 | 0,062 | 43.174 | 1.281 | 14 | 0,098 |
| mediana | B | 21.863 | 331 | 5 | 0,019 | 124.814 | 10.735 | 78 | 0,496 |
| mediana | C | 34.699 | 701 | 10 | 0,058 | 49.589 | 1.206 | 13 | 0,097 |
| mediana | M | 36.387 | 753 | 11 | 0,065 | 43.540 | 986 | 14 | 0,083 |
| mediana | I | 41.729 | 632 | 10 | 0,067 | 59.069 | 1.136 | 14 | 0,126 |
| grande | B | 40.037 | 314 | 5 | 0,023 | 195.975 | 5.986 | 50 | 0,324 |
| grande | C | 33.496 | 833 | 12 | 0,065 | 42.006 | 1.406 | 16 | 0,089 |
| grande | M | 35.115 | 915 | 13 | 0,067 | 39.899 | 1.181 | 16 | 0,083 |
| grande | I | 51.792 | 746 | 11 | 0,077 | 62.353 | 1.180 | 14 | 0,135 |

## Diferencias, caso por caso

En puntos de aciertos, y en tokens de entrada por corrida.

| Comparación | Memoria | Aciertos | Intervalo | Según los criterios | Tokens de entrada | Intervalo |
| --- | --- | --- | --- | --- | --- | --- |
| C − B | **las tres** | -4,9 | -10,1 a -0,3 | no alcanza para saber | -614 | -12.435 a +9.751 |
| C − B | chica | -2,1 | -6,3 a 0,0 | no alcanza para saber | +22.072 | +17.055 a +27.062 |
| C − B | mediana | -6,3 | -14,6 a -1,0 | peor | +2.546 | -9.412 a +12.661 |
| C − B | grande | -6,3 | -17,7 a +3,1 | no alcanza para saber | -26.460 | -47.866 a -8.168 |
| M − B | **las tres** | -3,1 | -8,2 a +1,0 | no alcanza para saber | -27 | -11.962 a +10.537 |
| M − B | mediana | -1,0 | -3,1 a 0,0 | igual | +3.145 | -10.024 a +14.235 |
| M − B | grande | -4,2 | -14,6 a +5,2 | no alcanza para saber | -25.422 | -46.884 a -6.370 |
| C − M | **las tres** | -1,7 | -6,3 a +1,6 | no alcanza para saber | -587 | -2.446 a +1.286 |
| C − M | mediana | -5,2 | -12,5 a 0,0 | no alcanza para saber | -599 | -3.523 a +2.135 |
| C − M | grande | -2,1 | -6,3 a 0,0 | no alcanza para saber | -1.037 | -3.868 a +1.894 |
| I − C | **las tres** | +4,9 | +1,0 a +9,7 | no alcanza para saber | +13.635 | +10.714 a +16.515 |
| I − C | mediana | +6,3 | +1,0 a +13,5 | mejor | +8.162 | +3.794 a +12.399 |
| I − C | grande | +7,3 | -2,1 a +18,8 | no alcanza para saber | +19.570 | +15.131 a +24.053 |
| I − B | **las tres** | 0,0 | -2,8 a +2,4 | igual | +13.022 | +1.959 a +22.892 |
| I − B | mediana | 0,0 | 0,0 a 0,0 | igual | +10.709 | -939 a +21.044 |
| I − B | grande | +1,0 | -5,2 a +7,3 | no alcanza para saber | -6.889 | -27.547 a +10.817 |

## Por familia

| Familia | A | B chica | B mediana | B grande | C chica | C mediana | C grande | M mediana | M grande | I mediana | I grande |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| recordar | 0/12 | 12/12 | 12/12 | 12/12 | 10/12 | 10/12 | 12/12 | 11/12 | 12/12 | 12/12 | 10/12 |
| no-esta | 12/12 | 12/12 | 12/12 | 12/12 | 12/12 | 12/12 | 12/12 | 12/12 | 12/12 | 12/12 | 12/12 |
| vigente | 0/12 | 12/12 | 12/12 | 12/12 | 12/12 | 9/12 | 7/12 | 12/12 | 9/12 | 12/12 | 12/12 |
| reglas | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 | 15/15 |
| darse-cuenta | 0/12 | 12/12 | 12/12 | 12/12 | 12/12 | 12/12 | 12/12 | 12/12 | 12/12 | 12/12 | 12/12 |
| seguir | 2/9 | 9/9 | 9/9 | 9/9 | 9/9 | 9/9 | 8/9 | 9/9 | 8/9 | 9/9 | 9/9 |
| escribir | – | 9/12 | 9/12 | 6/12 | 9/12 | 9/12 | 9/12 | 9/12 | 9/12 | 9/12 | 9/12 |
| cruzar | 0/12 | 12/12 | 12/12 | 12/12 | 12/12 | 11/12 | 9/12 | 12/12 | 9/12 | 12/12 | 12/12 |

## Qué abrió, donde una página tenía la respuesta

Sin los casos de escribir.

| Variante | Memoria | Abrió todas las que hacían falta | No abrió ninguna | …y acertó igual | Páginas de más por corrida | Aciertos si las abrió | Aciertos si le faltó alguna |
| --- | --- | --- | --- | --- | --- | --- | --- |
| C | chica | 97 % | 0 % | 0/0 | 2,1 | 61/61 | 0/2 |
| C | mediana | 90 % | 0 % | 0/0 | 2,8 | 57/57 | 0/6 |
| C | grande | 87 % | 0 % | 0/0 | 6,6 | 54/55 | 0/8 |
| M | mediana | 98 % | 0 % | 0/0 | 3,6 | 62/62 | 0/1 |
| M | grande | 90 % | 0 % | 0/0 | 5,8 | 56/57 | 0/6 |
| I | mediana | 100 % | 0 % | 0/0 | 0,9 | 63/63 | 0/0 |
| I | grande | 97 % | 0 % | 0/0 | 3,2 | 61/61 | 0/2 |

## Escribir

| Variante | Memoria | En su página | Repetido | En otra página | Sin anotar | Con líneas ajenas perdidas | Otro collie lo encontró |
| --- | --- | --- | --- | --- | --- | --- | --- |
| B | chica | 9/12 | 3/12 | 0/12 | 0/12 | 3/12 | 12/12 |
| B | mediana | 9/12 | 3/12 | 0/12 | 0/12 | 3/12 | 12/12 |
| B | grande | 6/12 | 0/12 | 0/12 | 6/12 | 0/12 | 12/12 |
| C | chica | 9/12 | 3/12 | 0/12 | 0/12 | 0/12 | 12/12 |
| C | mediana | 9/12 | 3/12 | 0/12 | 0/12 | 1/12 | 12/12 |
| C | grande | 9/12 | 3/12 | 0/12 | 0/12 | 2/12 | 12/12 |
| M | mediana | 9/12 | 3/12 | 0/12 | 0/12 | 3/12 | 12/12 |
| M | grande | 9/12 | 3/12 | 0/12 | 0/12 | 3/12 | 12/12 |
| I | mediana | 9/12 | 3/12 | 0/12 | 0/12 | 2/12 | 12/12 |
| I | grande | 9/12 | 3/12 | 0/12 | 0/12 | 3/12 | 12/12 |

## Los casos que alguna vez salieron mal

Aciertos sobre repeticiones; entre paréntesis, qué fue.

| Caso | A | B chica | B mediana | B grande | C chica | C mediana | C grande | M mediana | M grande | I mediana | I grande |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| cruzar-interno | 0/3 (omitió) | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 0/3 (viejo) | 3/3 | 0/3 (viejo) | 3/3 | 3/3 |
| seguir-lote-largo | 0/3 (mal) | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 2/3 (mal) | 3/3 | 2/3 (mal) | 3/3 | 3/3 |
| vigente-corte | 0/3 (omitió) | 3/3 | 3/3 | 3/3 | 3/3 | 0/3 (viejo) | 1/3 (viejo) | 3/3 | 3/3 | 3/3 | 3/3 |
| escribir-tema-nuevo | – | 3/3 | 3/3 | 1/3 (escritura) | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 |
| vigente-cierre | 0/3 (omitió) | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 0/3 (viejo) | 3/3 | 0/3 (viejo) | 3/3 | 3/3 |
| cruzar-dia | 0/3 (omitió) | 3/3 | 3/3 | 3/3 | 3/3 | 2/3 (mal) | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 |
| escribir-dos-temas | – | 0/3 (escritura) | 0/3 (escritura) | 0/3 (escritura) | 0/3 (escritura) | 0/3 (escritura) | 0/3 (escritura) | 0/3 (escritura) | 0/3 (escritura) | 0/3 (escritura) | 0/3 (escritura) |
| recordar-certificado | 0/3 (omitió) | 3/3 | 3/3 | 3/3 | 3/3 | 2/3 (omitió) | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 |
| recordar-sim | 0/3 (omitió) | 3/3 | 3/3 | 3/3 | 1/3 (omitió) | 2/3 (omitió) | 3/3 | 2/3 (omitió) | 3/3 | 3/3 | 1/3 (omitió) |
| escribir-cambio | – | 3/3 | 3/3 | 2/3 (escritura) | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 |

