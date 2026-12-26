# Jugar entre Pis distintos

Dos Pis no se hablan entre sí: cada uno habla con un árbitro en internet, que junta a quienes buscan partida, tira los dados y cuenta los turnos. El árbitro usa los mismos archivos de reglas que el juego local (`arena.ts` y `engine.ts`). Cómo publicarlo: [referee/README.md](../referee/README.md).

La otra opción era de Pi a Pi, con un enlace. No se eligió porque obliga a abrir un Pi hacia afuera, uno de los jugadores haría de árbitro y no se ve quién está buscando.

## Qué viaja

| Viaja | No viaja |
| --- | --- |
| El nombre que elegiste para esto | Tu nombre en Pi, tu correo |
| Si tu Pi usa PokéAPI | Tu nivel, tus tokens, tus sesiones |
| Lo que elegís en cada turno | La dirección de tu Pi, hacia el rival |
| Números de las criaturas, si los dos usan PokéAPI | Sus nombres y dibujos: cada Pi pone los suyos |

La conexión la abre el servidor de Pi, no tu navegador. El nombre de fábrica es inventado, como «Pibot 4821».

**Qué guarda el árbitro.** Solo las partidas en curso: los dos nombres, dos claves y el estado del combate. Se borra al terminar, y a la hora si las dos personas se fueron. Además guarda cuántas partidas hubo en el día, sin decir de quién. No escribe registros. La dirección de red se usa en memoria para contar conexiones, y no se guarda.

**Qué ve Cloudflare igual.** Es quien corre el servicio: ve la dirección IP de cada Pi, cuándo se conecta y cuánto tráfico hace, y podría leer los mensajes, porque el cifrado termina en sus máquinas. Lo que guarda por su cuenta lo decide su política, no este código.

## Cómo se evitan las trampas

- **Quién sos.** No hay cuentas. Tu Pi crea un par de claves al conectarse. El árbitro manda un número al azar y tu Pi lo firma junto con la dirección del árbitro. Sin la clave privada nadie juega tu turno, y esa firma no sirve en otra conexión ni en otro árbitro. La clave cambia en cada conexión, así que nadie puede seguirte de un día a otro. Solo se guarda mientras dura una partida, para poder volver.
- **Mensajes repetidos.** Cada elección dice la partida y el turno, y vale la primera. Repetida, o de otro turno, no hace nada.
- **La jugada del rival.** El árbitro no avisa que el otro ya eligió ni qué: solo cuenta el turno ya jugado.
- **Los dados.** Los tira el árbitro, y cambia la semilla en cada turno.
- **El nivel.** No se puede comprobar, así que los dos pelean en 30 y el propio ni se manda.
- **Las criaturas.** Las sortea el árbitro. Con PokéAPI en los dos Pis, cada uno manda los números de las cuatro, y solo se juega si coinciden: para mejorar las suyas, un tramposo necesitaría que su rival también mienta. Si no coinciden, uno no las consigue en 45 segundos o uno no usa PokéAPI, van las criaturas del plugin. El servicio no tiene ningún dato de esa API.

Los dos Pis conocen las cuatro criaturas desde el principio, porque las tienen que comprobar. Por eso el juego muestra las del rival: así nadie saca ventaja de mirar por dentro.

## Si algo se corta

- **Tu conexión:** el juego lo dice, reintenta solo y sigue donde estaba. Pasado un minuto, perdés.
- **La del rival:** ves cuánto le queda para volver.
- **Mientras se preparan las criaturas:** la partida se cancela, y quien buscaba sigue buscando.
- **El árbitro se reinicia:** la partida sigue. Puede perderse la elección de ese turno, y se elige de nuevo.
- **Dos conexiones con la misma clave:** queda la última.

## Contra el abuso

- El nombre tiene hasta 20 letras, números, espacios, guiones o apóstrofos. Se limpia en los dos extremos y se muestra siempre como texto. No hay chat.
- Un mensaje mide hasta 4 KB, y se corta a quien manda más de 20 seguidos o más de 2 por segundo.
- Por dirección: 8 conexiones a la vez y unas 30 por minuto. En total, 200 a la vez.
- Quien dijo que no a un desafío no vuelve a recibirlo de la misma persona mientras busca.
- Se cierra la conexión de quien no se identifica en 8 segundos o pasa 15 minutos sin jugar ni buscar.
- Una página web no puede conectarse, solo un servidor.
- Los dos extremos dicen qué versión hablan. Si no es la misma, no juegan, y el juego lo avisa.

## Lo que no resuelve

- Alguien puede elegir un nombre ofensivo, o hacerse pasar por otro: los nombres no son únicos ni se revisan.
- Cambiar de clave es gratis, así que los límites por jugador se esquivan. Los que frenan son los de dirección y el tope del día.
- Alguien con muchas direcciones puede agotar el cupo del día y dejar a todos sin jugar hasta mañana. No puede hacer que cueste dinero en el plan gratis.
- Dos personas de acuerdo pueden dejarse ganar. No hay ranking, así que no gana nada.
