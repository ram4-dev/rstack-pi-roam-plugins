# Visuals

Los agentes contestan con un gráfico, un flujo o una comparación dentro del chat cuando se entiende mejor que leyendo, y acortan el texto.

- **Gráficos:** barras y líneas, de hasta cuatro series.
- **Flujos:** pasos que se bifurcan o vuelven atrás.
- **Comparaciones:** de dos a cuatro opciones con los mismos criterios, y cuál recomienda el agente.

El agente decide cuándo dibujar: no lo hace para un sí o no, una confirmación, uno o dos números ni una lista simple. También podés pedírselo o decirle que no.

## Qué cuida

- **Las barras arrancan en cero.** Una línea puede no hacerlo, y ahí lo dice. La unidad está siempre a la vista.
- **Un dato que falta dice «sin dato»** y no se confunde con un cero. Una línea se corta donde falta.
- **Si los datos no sirven para dibujar,** van como tabla o como texto, con el motivo.
- **Solo pasan texto y números,** con límites de tamaño (`visual.ts`). El agente no manda HTML ni código, y las direcciones se reemplazan por «[…]»: un dibujo no lleva a ningún lado.
- **Se mueve una sola vez,** cuando llega. Al recargar queda quieto, y con «reducir movimiento» también.
- **Sin ver el dibujo:** cada gráfico lleva un resumen y sus datos en una tabla para el lector de pantalla. Las series se distinguen también por su trazo.
- **Sigue el tema y la paleta** de cada persona.

## Dónde funciona

En la página de Pi, en computadora y celular, con los modelos que corren directo en Pi. Todavía no:

- con Claude Code, Codex, OpenCode ni Antigravity: ahí contestan en texto, como siempre;
- en la app Mobile, que muestra solo el nombre de la herramienta;
- en un subagente, que informa en texto. El informe de una sesión a su captain tampoco lleva el dibujo, así que el texto tiene que alcanzar solo.

## Apagarlo

En **Plugins**, para todo el Pi. Lo ya dibujado queda como texto: abrí el paso `show_visual` de esa respuesta.

## Cuánto cuesta

La herramienta suma unos 520 tokens a cada pedido, casi siempre leídos de la caché del modelo. Cada dibujo suma sus datos, que se cuentan dos veces: cuando el agente los manda y en la respuesta de la herramienta. También suma un paso más del modelo.

Con 20 preguntas inventadas y Claude Opus 5.6, dibujó en 10 de las 11 en que hacía falta y en ninguna de las otras 9. Donde dibujó, el texto bajó a menos de la mitad.

## Cómo está hecho

- `worker.ts`: la herramienta `show_visual`. Su descripción es toda la regla del agente: viaja en cada pedido, así que cada palabra se paga.
- `visual.ts`: lee lo que mandó el agente. La usan la página, para dibujarlo, y la herramienta, para decirlo en palabras.
- `visual-card.tsx` y los `*-view.tsx`: el dibujo, con los colores de Pi y sin bibliotecas.
- `arrival.ts`: por qué se mueve una sola vez.

El nombre de la herramienta queda guardado en cada conversación: si cambia, lo ya dibujado se ve como texto.

```sh
npm run check && npm test
CHROMIUM_BIN=/ruta/a/chromium npm run test:browser
```

`PI_ROAM_SHOTS` dice dónde van las capturas y `VISUALS_BESIDE`, la carpeta de otro plugin para probarlos juntos.
