# Batalla

Una batalla corta por turnos, con dos criaturas cada uno, contra otra persona de tu Pi, gente de otros Pis o la máquina. **Viene apagado**: se enciende en Plugins. Al jugar, el servidor de Pi se conecta a pokeapi.co y descarga imágenes de GitHub: [de ahí salen las criaturas](#las-criaturas).

## Cómo se juega

Abrila desde **Batalla**, abajo en la barra, o buscando «Jugar una batalla».

- **Tu equipo.** Te tocan dos criaturas al azar, cada una con su tipo, su vida y cuatro ataques. Podés sortear otras una vez por día.
- **Rivales.** Con **Buscar partida** aparecés en la lista de los que buscan. Si otro también busca, empiezan. Si no, cualquiera que tenga el juego abierto puede desafiarte, y vos aceptás o no. A los 20 segundos sin nadie, te ofrece la máquina.
- **Los turnos.** Los dos eligen a la vez: atacar o cambiar de criatura. Cambiar va primero, y después pega la más rápida. Cada ataque dice si es fuerte o débil contra quien tenés enfrente. Hay 30 segundos: si no elegís, ataca sola.
- **El final.** Pierde quien se queda sin las dos, se rinde o se va por más de un minuto. Recargar la página no corta nada. A los 40 turnos gana quien tenga más vida.

En una computadora, las teclas 1 a 4 eligen el ataque.

Tocá la habilidad o un ataque para leer qué es. En la batalla, los ataques tienen un botón **i** aparte: leer no elige, y el reloj sigue a la vista. Las habilidades todavía no actúan en este juego, y de un ataque solo cuentan el daño, quién sale primero y la vida que roba o cuesta.

## De dónde sale el nivel

De los tokens de tus últimos 7 días, que cuenta [Limits](../pi-limits/README.md), también los leídos de caché. Va del 5 al 60: diez veces más tokens son 11 niveles más.

- **Cuáles son tuyos:** los de las sesiones que hiciste, y los de las que hicieron tus agentes. Si en una sesión tuya escribe otra persona, cuentan para vos.
- **Cuánto pesa:** es una ventaja, no la partida. En miles de partidas simuladas, con 10 niveles más se gana entre el 60 y el 70%; con 22 más, que son 100 veces más tokens, entre el 74 y el 87%.
- **Quién lo ve:** los demás ven tu nivel, nunca tus tokens.
- **Sin Limits,** todos son nivel 5.

## Las criaturas

Son siempre las de [PokéAPI](https://pokeapi.co/docs/v2#fairuse), para uso privado. Este repo no trae ninguna: ni nombres, ni dibujos, ni textos.

- El servidor de Pi pide cada dato una sola vez a pokeapi.co, y cada imagen a raw.githubusercontent.com, de a uno y solo mientras alguien tiene el juego abierto. Lo guarda en su caché. El navegador no le pide nada a nadie más.
- Usa los nombres y las descripciones en español cuando los hay, y si no en inglés; las estadísticas base, las ventajas entre tipos y cuatro ataques que esa criatura puede aprender.
- No hay ataques de más de 120 de potencia: tienen un costo que este juego todavía no cobra.
- **Sin internet** se juega con lo que ya está guardado. Si no alcanza, lo dice y ofrece **Reintentar**.

## Jugar con gente de otros Pis

**Buscar partida** puede mostrar también a quien busca en otros Pis. Hace falta un árbitro en internet:

1. Alguien lo publica: [cómo montarlo](referee/README.md). Este plugin no trae la dirección de ninguno.
2. Un Admin de Pi escribe la dirección al pie del juego.
3. Cada persona enciende **Jugar también con gente de otros Pis** y elige con qué nombre la ven.

Apagado, no hay ninguna conexión. Se puede apagar también durante la partida: corta en el momento, y la perdés. Encendido:

- Los dos pelean en nivel 30, y las criaturas se sortean para cada partida. El nivel de cada Pi no se puede comprobar.
- Cada Pi busca las criaturas por su cuenta. Si uno no las consigue a tiempo, no se juega y nadie pierde.
- Si se corta la conexión, hay un minuto para volver.

Qué viaja, qué ve Cloudflare y cómo se evitan las trampas: [docs/entre-pis.md](docs/entre-pis.md).

## Qué hace y qué no

- El servidor decide todo: el sorteo, el nivel, los turnos y el daño. La página muestra y pide. Lo que eligió tu rival no te llega hasta que se juega el turno.
- Guarda tu equipo, cuántas ganaste, tus últimas 8 batallas y las que están en curso, que siguen si Pi se reinicia.
- Con el juego cerrado no pide datos, no dibuja y no tiene relojes andando. No usa ningún modelo ni gasta tokens.
- Con «reducir movimiento», nada se mueve y todo se cuenta igual.
- Con otros Pis solo se conecta quien lo enciende, y mientras tiene el juego abierto.

## Cómo está hecho

- `engine.ts` son las reglas, sin reloj, red ni personas: con los mismos dados y las mismas elecciones da el mismo resultado.
- `arena.ts` es quién está, quién busca, quién desafía y las partidas. Conoce a cada uno por un nombre y un nivel que le dan.
- `dex.ts` pide, revisa y guarda lo de PokéAPI.
- `tokens.ts` lee la cuenta de Limits por el nombre de su contrato. Si Limits lo cambia, `test/server.test.ts` lo dice.
- `far.ts` es la conexión con el árbitro, `wire.ts` lo que se dicen, `obeys.ts` comprueba que el árbitro siga las reglas, y `referee/` el árbitro, que usa `arena.ts` y `engine.ts` tal como están.
- `npm run test:browser` prueba también dos Pis con el simulador local de Cloudflare, si antes corriste `npm ci` en `referee/`.
- Las pruebas usan una API falsa, con criaturas inventadas (`test/api.ts`): no salen a internet.
