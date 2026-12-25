// What the person writes, in Pi's store: tables of their own beside the accounts', which an earlier version doesn't see.
// A row only changes from what it was read as (`stamp`): of two that change it at once, the second changes nothing.

import {
	arr,
	bool,
	type FacetHost,
	int,
	json,
	method,
	nul,
	obj,
	PersonId,
	type PiRoamPrincipal,
	query,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { mailPlugin } from "./plugin.ts";

const Someone = obj({ name: str(), address: str() });
/** The mail itself; empty once it went and its copy is among the sent. */
export const Mail = obj({
	how: str<How>(),
	fromName: str(),
	fromAddress: str(),
	...{ to: arr(Someone), cc: arr(Someone), bcc: arr(Someone) },
	subject: str(),
	/** `clean` (rich.ts). */
	body: str(),
	/** What it answers or hands on, in words. */
	quote: union([nul(), obj({ head: str(), text: str() })]),
	quoted: bool(),
	/** The `Message-ID` it answers, and those before it. */
	answers: str(),
	refs: arr(str()),
	/** The address it came to, when it isn't good to answer from; `""`. */
	unfit: str(),
	/** Its answer goes to another address than the sender's. */
	instead: union([nul(), obj({ asked: arr(Someone), sender: Someone })]),
	/** By `id` in the plugin's folder (`letters.ts`). */
	files: arr(obj({ id: str(), name: str(), size: int() })),
});
export type Mail = Static<typeof Mail>;
export type How = "new" | "answer" | "all" | "forward";
/** DESIGN.md, «Sale una sola vez». */
export type State = "draft" | "queued" | "sending" | "handed" | "sent" | "failed" | "unknown";

const COLUMNS = {
	id: str(),
	owner: PersonId,
	/** What it goes out from; `""`: not chosen yet. */
	account: str(),
	/** The conversation it was written in, and whose account's that is; `""`: none. */
	thread: str(),
	home: str(),
	/** The `Message-ID` of what it answers: written once for each. */
	of: str(),
	state: str<State>(),
	/** What the person wrote last: goes up with each change of theirs. */
	rev: int(),
	stamp: int(),
	made: int(),
	changed: int(),
	/** When it goes, or went. */
	at: int(),
	/** The same in every try. */
	msgid: str(),
	/** The try under way. */
	run: str(),
	/** It may have gone in an earlier try. */
	doubt: bool(),
	copied: bool(),
	/** To be told once (contract.ts; `told`: that it has no copy yet, was), and the address it really went out from; `""`. */
	note: str<"" | "swapped" | "found" | "told">(),
	went: str(),
	trouble: str(),
	code: str(),
};
const MAIL = { version: 1 } as const;
const PEOPLE = { version: 1 } as const;
export const Written = obj({ ...COLUMNS, people: arr(str()), mail: Mail });
export type Written = Static<typeof Written>;
const Table = mailPlugin.table("letters", {
	version: 1,
	columns: { ...COLUMNS, people: json(arr(str()), PEOPLE), mail: json(Mail, MAIL) },
	key: ["id"],
});

/** The person's addresses, but for each account's own, as they turned out when something was sent from them. */
export const Tried = obj({ account: str(), address: str(), stands: str<"yes" | "taken" | "no">(), at: int() });
export type Tried = Static<typeof Tried>;
const FromsTable = mailPlugin.table("letter-froms", {
	version: 1,
	columns: { account: str(), address: str(), stands: str<"yes" | "taken" | "no">(), at: int() },
	key: ["account", "address"],
});

export const LettersStore = mailPlugin.local("letters", {
	version: 1,
	params: {},
	members: {
		all: method(obj({}), arr(Written)),
		one: method(obj({ id: str() }), union([nul(), Written])),
		/** Puts `row` where the one of stamp `was` is; 0: where there is none. */
		swap: method(obj({ was: int(), row: Written }), bool()),
		drop: method(obj({ id: str(), was: int() }), bool()),
		froms: method(obj({}), arr(Tried)),
		mark: method(Tried),
	},
});

export function serveLetters(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(LettersStore, (_params, self) => {
		const table = self.table(Table);
		const froms = self.table(FromsTable);
		return {
			all: (_args, ctx) =>
				self.tx(async (tx) => {
					const rows: Written[] = [];
					for await (const row of tx.rows(table, query(Table))) rows.push(row);
					return rows;
				}, ctx),
			froms: (_args, ctx) =>
				self.tx(async (tx) => {
					const rows: Tried[] = [];
					for await (const row of tx.rows(froms, query(FromsTable))) rows.push(row);
					return rows;
				}, ctx),
			mark: async (row, ctx) => {
				await self.tx(async (tx) => tx.put(froms, row), ctx);
				return null;
			},
			one: ({ id }, ctx) => self.tx(async (tx) => (await tx.get(table, { id })) ?? null, ctx),
			swap: ({ was, row }, ctx) =>
				self.tx(async (tx) => {
					if (((await tx.get(table, { id: row.id }))?.stamp ?? 0) !== was) return false;
					tx.put(table, row);
					return true;
				}, ctx),
			drop: ({ id, was }, ctx) =>
				self.tx(async (tx) => {
					if ((await tx.get(table, { id }))?.stamp !== was) return false;
					tx.delete(table, { id });
					return true;
				}, ctx),
		};
	});
}
