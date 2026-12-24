// What was consumed, by hour. A session's worker tells its running totals; the hour takes what they grew by, so telling
// twice, or late, never counts twice, and no conversation is ever read.
import {
	arr,
	eq,
	type FacetHost,
	gte,
	int,
	lt,
	method,
	num,
	obj,
	type PiRoamPrincipal,
	query,
	SessionId,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import type { Totals } from "./contract.ts";
import { Spent } from "./own.ts";
import { limitsPlugin } from "./plugin.ts";

const HOUR_MS = 3_600_000;
const DAY_HOURS = 24;
/** The longest view is 30 days. */
const KEPT_DAYS = 32;

const TOTALS = { input: int(), output: int(), cacheRead: int(), cacheWrite: int(), cost: num() };
const TOTAL_NAMES = ["input", "output", "cacheRead", "cacheWrite", "cost"] as const;

/** What each session had spent when it last told. */
const SeenTable = limitsPlugin.table("seen", {
	version: 1,
	columns: { session: SessionId, provider: str(), model: str(), ...TOTALS },
	key: ["session", "provider", "model"],
});
/** `hour`: hours since the epoch. */
const HourTable = limitsPlugin.table("hours", {
	version: 1,
	columns: { hour: int(), session: SessionId, provider: str(), model: str(), ...TOTALS },
	key: ["hour", "session", "provider", "model"],
	indexes: { by_session: ["session"] },
});
/** One row: when this Pi began to count, and the day old hours were last dropped. */
const PiTable = limitsPlugin.table("pi", {
	version: 1,
	columns: { id: str(), since: int(), dropped: int() },
	key: ["id"],
});
const PI = { id: "pi" } as const;
/** A session that has told, whatever it spent. */
const TOLD = { provider: "", model: "" } as const;
const NOTHING: Totals = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0 };

export const Hour = obj({ hour: int(), session: SessionId, provider: str(), model: str(), ...TOTALS });
export type Hour = Static<typeof Hour>;

export const Store = limitsPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		/** Begins to count, once. Answers since when. */
		begin: method(obj({ now: int() }), int()),
		/**
		 * `session`'s totals now. The first time, one made before this Pi began to count (`madeAt`) is only noted: when it
		 * spent that is not known.
		 */
		tell: method(obj({ session: SessionId, madeAt: int(), now: int(), spent: arr(Spent) })),
		hours: method(obj({ from: int() }), arr(Hour)),
		forget: method(obj({ session: SessionId })),
	},
});

const keyOf = ({ hour, session, provider, model }: Hour) => ({ hour, session, provider, model });
const same = (a: Totals, b: Totals) => TOTAL_NAMES.every((name) => a[name] === b[name]);

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Store, (_params, self) => {
		const seen = self.table(SeenTable);
		const hours = self.table(HourTable);
		const pi = self.table(PiTable);
		return {
			begin: ({ now }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(pi, PI);
					if (row !== undefined) return row.since;
					tx.put(pi, { ...PI, since: now, dropped: 0 });
					return now;
				}, ctx),
			tell: ({ session, madeAt, now, spent }, ctx) =>
				self.tx(async (tx) => {
					const since = (await tx.get(pi, PI))?.since ?? now;
					const told = await tx.get(seen, { session, ...TOLD });
					if (told === undefined) tx.put(seen, { session, ...TOLD, ...NOTHING });
					const counts = told !== undefined || madeAt >= since;
					const hour = Math.floor(now / HOUR_MS);
					for (const { provider, model, ...totals } of spent) {
						const at = { session, provider, model };
						const before = (await tx.get(seen, at)) ?? NOTHING;
						if (same(before, totals)) continue;
						tx.put(seen, { ...at, ...totals });
						// Less than before: another ledger under this session (a restored Pi). Nothing to tell apart.
						if (!counts || TOTAL_NAMES.some((name) => totals[name] < before[name])) continue;
						const row = (await tx.get(hours, { hour, ...at })) ?? NOTHING;
						const grown = (name: (typeof TOTAL_NAMES)[number]) => row[name] + totals[name] - before[name];
						tx.put(hours, {
							...{ hour, ...at, input: grown("input"), output: grown("output") },
							...{ cacheRead: grown("cacheRead"), cacheWrite: grown("cacheWrite"), cost: grown("cost") },
						});
					}
					const day = Math.floor(hour / DAY_HOURS);
					const kept = await tx.get(pi, PI);
					if (kept !== undefined && kept.dropped < day) {
						tx.put(pi, { ...kept, dropped: day });
						const oldest = hour - KEPT_DAYS * DAY_HOURS;
						for await (const row of tx.rows(
							hours,
							query(HourTable).where((c) => lt(c.hour, oldest)),
						))
							tx.delete(hours, keyOf(row));
					}
					return null;
				}, ctx),
			hours: ({ from }, ctx) =>
				self.tx(async (tx) => {
					const rows: Hour[] = [];
					for await (const row of tx.rows(
						hours,
						query(HourTable).where((c) => gte(c.hour, Math.floor(from / HOUR_MS))),
					))
						rows.push(row);
					return rows;
				}, ctx),
			forget: ({ session }, ctx) =>
				self.tx(async (tx) => {
					for await (const row of tx.rows(
						seen,
						query(SeenTable).where((c) => eq(c.session, session)),
					))
						tx.delete(seen, { session, provider: row.provider, model: row.model });
					for await (const row of tx.rows(
						hours,
						query(HourTable).where((c) => eq(c.session, session)),
					))
						tx.delete(hours, keyOf(row));
					return null;
				}, ctx),
		};
	});
}
