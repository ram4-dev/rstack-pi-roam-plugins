// What stays when Pi stops: each person's team and battles, and those going on.
// Whole values, written by the arena alone, which keeps them in memory while they are in use.
import {
	arr,
	eq,
	type FacetHost,
	method,
	obj,
	oneOf,
	type PiRoamPrincipal,
	query,
	str,
} from "@earendil-works/pi-roam/v1";
import type { Team } from "./dex.ts";
import type { Battle, Choice, End } from "./engine.ts";
import { battlePlugin } from "./plugin.ts";

export type Past = { at: number; rival: string; machine: boolean; won: boolean; why: End["why"] };
export type Person = {
	person: string;
	/** The pair drawn; `null`: not yet. */
	team: Team | null;
	/** The day of the last draw asked for; `""`: none. */
	drawnOn: string;
	won: number;
	lost: number;
	/** The last ones, the newest first. */
	past: Past[];
	/** Playing with other Pis; left out: never turned on. */
	far?: { on: boolean; name: string };
};
/** `person` is `""` for the machine. */
export type Seated = { person: string; name: string; level: number; goneAt: number; again: boolean; left: boolean };
export type Playing = {
	id: string;
	seats: [Seated, Seated];
	battle: Battle;
	types: Team["types"];
	choices: [Choice | null, Choice | null];
	/** When its last turn was played, and when the one going on ends. */
	at: number;
	endsAt: number;
	/** Of one between two Pis: each one's creatures, for each Pi to know them by. */
	drawn?: { seeds: [number, number] };
};

/* What 0.1 kept, as it is now: it had creatures of its own besides, and a setting (`api`) to choose between them. */

/** Their battles and PokéAPI's pair stay; one of the plugin's own goes, and another is drawn. */
export function personOf(kept: Person | (Omit<Person, "team"> & { own: unknown; api: Team | null })): Person {
	if (!("api" in kept)) return kept;
	const { own: _own, api, ...rest } = kept;
	return { ...rest, team: api };
}
/** `undefined`: with creatures that are gone. It counts for nobody. */
export const playingOf = (kept: Playing): Playing | undefined =>
	kept.battle.sides.some(({ team }) => team.some(({ creature }) => creature.art.startsWith("own:")))
		? undefined
		: kept;

/** `body`: JSON, a `Person`, a `Playing`, or a setting: the referee's address (`referee`); `api` was of 0.1. */
const KeptTable = battlePlugin.table("kept", {
	version: 1,
	columns: { kind: str(), id: str(), body: str() },
	key: ["kind", "id"],
});
const Kind = oneOf("person", "battle", "setting");
export type Kind = "person" | "battle" | "setting";

export const Store = battlePlugin.local("store", {
	version: 1,
	params: {},
	members: {
		all: method(obj({ kind: Kind }), arr(str())),
		put: method(obj({ rows: arr(obj({ kind: Kind, id: str(), body: str() })) })),
		drop: method(obj({ kind: Kind, id: str() })),
	},
});

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Store, (_params, self) => {
		const kept = self.table(KeptTable);
		return {
			all: ({ kind }, ctx) =>
				self.tx(async (tx) => {
					const bodies: string[] = [];
					for await (const { body } of tx.rows(
						kept,
						query(KeptTable).where((c) => eq(c.kind, kind)),
					))
						bodies.push(body);
					return bodies;
				}, ctx),
			put: ({ rows }, ctx) =>
				self.tx(async (tx) => {
					for (const row of rows) tx.put(kept, row);
					return null;
				}, ctx),
			drop: (key, ctx) =>
				self.tx(async (tx) => {
					tx.delete(kept, key);
					return null;
				}, ctx),
		};
	});
}
