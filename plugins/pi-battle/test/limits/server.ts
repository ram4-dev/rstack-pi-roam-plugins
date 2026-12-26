// A Limits to come, which answers something this plugin doesn't know.
import { arr, defineFacet, int, method, num, obj, plugin, SessionId, str } from "@earendil-works/pi-roam/v1";

const TOTALS = { input: int(), output: int(), cacheRead: int(), cacheWrite: int(), cost: num() };
const Store = plugin("ram4.limits").local("store", {
	version: 1,
	params: {},
	members: {
		begin: method(obj({ now: int() }), int()),
		tell: method(
			obj({
				...{ session: SessionId, madeAt: int(), now: int() },
				spent: arr(obj({ provider: str(), model: str(), ...TOTALS })),
			}),
		),
		hours: method(
			obj({ from: int() }),
			arr(obj({ hour: int(), session: SessionId, provider: str(), model: str(), ...TOTALS })),
		),
		forget: method(obj({ session: SessionId })),
	},
});

export default defineFacet((host) => {
	host.serve(Store, () => ({
		begin: async () => 0,
		tell: async () => null,
		forget: async () => null,
		hours: async () => [{ session: (globalThis as { SESSION?: string }).SESSION, tokens: "5" }] as never,
	}));
});
