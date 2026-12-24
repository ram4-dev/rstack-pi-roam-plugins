// What must outlive a restart and goes in Pi's backup: whose line there is and the model they chose. No message, and no
// secret: `token` is what the vault answers to, for this plugin's desk only.

import {
	arr,
	bool,
	type FacetHost,
	int,
	json,
	method,
	nul,
	obj,
	opt,
	PersonId,
	type PiRoamPrincipal,
	query,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { whatsappPlugin } from "./plugin.ts";

const COLUMNS = { owner: PersonId, id: str(), token: str(), made: int() };
const Model = union([ModelChoice, nul()]);
export const Kept = obj({ ...COLUMNS, model: Model });
export type Kept = Static<typeof Kept>;
/** One a person: `owner` is the key. */
const Table = whatsappPlugin.table("lines", {
	version: 1,
	columns: { ...COLUMNS, model: json(Model, { version: 1 }) },
	key: ["owner"],
});

export const Store = whatsappPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		all: method(obj({}), arr(Kept)),
		put: method(Kept),
		/** Changes one that is still there; `false`: it isn't. */
		choose: method(obj({ owner: PersonId, model: opt(Model) }), bool()),
		drop: method(obj({ owner: PersonId })),
	},
});

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Store, (_params, self) => {
		const table = self.table(Table);
		return {
			all: (_args, ctx) =>
				self.tx(async (tx) => {
					const rows: Kept[] = [];
					for await (const row of tx.rows(table, query(Table))) rows.push(row);
					return rows;
				}, ctx),
			put: async (row, ctx) => {
				await self.tx(async (tx) => tx.put(table, row), ctx);
				return null;
			},
			choose: ({ owner, model = null }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(table, { owner });
					if (row === undefined) return false;
					tx.put(table, { ...row, model });
					return true;
				}, ctx),
			drop: async ({ owner }, ctx) => {
				await self.tx(async (tx) => tx.delete(table, { owner }), ctx);
				return null;
			},
		};
	});
}
