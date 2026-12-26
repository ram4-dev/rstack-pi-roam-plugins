# Changelog

## [0.3.0]

- Se puede jugar con gente de otros Pis, con un árbitro en internet. Apagado de fábrica, y cada persona lo enciende para sí.
- El árbitro es un servicio para Cloudflare, en `referee/`, con las mismas reglas del juego. Cada uno puede montar el suyo.
- Los dos juegan con criaturas de PokéAPI. Si uno no consigue los datos, no se juega y nadie pierde.
- Entre Pis, rendirse mientras se preparan las criaturas cuenta como derrota, salvo que falte solo la respuesta del rival.
- Sin red, sortear otro equipo lo dice en unos segundos. Una descripción rara de PokéAPI ya no deja afuera a la criatura.
- Quien ya dijo que no a un desafío no lo vuelve a recibir mientras busca partida.

## [0.2.0]

- Las criaturas son siempre las de PokéAPI: al jugar, el servidor de Pi se conecta a pokeapi.co. Ya no hay criaturas propias ni un ajuste para elegir.
- Al actualizar, a quien jugaba con las propias se le sortea otro equipo, y una batalla en curso con ellas termina sin contar para nadie. El historial queda.
- Sin internet y sin nada guardado, el juego lo dice y ofrece reintentar.
- Al tocar la habilidad o un ataque se lee qué es. Las habilidades todavía no actúan.

## [0.1.0]

- Batallas por turnos, con dos criaturas cada uno, contra otra persona del mismo Pi o contra la máquina.
- El nivel sale de los tokens de tus últimos 7 días, que cuenta Limits.
- Cuatro criaturas propias. Un ajuste, apagado de fábrica, usa las de PokéAPI para uso privado.
