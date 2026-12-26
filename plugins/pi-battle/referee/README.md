# El árbitro

El servicio que deja jugar entre Pis distintos. Corre en Cloudflare Workers y entra en su plan gratis. Qué ve y qué guarda: [docs/entre-pis.md](../docs/entre-pis.md).

- `referee.ts` comprueba quién habla, junta a los jugadores y le cuenta a cada uno lo suyo. Usa las reglas del juego (`../arena.ts`, `../engine.ts`), sin copiarlas.
- `worker.ts` lo pone en Cloudflare: una puerta y un solo Durable Object.
- `wrangler.jsonc` tiene los límites.

## Cuánto aguanta gratis

Límites del [plan gratis](https://developers.cloudflare.com/durable-objects/platform/pricing/) por día, consultados en diciembre de 2026. Son de toda la cuenta, compartidos con lo demás que tengas ahí, y vuelven a cero a las 00:00 UTC.

| Límite | Gratis | Una partida usa | Alcanza para |
| --- | --- | --- | --- |
| Filas escritas | 100.000 | unas 14; 45 en la más larga | 7.000 partidas; 2.200 si todas fueran las más largas |
| Pedidos a Workers | 100.000 | 2, uno por conexión | 50.000 |
| Pedidos a Durable Objects | 100.000 | unos 4 | 25.000 |
| Tiempo encendido | 13.000 GB-s | — | Un objeto encendido todo el día usa 11.060 |

**El servicio corta antes: 1.000 partidas por día** (`BATTLES_PER_DAY`). Al llegar, las que están en curso terminan y las nuevas esperan a mañana; el juego lo dice.

**En el plan gratis no se cobra nada.** Si se pasa un límite de Cloudflare, el servicio [deja de responder](https://developers.cloudflare.com/workers/platform/limits/#daily-requests) hasta el otro día. En un plan pago sí se cobra lo que pase de lo incluido, y el tope de partidas no frena los pedidos: por eso, publicalo en una cuenta con el plan gratis.

## Publicarlo

Hace falta una cuenta de Cloudflare en el plan gratis y Node 22 o posterior.

1. En el panel, abrí **Workers & Pages**. La primera vez te pide elegir tu subdominio de `workers.dev`. Comprobá ahí que el plan diga **Free**, y copiá el **Account ID**.
2. En **My Profile → API Tokens → Create Token → Custom token**, creá una clave con lo mínimo:
   - Permisos: **Account · Workers Scripts · Edit**, y ninguno más.
   - Account Resources: **Include**, solo esa cuenta.
   - TTL: que venza en un día.
3. Desde un clon del repo:

   ```sh
   cd plugins/pi-battle/referee
   npm install
   read -rsp "Clave: " CLOUDFLARE_API_TOKEN && export CLOUDFLARE_API_TOKEN
   export CLOUDFLARE_ACCOUNT_ID=tu-account-id
   npx wrangler deploy --dry-run   # muestra qué subiría, sin subirlo
   npm run deploy
   ```

   Pegá la clave cuando la pide: así no queda en el historial de la terminal.
4. Comprobá la dirección que mostró: `curl https://pi-battle-referee.TU-SUBDOMINIO.workers.dev/` contesta `pi-battle referee`.
5. `unset CLOUDFLARE_API_TOKEN`, y borrá la clave en el panel. El servicio no la necesita para andar.
6. En Pi, abrí **Batalla** y pegá la dirección en **Árbitro para jugar con otros Pis**. Los otros Pis usan la misma.

Para actualizarlo, repetí desde el paso 2. Las partidas en curso se reconectan solas.

## Darlo de baja

1. Con una clave como la del paso 2:

   ```sh
   cd plugins/pi-battle/referee
   npx wrangler delete
   ```

   Borra el servicio y lo que tenía guardado.
2. En el panel, comprobá que **Workers & Pages** ya no liste `pi-battle-referee`, y que **Durable Objects** no liste `BattleReferee`.
3. Borrá la clave y vaciá la dirección en Pi.

Para cortar solo desde tu Pi, alcanza con vaciar la dirección.

## Probarlo en tu máquina

```sh
npm install
npm run check
npm run dev
```

No hace falta cuenta. Como dirección, en Pi, poné la que muestra (`http://localhost:8787`): sin cifrado solo se acepta la de la misma máquina.
