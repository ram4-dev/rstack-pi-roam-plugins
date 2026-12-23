// What must outlive a restart and goes in Pi's backup: the accounts. No mail, and no secret: `token` is what the vault
// answers to, for this plugin's desk only.

import {
	arr,
	bool,
	type FacetHost,
	int,
	json,
	method,
	obj,
	opt,
	PersonId,
	type PiRoamPrincipal,
	query,
	type Static,
	str,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { mailPlugin } from "./plugin.ts";
import type { Kind } from "./provider-kinds.ts";

const COLUMNS = {
	id: str(),
	/** Whoever added it: the only one who sees it. */
	owner: PersonId,
	/** The workspace it was added in, where it shows; Pi's own shows them all. */
	place: WorkspaceId,
	name: str(),
	kind: str<Kind>(),
	address: str(),
	/** Who the server let in; `""`: not known yet. */
	user: str(),
	token: str(),
	made: int(),
};
export const Kept = obj({ ...COLUMNS, others: arr(str()) });
export type Kept = Static<typeof Kept>;
const Table = mailPlugin.table("accounts", {
	version: 1,
	columns: { ...COLUMNS, others: json(arr(str()), { version: 1 }) },
	key: ["id"],
});

export const Store = mailPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		all: method(obj({}), arr(Kept)),
		put: method(Kept),
		/** Changes one that is still there; `false`: it isn't. */
		change: method(
			obj({
				id: str(),
				name: opt(str()),
				others: opt(arr(str())),
				place: opt(WorkspaceId),
				user: opt(str()),
				token: opt(str()),
			}),
			bool(),
		),
		drop: method(obj({ id: str() })),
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
					return rows.sort((a, b) => a.made - b.made);
				}, ctx),
			put: async (row, ctx) => {
				await self.tx(async (tx) => tx.put(table, row), ctx);
				return null;
			},
			change: ({ id, ...part }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(table, { id });
					if (row === undefined) return false;
					tx.put(table, { ...row, ...part });
					return true;
				}, ctx),
			drop: async ({ id }, ctx) => {
				await self.tx(async (tx) => tx.delete(table, { id }), ctx);
				return null;
			},
		};
	});
}
