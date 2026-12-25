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

const LogTable = accessPlugin.table("log", {
	version: 1,
	columns: { id: str(), at: int(), act: str<LogRow["act"]>(), who: str(), name: str() },
	key: ["id"],
});
const LOGGED = 200;
export const SHOWN = 30;

const Settings = accessPlugin.table("settings", {
	version: 1,
	columns: { id: str(), newOnes: str<"all" | "chosen">() },
	key: ["id"],
});
const ID = { id: "pi" } as const;

export const Kept = obj({ newOnes: oneOf("all", "chosen"), choices: arr(Choice), log: arr(LogRow) });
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
		setNew: method(obj({ newOnes: oneOf("all", "chosen") })),
		forget: method(obj({ sessions: arr(SessionId) })),
	},
});

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Store, (_params, self) => {
		const choices = self.table(Choices);
		const log = self.table(LogTable);
		const settings = self.table(Settings);
		return {
			all: (_args, ctx) =>
				self.tx(async (tx) => {
					const all: Choice[] = [];
					for await (const row of tx.rows(choices, query(Choices))) all.push(row);
					const said: LogRow[] = [];
					for await (const row of tx.rows(log, query(LogTable))) said.push(row);
					said.sort((a, b) => (a.id < b.id ? 1 : -1));
					return {
						newOnes: (await tx.get(settings, ID))?.newOnes ?? "all",
						choices: all,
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
					tx.put(settings, { ...ID, newOnes });
					return null;
				}, ctx),
			forget: ({ sessions }, ctx) =>
				self.tx(async (tx) => {
					for (const session of sessions) tx.delete(choices, { session });
					return null;
				}, ctx),
		};
	});
}
