// What a person chose, and the log. Whether a session may use the machine is never read from here: Pi says it.
import {
	arr,
	bool,
	type FacetHost,
	int,
	method,
	obj,
	oneOf,
	type PiRoamPrincipal,
	query,
	SessionId,
	type Static,
	str,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import { ACTS, LogRow } from "./contract.ts";
import { accessPlugin } from "./plugin.ts";

const CHOICE = {
	session: SessionId,
	since: int(),
	until: int(),
	/** The Admin role over all of Pi it had. */
	wasAdmin: bool(),
	/** Its own role on the machine before it was taken here; `""`: none of its own, as Pi makes sessions. */
	row: str(),
	/** Why it is not taken back yet, though it should be. */
	trouble: str(),
	/** It may not, but what it left running was not looked at to the end. */
	unfinished: bool(),
};
export const Choice = obj({ ...CHOICE, chosen: oneOf("given", "lent", "cut") });
export type Choice = Static<typeof Choice>;
const Choices = accessPlugin.table("choices", {
	version: 1,
	columns: { ...CHOICE, chosen: str<Choice["chosen"]>() },
	key: ["session"],
});

/** What a session had when the machine was taken from everyone, for as long as that lasts. */
const BEFORE = {
	session: SessionId,
	name: str(),
	since: int(),
	until: int(),
	wasAdmin: bool(),
	row: str(),
	/** It administered Pi, by a role: with these plugin roles, one a line. */
	admin: bool(),
	extras: str(),
	/** It was lent that role for a while, which nobody can give back as it was. */
	raised: bool(),
};
export const Before = obj({ ...BEFORE, chosen: oneOf("free", "given", "lent", "cut") });
export type Before = Static<typeof Before>;
const Befores = accessPlugin.table("before", {
	version: 1,
	columns: { ...BEFORE, chosen: str<Before["chosen"]>() },
	key: ["session"],
});

const LogTable = accessPlugin.table("log", {
	version: 1,
	columns: { id: str(), at: int(), act: str<LogRow["act"]>(), who: str(), name: str() },
	key: ["id"],
});
const LOGGED = 200;
export const SHOWN = 30;

const Settings = accessPlugin.table("settings", {
	version: 1,
	columns: {
		id: str(),
		newOnes: str<"all" | "chosen">(),
		/** When it was taken from everyone, 0 when it is not, and how new ones were born before. */
		everyoneAt: int(),
		newBefore: str<"all" | "chosen">(),
	},
	key: ["id"],
});
const ID = { id: "pi" } as const;
const FIRST = { ...ID, newOnes: "all", everyoneAt: 0, newBefore: "all" } as const;

const NewOnes = oneOf("all", "chosen");
export const Kept = obj({
	newOnes: NewOnes,
	everyoneAt: int(),
	newBefore: NewOnes,
	choices: arr(Choice),
	before: arr(Before),
	log: arr(LogRow),
});
export type Kept = Static<typeof Kept>;
const Noted = obj({ act: oneOf(...ACTS), who: str(), name: str() });

export const Store = accessPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		all: method(obj({}), Kept),
		/** Writes `choices` and what is said of them, in one. */
		write: method(obj({ choices: arr(Choice), notes: arr(Noted) })),
		/** What they ran was ended, or why not: of the same cut (`since`) only, as it may have been given again meanwhile. */
		finish: method(obj({ ended: arr(obj({ session: SessionId, since: int(), trouble: str() })) })),
		setNew: method(obj({ newOnes: NewOnes })),
		/** It is taken from everyone from `at` on: new ones are born without it, and `before` is what there was. */
		everyone: method(obj({ at: int(), before: arr(Before) })),
		/** That is over: `choices` are what is left of it, and all others are forgotten. */
		over: method(obj({ choices: arr(Choice), notes: arr(Noted) })),
		forget: method(obj({ sessions: arr(SessionId) })),
	},
});

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Store, (_params, self) => {
		const choices = self.table(Choices);
		const log = self.table(LogTable);
		const settings = self.table(Settings);
		const befores = self.table(Befores);
		return {
			all: (_args, ctx) =>
				self.tx(async (tx) => {
					const all: Choice[] = [];
					for await (const row of tx.rows(choices, query(Choices))) all.push(row);
					const said: LogRow[] = [];
					for await (const row of tx.rows(log, query(LogTable))) said.push(row);
					said.sort((a, b) => (a.id < b.id ? 1 : -1));
					const before: Before[] = [];
					for await (const row of tx.rows(befores, query(Befores))) before.push(row);
					const { id: _id, ...set } = (await tx.get(settings, ID)) ?? FIRST;
					return {
						...set,
						choices: all,
						before,
						log: said.slice(0, SHOWN),
					};
				}, ctx),
			write: ({ choices: rows, notes }, ctx) =>
				self.tx(async (tx) => {
					for (const row of rows) tx.put(choices, row);
					for (const note of notes) tx.put(log, { id: uuidv7(), at: Date.now(), ...note });
					if (notes.length === 0) return null;
					const ids: string[] = [];
					for await (const row of tx.rows(log, query(LogTable))) ids.push(row.id);
					for (const id of ids.sort().slice(0, Math.max(0, ids.length - LOGGED))) tx.delete(log, { id });
					return null;
				}, ctx),
			finish: ({ ended }, ctx) =>
				self.tx(async (tx) => {
					for (const { session, since, trouble } of ended) {
						const row = await tx.get(choices, { session });
						if (row?.chosen === "cut" && row.since === since)
							tx.put(choices, { ...row, trouble, unfinished: trouble !== "" });
					}
					return null;
				}, ctx),
			setNew: ({ newOnes }, ctx) =>
				self.tx(async (tx) => {
					tx.put(settings, { ...((await tx.get(settings, ID)) ?? FIRST), newOnes });
					return null;
				}, ctx),
			everyone: ({ at, before }, ctx) =>
				self.tx(async (tx) => {
					const set = (await tx.get(settings, ID)) ?? FIRST;
					tx.put(settings, { ...ID, newOnes: "chosen", everyoneAt: at, newBefore: set.newOnes });
					for (const row of before) tx.put(befores, row);
					return null;
				}, ctx),
			over: ({ choices: rows, notes }, ctx) =>
				self.tx(async (tx) => {
					const set = (await tx.get(settings, ID)) ?? FIRST;
					tx.put(settings, { ...FIRST, newOnes: set.newBefore });
					for await (const { session } of tx.rows(befores, query(Befores))) tx.delete(befores, { session });
					const stay = new Set(rows.map(({ session }) => session));
					for await (const { session } of tx.rows(choices, query(Choices)))
						if (!stay.has(session)) tx.delete(choices, { session });
					for (const row of rows) tx.put(choices, row);
					for (const note of notes) tx.put(log, { id: uuidv7(), at: Date.now(), ...note });
					return null;
				}, ctx),
			forget: ({ sessions }, ctx) =>
				self.tx(async (tx) => {
					for (const session of sessions) {
						tx.delete(choices, { session });
						tx.delete(befores, { session });
					}
					return null;
				}, ctx),
		};
	});
}
