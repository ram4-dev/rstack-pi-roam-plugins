# Jugar entre Pis distintos: dos opciones

Nada de esto está hecho. Hoy se juega entre personas del mismo Pi. Para jugar con alguien de otro Pi hace falta un lugar donde encontrarse y alguien que haga de árbitro. Las reglas (`engine.ts`) no saben de red, así que sirven tal cual en las dos.

## El nivel no se puede comprobar

Lo dice el Pi de cada uno, y su dueño puede cambiar el código. Ninguna opción lo arregla. Por eso, en las dos:

- **Partida pareja por defecto.** Entre Pis distintos los dos pelean con el mismo nivel. El propio se muestra al lado del nombre, como dato que cada uno declara.
- **El árbitro sortea** las criaturas y tira los dados. Un Pi solo manda lo que eligió.
- **Nada de ranking público** mientras el nivel sea de palabra. El de [dino-ranking](https://github.com/ram4-dev/dino-ranking) ya avisa que es recreativo y no verifica trampas.

## Opción A: un árbitro en internet

Un servicio chico y común: una sala con quién busca partida, y un proceso por partida que corre `engine.ts`. Por ejemplo, un Worker de Cloudflare con Durable Objects, que mantiene abierta la conexión de los dos.

- **Costo:** 0 para empezar. El plan gratis da [100.000 pedidos por día](https://developers.cloudflare.com/durable-objects/platform/pricing/), y una partida son unas decenas de mensajes. Pasado el límite deja de andar hasta el otro día; no cobra solo.
- **Privacidad:** el servicio ve el nombre que elijas, tu nivel y tus jugadas. No ve tokens, sesiones ni la dirección de tu Pi para el rival. Se entra con un interruptor aparte, apagado de fábrica, y un nombre que no tiene por qué ser el tuyo.
- **Trampas:** ninguno de los dos es el árbitro, así que nadie cambia el daño ni ve la jugada del otro. Queda solo el nivel declarado.
- **Lo que pide:** una cuenta, publicarlo y cuidarlo. Límite de partidas por Pi, y nombres filtrados o elegidos de una lista.

El servidor del Dino no alcanza así como está. Es una función de Vercel que guarda en Blob y consulta cada 8 segundos: sirve para un ranking, no para turnos. Además, el plan gratis incluye [2.000 escrituras](https://vercel.com/docs/vercel-blob/usage-and-pricing), que a una por turno se van en menos de 200 partidas.

## Opción B: de Pi a Pi, con un enlace

Quien invita hace de árbitro: su Pi crea un enlace de un solo uso, el otro lo pega en el suyo y los dos servidores hablan directo.

- **Costo:** 0, y sin servicio que mantener.
- **Privacidad:** ningún tercero ve nada. A cambio, cada Pi conoce la dirección del otro.
- **Trampas:** el árbitro es uno de los jugadores, y puede hacer trampa si cambia el código. Los dados se pueden repartir (cada uno manda la mitad del número, tapada antes de verse), pero el anfitrión igual vería primero la jugada del otro. Para jugar con conocidos alcanza.
- **Lo que pide:** que el Pi de quien invita se pueda alcanzar desde afuera, por una dirección pública o una red privada común. Eso abre una puerta en un Pi que tiene acceso a todo: necesita una revisión de seguridad.
- **Lo que no da:** una lista de quién está buscando. Solo se juega con quien te pasó el enlace.

## Recomendación

La A. Es la única que muestra quién busca partida entre todos los Pis, que es la idea del juego, y no obliga a nadie a abrir su Pi. La B tiene sentido si lo que se quiere es jugar solo entre conocidos que ya comparten una red.

Para decidir antes de empezar: en qué cuenta vive el servicio, y si la partida pareja va siempre o se puede apagar cuando los dos aceptan.
