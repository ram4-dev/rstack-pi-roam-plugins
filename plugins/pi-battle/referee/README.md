# El árbitro

El servicio que deja jugar entre Pis distintos. Corre en Cloudflare Workers y entra en su plan gratis. Qué ve y qué guarda: [docs/entre-pis.md](../docs/entre-pis.md).

- `referee.ts` comprueba quién habla, junta a los jugadores y le cuenta a cada uno lo suyo. Usa las reglas del juego (`../arena.ts`, `../engine.ts`), sin copiarlas.
- `worker.ts` lo pone en Cloudflare: una puerta y un solo Durable Object.
- `wrangler.jsonc` tiene los límites.

## Cuánto aguanta gratis

Límites del [plan gratis](https://developers.cloudflare.com/durable-objects/platform/pricing/) por día, consultados en diciembre de 2026. Vuelven a cero a las 00:00 UTC.

| Límite | Gratis | Una partida usa | Alcanza para |
| --- | --- | --- | --- |
| Filas escritas | 100.000 | unas 18; 50 en la más larga | 5.500 partidas; 2.000 si todas fueran las más largas |
| Pedidos a Workers | 100.000 | 2, uno por conexión | 50.000 |
| Pedidos a Durable Objects | 100.000 | unos 4 | 25.000 |
| Tiempo encendido | 13.000 GB-s | — | Un objeto encendido todo el día usa 11.060 |

**El servicio corta antes.** Son 1.000 partidas por día en total y 40 por dirección (`BATTLES_PER_DAY` y `BATTLES_PER_ADDRESS`). Al llegar, las que están en curso terminan y las nuevas esperan a mañana; el juego lo dice.

**Los límites de Cloudflare son de toda la cuenta.** Si alguien abusa del árbitro y los agota, se frena hasta el otro día todo lo que tengas en esa cuenta. Por eso, usá una cuenta solo para esto.

**En el plan gratis no se cobra nada:** pasado un límite, Cloudflare [deja de responder](https://developers.cloudflare.com/workers/platform/limits/#daily-requests). En un plan pago sí se cobra lo que pase de lo incluido, y el tope de partidas no frena los pedidos.

## Publicarlo

Hace falta Node 22 o posterior. Los comandos andan en bash y en zsh.

1. Creá una cuenta de Cloudflare **solo para el árbitro**, en el plan gratis y sin cargar una tarjeta.
2. En el panel, abrí **Workers & Pages**. La primera vez te pide elegir tu subdominio de `workers.dev`. Comprobá ahí que el plan diga **Free**, y copiá el **Account ID**.
3. En **My Profile → API Tokens → Create Token → Custom token**, creá una clave con lo mínimo:
   - Permisos: **Account · Workers Scripts · Edit**, y ninguno más.
   - Account Resources: **Include**, solo esa cuenta.
   - TTL: que venza en un día.
4. Desde un clon del repo:

   ```sh
   cd plugins/pi-battle/referee
   npm ci
   npm run dry-run
   ```

   Muestra qué subiría, sin subirlo y sin pedir la clave.
5. Escribí la clave sin que quede en pantalla ni en el historial, y publicá:

   ```sh
   printf 'Clave: '; stty -echo; read -r CLOUDFLARE_API_TOKEN; stty echo; echo
   export CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID='tu-account-id'
   npm run deploy
   ```

   Si falta la clave o la cuenta, se detiene sin cambiar nada. No abre el navegador.
6. Comprobá la dirección que mostró:

   ```sh
   curl https://pi-battle-referee.TU-SUBDOMINIO.workers.dev/
   ```

   Tiene que contestar `pi-battle referee`.
7. `unset CLOUDFLARE_API_TOKEN`, y borrá la clave en el panel. El servicio no la necesita para andar.
8. En Pi, un Admin abre **Batalla** y pega la dirección en **Árbitro para jugar con otros Pis**. Los otros Pis usan la misma.

Para actualizarlo, repetí desde el paso 3. Las partidas en curso se reconectan solas.

## Darlo de baja

Son dos pasos: Cloudflare borra lo guardado [cuando la clase figura como borrada](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/#delete-a-durable-object-class), y después se borra el servicio. No se puede deshacer.

1. Creá una clave como la del paso 3 y cargala como en el paso 5, sin `npm run deploy`.
2. Borrá lo guardado, y después el servicio:

   ```sh
   npm run remove-data
   npm run remove
   ```

   Puede avisar que no tiene permiso para mirar KV. Está bien: el árbitro no lo usa.
3. En el panel, comprobá que **Workers & Pages** no liste `pi-battle-referee`, y que **Durable Objects** no liste `BattleReferee`.
4. Borrá la clave y vaciá la dirección en Pi. Si la cuenta era solo para esto, podés cerrarla.

Para cortar solo desde tu Pi, alcanza con vaciar la dirección.

## Probarlo en tu máquina

```sh
npm ci
npm run check
npm run dev
```

No hace falta cuenta. Pi rechaza las direcciones internas, también la de la misma máquina. Para probar, arrancá Pi con `PI_BATTLE_LOCAL_REFEREE=1` y usá la que muestra (`http://localhost:8787`).
