# Dictado

Hablar en vez de escribir, en el cuadro de cualquier sesión. Tocás el micrófono, hablás, y el texto entra donde está el cursor para que lo revises. **Nunca se envía solo.**

![Escuchando, con el nivel de la voz](docs/escuchando.webp)

| Escrito, y qué sacó | En el celular |
|---|---|
| ![El texto en el cuadro y debajo: Saqué «eh», «y». Volver al original](docs/escrito.webp) | ![El celular mientras escucha](docs/celular.webp) |

Las frases de las capturas son inventadas.

## Qué necesita

- **Una máquina tuya sumada a Pi** con [Hex](https://github.com/anomalyco/hex) o [ArgenHex](https://github.com/ram4-dev/ArgenHex) y un modelo de voz descargado, en macOS o Linux. Se probó en Linux, con Hex 3.9.1 y la limpieza de ArgenHex; en macOS, todavía no.
- **Pi por HTTPS** o en `localhost`: el navegador no da el micrófono de otra forma.
- Para limpiar el texto, el modelo `cleanup-es` de ArgenHex en esa máquina. Sin él dicta igual, sin limpiar.

El plugin viene apagado. Después de prenderlo, cada persona elige su máquina en **Preferencias → Dictado**.

## Cómo se usa

- **Tocar** para empezar y tocar de nuevo para terminar, o **mantener apretado** mientras hablás.
- **Teclado:** `⌘⌥V` en Mac, `Ctrl+Alt+V` en el resto. Se cambia en Atajos de teclado.
- **Escape** (o Cancelar) tira lo grabado.
- Una grabación dura hasta 10 minutos.

## Qué saca al limpiar

El modelo de ArgenHex propone y un freno decide. Solo deja sacar:

- sonidos entre pausas: "eh", "mmm";
- muletillas sueltas: "bueno," o "a ver," al empezar, ", viste", ", digamos,";
- algo dicho dos veces porque quedó por la mitad: "si el, si el worker" → "si el worker".

Nunca saca un "no", un número, ni una palabra que no vuelva a estar enseguida. Por eso **una corrección en voz alta queda entera** ("la de Mail, no, perdón, la del Inbox"): desarmarla obliga a borrar justo eso. Debajo del cuadro dice qué sacó, y un toque vuelve al original. Se apaga en Preferencias. En inglés no limpia.

## Tus palabras

![Preferencias, Dictado: máquina, modelo, idioma, limpiar y tus palabras](docs/ajustes.webp)

Cada una dice cómo se escribe y qué se oye en su lugar: `PR` ← `pi ar`. Se aplican antes de limpiar. Trae cuatro de ejemplo y son de cada persona.

## Si la máquina no responde

![La máquina no tiene Hex: la grabación está guardada, Reintentar o Descartar](docs/guardada.webp)

Se sabe en 2 segundos, mientras hablás, y lo grabado no se pierde: queda en la página para **Reintentar** o **Descartar**. Vive en la memoria de esa pestaña, así que recargarla o cerrarla la borra.

En "Si no responde" se puede elegir otra máquina, que se usa sola cuando falla la primera. Viene en Ninguna.

## Privacidad

- El audio va del navegador al servidor de Pi y de ahí a la máquina elegida, por la conexión que Pi ya tiene con ella. **No se abre ningún puerto.**
- En la máquina es un archivo de una carpeta temporal que solo su cuenta puede leer, y se borra apenas se transcribe. Si la máquina se apaga justo en ese momento, lo borra el próximo dictado.
- No se guarda en Pi ni va a sus registros, y nadie puede pedir el dictado de otra persona. Cada uno usa solo las máquinas que ya podía usar.
- En Hex no cambia nada: ni sus ajustes, ni el modelo elegido, ni su historial. Si está ocupado con un dictado propio, espera su turno.
- El plugin corre ahí siempre los mismos comandos. Lo que decís nunca forma parte de uno.

## Para otros cuadros

`contract.web.ts` ofrece dos piezas para el editor de cualquier plugin, como un mail o un chat: `Dictate`, el micrófono, y `DictationLine`, su renglón. Reciben cómo escribir en ese cuadro; el resto es igual. Con Dictado apagado no dibujan nada.

## Desarrollo

`machine.ts` son los comandos, `brake.ts` el freno y `takes.ts` lo que pasa en la página. `test/phrases*.txt` son las frases con que se mide el freno: entre llaves va lo único que puede desaparecer.
