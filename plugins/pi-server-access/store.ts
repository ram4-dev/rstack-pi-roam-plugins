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
	type ThingId,
	uuidv7,
	WorkspaceId,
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
	/** With these plugin roles, one a line. */
	extras: str(),
	/** How long a loan has run for certain, in ms, whatever the clock says. */
	spent: int(),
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
	spent: int(),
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

/** The MCP servers this turned off, and how each was reached (its transport, as JSON). */
const STOPPED = { server: str<ThingId>(), place: WorkspaceId, name: str(), transport: str() };
export const Stopped = obj(STOPPED);
export type Stopped = Static<typeof Stopped>;
const StoppedTable = accessPlugin.table("stopped", { version: 1, columns: STOPPED, key: ["server"] });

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
	stopped: arr(Stopped),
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
		setNew: method(obj({ newOnes: NewOnes })),
		/** It is taken from everyone from `at` on: new ones are born without it. */
		everyone: method(obj({ at: int(), who: str() })),
		/** What one had before that; the first word counts. */
		had: method(obj({ before: Before })),
		/** That ends: new ones are born as before. What there was stays known until `over`. */
		ending: method(obj({})),
		over: method(obj({ who: str() })),
		stopped: method(obj({ stopped: Stopped })),
		started: method(obj({ server: str<ThingId>() })),
		/** Nobody chooses for it any more. */
		unchoose: method(obj({ session: SessionId })),
		log: method(obj({}), arr(LogRow)),
		forget: method(obj({ sessions: arr(SessionId) })),
	},
});

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Store, (_params, self) => {
		const choices = self.table(Choices);
		const log = self.table(LogTable);
		const settings = self.table(Settings);
		const befores = self.table(Befores);
		const stops = self.table(StoppedTable);
		return {
			all: (_args, ctx) =>
				self.tx(async (tx) => {
					const all: Choice[] = [];
					for await (const row of tx.rows(choices, query(Choices))) all.push(row);
					const before: Before[] = [];
					for await (const row of tx.rows(befores, query(Befores))) before.push(row);
					const stopped: Stopped[] = [];
					for await (const row of tx.rows(stops, query(StoppedTable))) stopped.push(row);
					const { id: _id, ...set } = (await tx.get(settings, ID)) ?? FIRST;
					return {
						...set,
						choices: all,
						before,
						stopped,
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
			setNew: ({ newOnes }, ctx) =>
				self.tx(async (tx) => {
					tx.put(settings, { ...((await tx.get(settings, ID)) ?? FIRST), newOnes });
					return null;
				}, ctx),
			everyone: ({ at, who }, ctx) =>
				self.tx(async (tx) => {
					const set = (await tx.get(settings, ID)) ?? FIRST;
					// Taken again while it lasts, what there was before the first time is still what counts.
					if (set.everyoneAt === 0)
						tx.put(settings, { ...ID, newOnes: "chosen", everyoneAt: at, newBefore: set.newOnes });
					else tx.put(settings, { ...set, newOnes: "chosen" });
					tx.put(log, { id: uuidv7(), at: Date.now(), act: "cutAll", who, name: "" });
					return null;
				}, ctx),
			had: ({ before }, ctx) =>
				self.tx(async (tx) => {
					if ((await tx.get(befores, { session: before.session })) === undefined) tx.put(befores, before);
					return null;
				}, ctx),
			ending: (_args, ctx) =>
				self.tx(async (tx) => {
					const set = (await tx.get(settings, ID)) ?? FIRST;
					tx.put(settings, { ...set, newOnes: set.newBefore });
					return null;
				}, ctx),
			over: ({ who }, ctx) =>
				self.tx(async (tx) => {
					const set = (await tx.get(settings, ID)) ?? FIRST;
					tx.put(settings, { ...FIRST, newOnes: set.newBefore });
					for await (const { session } of tx.rows(befores, query(Befores))) tx.delete(befores, { session });
					tx.put(log, { id: uuidv7(), at: Date.now(), act: "restored", who, name: "" });
					return null;
				}, ctx),
			stopped: ({ stopped }, ctx) =>
				self.tx(async (tx) => {
					tx.put(stops, stopped);
					return null;
				}, ctx),
			started: ({ server }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(stops, { server });
					return null;
				}, ctx),
			unchoose: ({ session }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(choices, { session });
					return null;
				}, ctx),
			log: (_args, ctx) =>
				self.tx(async (tx) => {
					const said: LogRow[] = [];
					for await (const row of tx.rows(log, query(LogTable))) said.push(row);
					return said.sort((a, b) => (a.id < b.id ? 1 : -1)).slice(0, SHOWN);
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
