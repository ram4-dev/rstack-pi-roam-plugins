// What must outlive a restart: who reads what, and the drafts that wait. An access is never deleted while its session
// exists, only cut: that it ever read is what keeps its tools from it.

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
	SessionId,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { Scope } from "./contract.ts";
import { accessPlugin } from "./plugin.ts";

const ACCESS = {
	id: str(),
	owner: PersonId,
	session: SessionId,
	name: str(),
	/** The captain's place and session; `""`: none. */
	captain: str(),
	captainSession: str(),
	captainName: str(),
	once: bool(),
	since: int(),
	until: int(),
	read: int(),
	cut: bool(),
};
export const KeptAccess = obj({ ...ACCESS, scopes: arr(Scope) });
export type KeptAccess = Static<typeof KeptAccess>;
const DRAFT = {
	id: str(),
	access: str(),
	owner: PersonId,
	kind: str<"answer" | "note">(),
	text: str(),
	revision: int(),
	at: int(),
};
export const KeptDraft = obj({ ...DRAFT, scope: opt(Scope) });
export type KeptDraft = Static<typeof KeptDraft>;

const AccessTable = accessPlugin.table("accesses", {
	version: 1,
	columns: { ...ACCESS, scopes: json(arr(Scope), { version: 1 }) },
	key: ["id"],
});
const DraftTable = accessPlugin.table("drafts", {
	version: 1,
	/** One scope, or none. */
	columns: { ...DRAFT, scope: json(arr(Scope), { version: 1 }) },
	key: ["id"],
});

export const Store = accessPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		all: method(obj({}), obj({ accesses: arr(KeptAccess), drafts: arr(KeptDraft) })),
		putAccess: method(KeptAccess),
		putDraft: method(KeptDraft),
		dropDraft: method(obj({ id: str() })),
		/** An access whose session is gone for good, with its drafts. */
		drop: method(obj({ id: str() })),
	},
});

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Store, (_params, self) => {
		const accesses = self.table(AccessTable);
		const drafts = self.table(DraftTable);
		return {
			all: (_args, ctx) =>
				self.tx(async (tx) => {
					const kept = { accesses: [] as KeptAccess[], drafts: [] as KeptDraft[] };
					for await (const row of tx.rows(accesses, query(AccessTable))) kept.accesses.push(row);
					for await (const {
						scope: [scope],
						...row
					} of tx.rows(drafts, query(DraftTable)))
						kept.drafts.push({ ...row, ...(scope === undefined ? {} : { scope }) });
					return kept;
				}, ctx),
			putAccess: async (row, ctx) => {
				await self.tx(async (tx) => tx.put(accesses, row), ctx);
				return null;
			},
			putDraft: async ({ scope, ...row }, ctx) => {
				await self.tx(async (tx) => tx.put(drafts, { ...row, scope: scope === undefined ? [] : [scope] }), ctx);
				return null;
			},
			dropDraft: async ({ id }, ctx) => {
				await self.tx(async (tx) => tx.delete(drafts, { id }), ctx);
				return null;
			},
			drop: async ({ id }, ctx) => {
				await self.tx(async (tx) => {
					const its: string[] = [];
					for await (const row of tx.rows(drafts, query(DraftTable))) if (row.access === id) its.push(row.id);
					for (const draft of its) tx.delete(drafts, { id: draft });
					tx.delete(accesses, { id });
				}, ctx);
				return null;
			},
		};
	});
}
