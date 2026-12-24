import { arr, int, method, num, obj, Server, SessionId, type Static, str } from "@earendil-works/pi-roam/v1";
import { limitsPlugin } from "./plugin.ts";

/** What a session spent on one model since it was made. */
export const Spent = obj({
	/** pi-ai's id of the provider (`anthropic`), all that Durable keeps: two accounts of one are together. */
	provider: str(),
	model: str(),
	input: int(),
	output: int(),
	cacheRead: int(),
	cacheWrite: int(),
	cost: num(),
});
export type Spent = Static<typeof Spent>;

/** Where a session's worker tells what its session spent. The session is the worker's own, never an argument. */
export const Ledger = limitsPlugin.remote("ledger", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({ session: SessionId }),
	state: {},
	methods: { tell: method(obj({ spent: arr(Spent, { max: 500 }) })) },
});
