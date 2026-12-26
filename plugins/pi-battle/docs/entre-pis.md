# Jugar entre Pis distintos

Dos Pis no se hablan entre sí: cada uno habla con un árbitro en internet, que junta a quienes buscan partida, tira los dados y cuenta los turnos. El árbitro usa los mismos archivos de reglas que el juego local (`arena.ts` y `engine.ts`). Cómo publicarlo: [referee/README.md](../referee/README.md).

La otra opción era de Pi a Pi, con un enlace. No se eligió porque obliga a abrir un Pi hacia afuera, uno de los jugadores haría de árbitro y no se ve quién está buscando.

## Qué viaja

| Viaja | No viaja |
| --- | --- |
| El nombre que elegiste para esto | Tu nombre en Pi, tu correo |
| Lo que elegís en cada turno | Tu nivel, tus tokens, tus sesiones |
| Números de las cuatro criaturas | Sus nombres, dibujos y descripciones: cada Pi pone los suyos |
| | La dirección de tu Pi, hacia el rival |

La conexión la abre el servidor de Pi, no tu navegador. El nombre de fábrica es inventado, como «Pibot 4821».

**Qué guarda el árbitro.**

- Las partidas en curso: los dos nombres, dos claves públicas y el estado del combate. Se borran al terminar, y a la hora si las dos personas se fueron.
- Cuántas partidas hubo en el día.
- Cuántas usó cada dirección, para que una sola no agote el cupo de todos. No guarda la dirección, sino un resumen hecho con una sal al azar. La sal cambia cada día y se borra junto con los resúmenes: a las 00:00 UTC, o dentro de la hora siguiente si no hay nadie jugando. Mientras la sal existe, quien pueda leer lo guardado podría probar direcciones una por una hasta dar con la que coincide.

La dirección en sí solo está en memoria, mientras dura la conexión, y hasta 10 minutos si rompió las reglas o dejó una partida sin jugarla. No escribe registros.

**Qué ve Cloudflare igual.** Es quien corre el servicio: ve la dirección IP de cada Pi, cuándo se conecta y cuánto tráfico hace, y podría leer los mensajes, porque el cifrado termina en sus máquinas. Lo que guarda por su cuenta lo decide su política, no este código.

## Cómo se evitan las trampas entre jugadores

- **Quién sos.** No hay cuentas. Tu Pi crea un par de claves en cada conexión y no las guarda. El árbitro manda un número al azar y tu Pi lo firma junto con la dirección del árbitro. Sin la clave privada nadie juega tu turno, y esa firma no sirve en otra conexión ni en otro árbitro. Nadie puede seguirte de un día a otro.
- **Mensajes repetidos.** Cada elección dice la partida y el turno, y vale la primera. Repetida, o de otro turno, no hace nada.
- **La jugada del rival.** El árbitro no avisa que el otro ya eligió ni qué: solo cuenta el turno ya jugado.
- **Los dados.** Los tira el árbitro, y cambia la semilla en cada turno.
- **El nivel.** No se puede comprobar, así que los dos pelean en 30 y el propio ni se manda.
- **Las criaturas.** Las sortea el árbitro, y son siempre de PokéAPI. Cada Pi las busca por su cuenta y manda los números de las cuatro. Solo se juega si coinciden: para mejorar las suyas, un tramposo necesitaría que su rival también mienta.
- **Elegir después de ver las criaturas.** Los dos Pis reciben las cuatro para comprobarlas, pero no qué pareja es de quién: eso se tira recién cuando los dos contestaron.
- **Decir que no se consiguen.** Si no coinciden, o uno no las consigue en 30 segundos, no se juega y nadie pierde. No sirve para elegir partida: todavía no se sabe de quién es cada pareja, y quien no las consiguió no se vuelve a cruzar con ese rival por 2 minutos, además de que se le descuenta una de sus partidas del día, salvo que antes otros le hayan arruinado tres seguidas.
- **Cancelar hasta que toquen buenas.** Rendirse, o apagar el juego entre Pis, mientras se prepara la partida es una derrota para quien se va; al rival no le suma nada, y la partida se le descuenta del día a quien se fue. Si tu Pi ya contestó y falta el del rival, irte no te cuesta nada. En los dos casos, quien se va no se cruza con ese rival por 2 minutos, y cambiar de clave no lo evita: cuentan también las conexiones nuevas de esa dirección. A quien ya estaba conectado desde ahí no lo afecta, salvo que pase dos veces. La derrota la anota el Pi de cada uno: un Pi modificado puede no anotarla, y le quedan la espera y el tope de partidas del día.

Los dos Pis conocen las cuatro criaturas desde el principio, porque las tienen que comprobar. Por eso el juego muestra las del rival: así nadie saca ventaja de mirar por dentro.

## Si el árbitro es de otro

Tu Pi trata a cualquier árbitro como a un desconocido que puede mentir.

- **Nada de lo que diga puede tirar Pi.** Un mensaje fuera de lugar, roto o demasiado largo corta la conexión, y no se lo vuelve a llamar hasta que vos lo pidas.
- **No puede empezar partidas por su cuenta.** Cada una sale de algo que hiciste: buscar, desafiar, aceptar o pedir revancha.
- **Tu Pi revisa cada turno** (`obeys.ts`): quién podía actuar, en qué orden, cuánto podía sacar cada golpe y quién ganó. Si algo no sale de las reglas, corta.
- **Lo que cuenta en tu historial** es una partida que tu Pi vio entera y que pasó del primer turno. Si se cortó y hubo turnos que no viste, cuenta si hubo tiempo para ellos y el resultado es posible; si no, se juega igual pero no cuenta. Rendirte cuenta siempre como derrota.
- **No hace pedir de más a PokéAPI:** dos sorteos por partida que pediste, hasta tres seguidas y después una cada 10 segundos.
- **Salir es inmediato.** Apagar el interruptor, vaciar la dirección o cerrar el juego corta en el momento. Rendirte te saca aunque el árbitro no conteste.
- **La dirección** la pone solo un Admin. Tiene que ser `https://` y un nombre de internet; no se aceptan números, nombres de una red interna ni un nombre que lleve a una.

Lo que un árbitro tramposo sí puede hacer es elegir los dados dentro de lo posible, o decir que tu rival se rindió. Jugá con árbitros de gente en la que confíes.

## Si algo se corta

- **Tu conexión:** el juego lo dice, reintenta y sigue donde estaba. Pasado un minuto, perdés. Los reintentos se espacian y, después de ocho, esperan a que los pidas.
- **La del rival:** ves cuánto le queda para volver.
- **Mientras se preparan las criaturas:** si alguien se va, o no consigue los datos en 30 segundos, la partida se cancela y el otro sigue buscando, si buscaba.
- **El árbitro se reinicia:** la partida sigue.
- **Tu Pi se reinicia:** la partida se pierde, porque la clave no se guarda.

## Contra el abuso

- El nombre tiene hasta 20 letras latinas, números, espacios y `-`, `_` o `.`. Se limpia en los dos extremos, se muestra siempre como texto y la pantalla lo recorta. No hay chat.
- **Por conexión:** mensajes de hasta 4 KB, 20 seguidos o 2 por segundo, y 5.000 en total. Desafíos, 5 seguidos o uno cada 2 segundos: los de más no se pasan, y no cortan. A quien se pasa se lo corta y su clave no entra por 10 minutos; su dirección, solo si lo hacen tres conexiones suyas en ese rato.
- **Por dirección:** 8 conexiones a la vez, unas 30 por minuto y 40 partidas por día. En IPv6 cuenta la red entera (/64).
- **En total:** 200 conexiones a la vez y 1.000 partidas por día, que se reservan antes de prepararlas.
- **Los lugares vencen:** a los 15 minutos sin decir nada, también si estabas buscando. Con todo lleno, quien lleva 2 minutos callado cede el suyo.
- **La lista** muestra hasta 20 personas, en un orden distinto para cada uno: nadie puede tapar a los demás para todos.
- Quien dijo que no a un desafío no vuelve a recibirlo de la misma persona mientras busca.
- Una página web no puede conectarse, solo un servidor. Los dos extremos dicen qué versión hablan.

## Lo que no se puede evitar en el plan gratis

- **Mensajes enormes.** Cloudflare acepta hasta 32 MB por mensaje y lo entrega entero: el tope de 4 KB se aplica después de recibirlo. Lo que se puede es cortar al primero y no dejar entrar a esa dirección por un rato si insiste.
- **Pedidos a la puerta.** Rechazar una conexión también gasta un pedido. Quien mande 100.000 en un día deja el servicio, y toda la cuenta, sin responder hasta el siguiente. Por eso conviene una cuenta solo para esto.
- **Muchas direcciones.** Con 25 distintas se agotan las 1.000 partidas del día.
- **Nombres.** No son únicos ni se revisan: alguien puede elegir uno ofensivo o el de otro.
- **Partidas arregladas.** Dos personas de acuerdo pueden dejarse ganar. No hay ranking, así que no gana nada.

Ninguna de estas cosas hace que cueste dinero en el plan gratis.
