// What is kept of each errand, each person's own: who has what, and how it goes. Not what was given: that is where it
// was given.

import {
	arr,
	eq,
	type FacetHost,
	method,
	obj,
	PersonId,
	type PiRoamPrincipal,
	query,
	str,
} from "@earendil-works/pi-roam/v1";
import { ERRAND, Errand, Whom } from "./errand-contract.ts";
import { inboxPlugin } from "./plugin.ts";

const Last = obj({ source: str(), whom: Whom });
const All = obj({
	errands: arr(obj({ person: PersonId, errand: Errand })),
	last: arr(obj({ person: PersonId, last: Last })),
});
export const ErrandStore = inboxPlugin.local("errand-store", {
	version: 1,
	params: {},
	members: {
		all: method(obj({}), All),
		put: method(obj({ person: PersonId, errand: Errand })),
		drop: method(obj({ person: PersonId, ids: arr(str()) })),
		remember: method(obj({ person: PersonId, last: Last })),
	},
});
const own = { person: PersonId };
/** A column takes no limits: what comes in was looked at before. */
const PLAIN = { id: str(), source: str(), conversation: str(), state: str() };
const Rows = inboxPlugin.table("errands", {
	version: 1,
	columns: { ...own, ...ERRAND, ...PLAIN },
	key: ["person", "id"],
});
const Lasts = inboxPlugin.table("errand-last", {
	version: 1,
	columns: { ...own, source: str(), to: str(), id: str(), name: str() },
	key: ["person", "source"],
});

export function serveErrandStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(ErrandStore, (_params, self) => {
		const rows = self.table(Rows);
		const lasts = self.table(Lasts);
		return {
			all: (_args, ctx) =>
				self.tx(async (tx) => {
					const errands: { person: PersonId; errand: Errand }[] = [];
					for await (const { person, ...errand } of tx.rows(rows, query(Rows)))
						errands.push({ person, errand: { ...errand, state: errand.state as Errand["state"] } });
					const last: { person: PersonId; last: { source: string; whom: Whom } }[] = [];
					for await (const { person, source, to, id, name } of tx.rows(lasts, query(Lasts)))
						last.push({ person, last: { source, whom: { to: to as Whom["to"], id, name } } });
					return { errands, last };
				}, ctx),
			put: async ({ person, errand }, ctx) => {
				await self.tx(async (tx) => tx.put(rows, { person, ...errand }), ctx);
				return null;
			},
			drop: async ({ person, ids }, ctx) => {
				await self.tx(async (tx) => {
					const mine: string[] = [];
					for await (const { id } of tx.rows(
						rows,
						query(Rows).where((row) => eq(row.person, person)),
					))
						mine.push(id);
					for (const id of ids) if (mine.includes(id)) tx.delete(rows, { person, id });
				}, ctx);
				return null;
			},
			remember: async ({ person, last: { source, whom } }, ctx) => {
				await self.tx(async (tx) => tx.put(lasts, { person, source, ...whom }), ctx);
				return null;
			},
		};
	});
}
