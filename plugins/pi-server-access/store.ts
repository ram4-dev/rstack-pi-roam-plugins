// What this plugin took and has not given back, one note per session, and the log. A note is written before anything is
// taken, and what it says one had never changes while it stands: it is all that can be given back.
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
import { ACTS, HOWS, LogRow } from "./contract.ts";
import { accessPlugin } from "./plugin.ts";

const CUT = {
	session: SessionId,
	name: str(),
	at: int(),
	/** Its own role on the machine before; `""`: none of its own, as Pi makes sessions. */
	row: str(),
	/** It administered all of Pi by a role, with these plugin roles, one a line. */
	admin: bool(),
	extras: str(),
	/** That role was taken too. */
	lowered: bool(),
	/** Those without the machine that could have opened it, when it was born: ids, one a line. */
	openers: str(),
	/** This wrote on the machine that it is kept out: before that, what is there is not a change of anybody's. */
	taken: bool(),
	/** Why it still may use the machine; `""`: it may not. */
	trouble: str(),
	/** What it ran was not ended yet, as far as is known. */
	unfinished: bool(),
};
export const Cut = obj({ ...CUT, how: oneOf(...HOWS) });
export type Cut = Static<typeof Cut>;
const Cuts = accessPlugin.table("cuts", {
	version: 1,
	columns: { ...CUT, how: str<Cut["how"]>() },
	key: ["session"],
});

/**
 * An MCP server that this turns off: how it was reached, as JSON, and the sessions it is off for, one a line. It stands
 * until the server is seen to be as it was. `turning`: it is to be off, and wasn't seen so yet; `back`: a person gave it
 * back, and it wasn't seen on yet. Either is gone on with after Pi starts again.
 */
const STOPPED = { server: str<ThingId>(), place: WorkspaceId, name: str(), transport: str(), users: str() };
export const Stopped = obj({ ...STOPPED, phase: oneOf("turning", "off", "back") });
export type Stopped = Static<typeof Stopped>;
const StoppedTable = accessPlugin.table("mcp-off", {
	version: 1,
	columns: { ...STOPPED, phase: str<Stopped["phase"]>() },
	key: ["server"],
});

const LogTable = accessPlugin.table("log", {
	version: 1,
	columns: { id: str(), at: int(), act: str<LogRow["act"]>(), who: str(), name: str() },
	key: ["id"],
});
const LOGGED = 200;
const SHOWN = 30;

/** `everyoneAt`: since when it is taken from everyone; 0: it is not. */
const State = accessPlugin.table("state", { version: 1, columns: { id: str(), everyoneAt: int() }, key: ["id"] });
const ID = { id: "pi" } as const;

const Noted = obj({ act: oneOf(...ACTS), who: str(), name: str() });
export type Noted = Static<typeof Noted>;

export const Store = accessPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		all: method(obj({}), obj({ everyoneAt: int(), cuts: arr(Cut), stopped: arr(Stopped) })),
		/** All of it or none. */
		write: method(
			obj({
				cuts: arr(Cut),
				gone: arr(SessionId),
				stopped: arr(Stopped),
				started: arr(str<ThingId>()),
				/** -1: as it is. */
				everyoneAt: int(),
				notes: arr(Noted),
			}),
		),
		log: method(obj({}), arr(LogRow)),
	},
});

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Store, (_params, self) => {
		const [cuts, stops, log, state] = [
			self.table(Cuts),
			self.table(StoppedTable),
			self.table(LogTable),
			self.table(State),
		];
		return {
			all: (_args, ctx) =>
				self.tx(async (tx) => {
					const all: Cut[] = [];
					for await (const row of tx.rows(cuts, query(Cuts))) all.push(row);
					const stopped: Stopped[] = [];
					for await (const row of tx.rows(stops, query(StoppedTable))) stopped.push(row);
					return { everyoneAt: (await tx.get(state, ID))?.everyoneAt ?? 0, cuts: all, stopped };
				}, ctx),
			write: ({ cuts: rows, gone, stopped, started, everyoneAt, notes }, ctx) =>
				self.tx(async (tx) => {
					for (const session of gone) tx.delete(cuts, { session });
					for (const row of rows) tx.put(cuts, row);
					for (const server of started) tx.delete(stops, { server });
					for (const row of stopped) tx.put(stops, row);
					if (everyoneAt >= 0) tx.put(state, { ...ID, everyoneAt });
					if (notes.length === 0) return null;
					const ids: string[] = [];
					for await (const row of tx.rows(log, query(LogTable))) ids.push(row.id);
					for (const id of ids.sort().slice(0, Math.max(0, ids.length + notes.length - LOGGED)))
						tx.delete(log, { id });
					for (const note of notes) tx.put(log, { id: uuidv7(), at: Date.now(), ...note });
					return null;
				}, ctx),
			log: (_args, ctx) =>
				self.tx(async (tx) => {
					const said: LogRow[] = [];
					for await (const row of tx.rows(log, query(LogTable))) said.push(row);
					return said.sort((a, b) => (a.id < b.id ? 1 : -1)).slice(0, SHOWN);
				}, ctx),
		};
	});
}
