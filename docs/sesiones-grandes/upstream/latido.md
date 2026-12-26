# El latido después de un freno

Para informarlo en https://github.com/earendil-works/pi/issues/new?template=bug.yml. Sus reglas piden que el issue lo
escriba una persona, en inglés y en menos de una pantalla.

## Los hechos, para contarlos con tus palabras

1. **Qué se ve:** cuando el equipo se frena, por ejemplo por un disco lento, Pi corta sesiones sanas y las reinicia.
2. **En el registro:** `the event loop was blocked for N s`, enseguida `link_closed` por `heartbeat`, y `lost its link`.
3. **Paso 1:** con una sesión abierta y quieta, `kill -STOP` a su proceso (`worker.js`) y esperar 20 segundos.
4. **Paso 2:** `kill -STOP` al servidor, esperar 20 segundos y `kill -CONT` al servidor.
5. **Paso 3:** no tocar la sesión todavía: a los pocos segundos el servidor corta su enlace. Se esperaba que, después de
   su propio freno, le diera tiempo de contestar.
6. **Versiones probadas:** Pi Roam 1.10.0 y 1.12.0, con Node 26.15.1 en Linux.

## El comentario técnico, para pegar debajo del issue

Dice que lo revisó una persona: va solo después de leerlo.

```markdown
_This comment was written by an AI agent and reviewed by a person._

**Cause:** `Channel.tick`, `packages/chord/src/link/channel.ts:168` (v1.12.0, same on `main` at 8af3093b):

    if (paused > 0) this.#lastReceived = Math.min(this.#lastReceived + paused, now - ping);

The host's own pause is not counted, but the silence from before it is. When both sides stall together, a worker that
was silent for 20 s before the pause has 10 s left after it. A ping already sent is not sent again. The design doc
describes this rule, so this asks to reconsider it for that case.

**Possible change:** after a pause, start at `ping` ms of silence and ping again:

    if (paused > 0) {
        this.#lastReceived = now - ping;
        this.#pinged = false;
    }

A live peer then always gets `close - ping` (15 s), and a dead one is still found in that time. The cost: a host that
keeps stalling notices a dead peer later.

**Tested** with Chord 1.12.0 alone, two processes and the default heartbeat: the link closed 10.5 s after the pause, and
stayed open with the change. **Not tested:** Chord's test suite, or this change inside Pi Roam.
```
