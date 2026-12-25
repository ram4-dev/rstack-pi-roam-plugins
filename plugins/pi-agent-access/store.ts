// What must outlive a restart: the readers, what was asked and answered, and the drafts that wait. Not what they read.

import {
	arr,
	bool,
	evolveTable,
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
import { Reading, Scope, Turn } from "./contract.ts";
import { accessPlugin } from "./plugin.ts";

const ACCESS_V1 = {
	id: str(),
	owner: PersonId,
	/** Of 0.1, when a reader was a session: the one to put away (`legacy.ts`). `""`: none. */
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
const ACCESS = {
	...ACCESS_V1,
	/** Where its person stood: whose models it uses. `""`: one of 0.1. */
	place: str(),
	/** Its model, `""`: none chosen. */
	provider: str(),
	model: str(),
	thinking: str(),
	/** Each day at `daily` in `zone`, asking `ask`; `""`: never. */
	daily: str(),
	zone: str(),
	ask: str(),
	next: int(),
	unseen: int(),
	/** Questions nobody typed, on day `day` (days since 1970). */
	day: int(),
	alone: int(),
	/** What those sent to the model and got from it that day, in tokens. */
	tokens: int(),
	/** The session of 0.1 was put away. */
	retired: bool(),
};
export const KeptAccess = obj({ ...ACCESS, scopes: arr(Scope) });
export type KeptAccess = Static<typeof KeptAccess>;
const COUNTS = ["read", "next", "unseen", "day", "alone", "tokens"] as const;
/** A count that is none would keep all of a reader from being kept: it begins again. */
export const sound = (row: KeptAccess): KeptAccess =>
	COUNTS.every((name) => Number.isSafeInteger(row[name]) && row[name] >= 0)
		? row
		: {
				...row,
				...Object.fromEntries(
					COUNTS.map((name) => [name, Number.isSafeInteger(row[name]) && row[name] >= 0 ? row[name] : 0]),
				),
			};
const DRAFT = {
	id: str(),
	access: str(),
	owner: PersonId,
	kind: str<"answer" | "note">(),
	text: str(),
	revision: int(),
	at: int(),
};
/** `answers`: the message it was written for (`SourceMessage.key`). */
export const KeptDraft = obj({ ...DRAFT, scope: opt(Scope), reading: opt(Reading), answers: opt(str()) });
export type KeptDraft = Static<typeof KeptDraft>;
export const KeptTurn = obj({ access: str(), turn: Turn });
export type KeptTurn = Static<typeof KeptTurn>;

const AccessTableV1 = accessPlugin.table("accesses", {
	version: 1,
	columns: { ...ACCESS_V1, scopes: json(arr(Scope), { version: 1 }) },
	key: ["id"],
});
/** Version 2: a reader is no session; it has a model, and may have an hour. */
const AccessTable = evolveTable(AccessTableV1, (t) =>
	t
		.add("place", str({ default: "" }))
		.add("provider", str({ default: "" }))
		.add("model", str({ default: "" }))
		.add("thinking", str({ default: "" }))
		.add("daily", str({ default: "" }))
		.add("zone", str({ default: "" }))
		.add("ask", str({ default: "" }))
		.add("next", int({ default: 0 }))
		.add("unseen", int({ default: 0 }))
		.add("day", int({ default: 0 }))
		.add("alone", int({ default: 0 }))
		.add("tokens", int({ default: 0 }))
		.add("retired", bool({ default: false })),
);
const DraftTableV1 = accessPlugin.table("drafts", {
	version: 1,
	/** One scope, or none. */
	columns: { ...DRAFT, scope: json(arr(Scope), { version: 1 }) },
	key: ["id"],
});
const DraftTable = evolveTable(DraftTableV1, (t) => t.add("reading", opt(json(Reading, { version: 1 }))));
/** Readers their person cut. By itself: nothing else about a reader can keep this from being kept. */
const CutTable = accessPlugin.table("cuts", { version: 1, columns: { id: str() }, key: ["id"] });
/** Which message a draft answers, where it is known: beside the drafts, which stay as they were. */
const AnswersTable = accessPlugin.table("draft-answers", {
	version: 1,
	columns: { draft: str(), message: str() },
	key: ["draft"],
});
const TurnTable = accessPlugin.table("turns", {
	version: 1,
	columns: { id: str(), access: str(), at: int(), turn: json(Turn, { version: 1 }) },
	key: ["id"],
});

export const Store = accessPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		all: method(obj({}), obj({ accesses: arr(KeptAccess), drafts: arr(KeptDraft), turns: arr(KeptTurn) })),
		putAccess: method(KeptAccess),
		cut: method(obj({ id: str() })),
		putDraft: method(KeptDraft),
		dropDraft: method(obj({ id: str() })),
		/** `gone`: older ones that make room for it. */
		putTurn: method(obj({ access: str(), turn: Turn, gone: arr(str()) })),
		/** A reader, with its drafts and answers. */
		drop: method(obj({ id: str() })),
	},
});

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Store, (_params, self) => {
		const accesses = self.table(AccessTable);
		const drafts = self.table(DraftTable);
		const turns = self.table(TurnTable);
		const cuts = self.table(CutTable);
		const answers = self.table(AnswersTable);
		return {
			all: (_args, ctx) =>
				self.tx(async (tx) => {
					const kept = { accesses: [] as KeptAccess[], drafts: [] as KeptDraft[], turns: [] as KeptTurn[] };
					const cut = new Set<string>();
					for await (const { id } of tx.rows(cuts, query(CutTable))) cut.add(id);
					for await (const row of tx.rows(accesses, query(AccessTable)))
						kept.accesses.push(sound(cut.has(row.id) ? { ...row, cut: true, next: 0 } : row));
					const of = new Map<string, string>();
					for await (const { draft, message } of tx.rows(answers, query(AnswersTable))) of.set(draft, message);
					for await (const { scope, reading, ...row } of tx.rows(drafts, query(DraftTable)))
						kept.drafts.push({
							...row,
							...(scope[0] === undefined ? {} : { scope: scope[0] }),
							...(reading === undefined || reading === null ? {} : { reading }),
							...(of.has(row.id) ? { answers: of.get(row.id)! } : {}),
						});
					for await (const { access, turn } of tx.rows(turns, query(TurnTable))) kept.turns.push({ access, turn });
					// Ids go up with time: of two of one moment, the one put first.
					kept.turns.sort((a, b) => a.turn.at - b.turn.at || (a.turn.id < b.turn.id ? -1 : 1));
					return kept;
				}, ctx),
			putAccess: async (row, ctx) => {
				await self.tx(async (tx) => tx.put(accesses, row), ctx);
				return null;
			},
			cut: async ({ id }, ctx) => {
				await self.tx(async (tx) => tx.put(cuts, { id }), ctx);
				return null;
			},
			putDraft: async ({ scope, answers: message, ...row }, ctx) => {
				await self.tx(async (tx) => {
					tx.put(drafts, { ...row, scope: scope === undefined ? [] : [scope] });
					if (message === undefined) tx.delete(answers, { draft: row.id });
					else tx.put(answers, { draft: row.id, message });
				}, ctx);
				return null;
			},
			dropDraft: async ({ id }, ctx) => {
				await self.tx(async (tx) => {
					tx.delete(drafts, { id });
					tx.delete(answers, { draft: id });
				}, ctx);
				return null;
			},
			putTurn: async ({ access, turn, gone }, ctx) => {
				await self.tx(async (tx) => {
					tx.put(turns, { id: turn.id, access, at: turn.at, turn });
					for (const id of gone) tx.delete(turns, { id });
				}, ctx);
				return null;
			},
			drop: async ({ id }, ctx) => {
				await self.tx(async (tx) => {
					const its: string[] = [];
					const said: string[] = [];
					for await (const row of tx.rows(drafts, query(DraftTable))) if (row.access === id) its.push(row.id);
					for await (const row of tx.rows(turns, query(TurnTable))) if (row.access === id) said.push(row.id);
					for (const draft of its) {
						tx.delete(drafts, { id: draft });
						tx.delete(answers, { draft });
					}
					for (const turn of said) tx.delete(turns, { id: turn });
					tx.delete(accesses, { id });
					tx.delete(cuts, { id });
				}, ctx);
				return null;
			},
		};
	});
}
