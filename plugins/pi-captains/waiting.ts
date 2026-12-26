// A flock session there was no machine for: the balancer keeps its place in the queue, and here is kept what is needed
// to open it (its brief, its issue). As its turn comes it is opened as `start` would have, and the collie is told; also
// when it can't open any more, so that nobody waits by hand.

import {
	arr,
	BACKGROUND_CONTEXT,
	bool,
	type Ctx,
	contribute,
	EpochMs,
	epochNow,
	type FacetHost,
	int,
	nul,
	obj,
	oneOf,
	opt,
	type PiRoamPrincipal,
	plugin,
	reportError,
	type SessionId,
	type Static,
	str,
	union,
	until,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { homes, logbookOf } from "./board-clock.ts";
import { CrewQueues } from "./contract.server.ts";
import { type LogbookId, LogbookKind } from "./contract.ts";
import { captainsPlugin } from "./plugin.ts";
import type { Waiting, WaitingNews } from "./waiting-contract.ts";

type Root = Ctx<PiRoamPrincipal>;

const Pending = obj({
	id: str(),
	name: str(),
	brief: str(),
	call: str(),
	model: opt(ModelChoice),
	issue: opt(union([int(), str()])),
	/** What was asked of the machine, as JSON. */
	asked: str(),
	/** An automation's: it asks again by itself, and sends the first message. */
	door: bool(),
	at: EpochMs,
	/** Those of its name there before the first try to make it: one more was left by a cut. `null`: none tried yet. */
	before: union([arr(str<SessionId>()), nul()]),
});
export type Pending = Static<typeof Pending>;

/** Apart from the book: an older version of the plugin leaves it be. */
export const Pendings = captainsPlugin.thingValue(LogbookKind, "waiting", {
	version: 1,
	schema: arr(Pending),
	empty: [],
});

const Standing = obj({
	/** Where each is now and what it waits for: told every little while. */
	places: arr(obj({ id: str(), place: int(), why: str() })),
	/** An automation's that waits no more: it hears of it as it asks again. */
	over: arr(obj({ id: str(), how: oneOf("expired", "cancelled", "refused"), why: str(), at: EpochMs })),
});
type Standing = Static<typeof Standing>;
/** Apart from what is kept to open them, whose briefs are long: this changes often, those never. */
export const Standings = captainsPlugin.thingValue(LogbookKind, "waiting-now", {
	version: 1,
	schema: Standing,
	empty: { places: [], over: [] },
});
/** Longer than an automation goes on asking for one. */
const OVER_MS = 25 * 60 * 60_000;
export const withPlace = (now: Standing, { id, place, why }: Standing["places"][number]): Standing => ({
	...now,
	places: [...now.places.filter((each) => each.id !== id), { id, place, why }],
});
export const without = ({ places, over }: Standing, id: string): Standing => ({
	places: places.filter((each) => each.id !== id),
	over: over.filter(({ at }) => epochNow() - at < OVER_MS),
});
export const withOver = (now: Standing, one: Omit<Standing["over"][number], "at">): Standing => {
	const { places, over } = without(now, one.id);
	return { places, over: [...over.filter(({ id }) => id !== one.id), { ...one, at: epochNow() }] };
};

/** Without the brief: whoever sees the place sees these. The next one first. */
export const shownWaiting = (all: readonly Pending[], { places }: Standing): Waiting[] =>
	all
		.map(({ id, name, issue, at }) => {
			const { place = 0, why = "" } = places.find((each) => each.id === id) ?? {};
			return { id, name, at, place, why, issue: issue === undefined ? null : String(issue) };
		})
		.sort((a, b) => a.place - b.place);

/** Those being opened, by this server: told twice of one (the balancer was updated meanwhile), it is opened once. */
const openings = new Map<string, Promise<null>>();
export function openingOnce(id: string, open: () => Promise<null>): Promise<null> {
	const going = openings.get(id);
	if (going !== undefined) return going;
	const opening = open().finally(() => openings.delete(id));
	openings.set(id, opening);
	return opening;
}
/** The sessions of those that opened, for a collie that cancels one too late. */
const opened = new Map<string, SessionId>();
export const openedAs = (id: string) => opened.get(id);
export function noteOpened(id: string, session: SessionId): void {
	if (opened.size >= 500) opened.delete(opened.keys().next().value!);
	opened.set(id, session);
}

/** Known to the balancer by this: the logbook is found again from it, also after a restart. */
export const ticketOf = (home: WorkspaceId, thing: LogbookId, call: string) => `${home}/${thing}/${call}`;

/** When an automation last asked for one of its own that waits: one it asks for no more is not opened. */
const doors = new Map<string, number>();
const DOOR_MS = 2 * 60_000;
const began = Date.now();
export const askedAgain = (id: string) => void doors.set(id, Date.now());
export const stillAsked = (id: string) => Date.now() - (doors.get(id) ?? began) < DOOR_MS;

export const openedText = (name: string, session: SessionId, machine: string, note: string) =>
	`"${name}" waited for a machine and is open now on ${machine}: session ${session}. It has its brief and is at work.${note}`;
export const endedText = (name: string, how: "expired" | "cancelled" | "refused", why: string) =>
	`"${name}" waited for a machine and was not opened. ${
		how === "cancelled"
			? "It was cancelled in the balancer's panel"
			: how === "expired"
				? "It waited too long"
				: "No machine can take it any more"
	}: ${why}. Its brief is no longer kept: start it again if it is still needed.`;

/** The balancer's `Waiters`, copied from its `contract.server.ts`: a registry it owns, bound by name and version. */
type Waiter = {
	readonly origin: string;
	granted(ticket: string, root: Root): Promise<void>;
	ended(ticket: string, how: "expired" | "cancelled" | "refused", why: string, root: Root): Promise<void>;
	moved?(ticket: string, now: { readonly place: number; readonly why: string }, root: Root): Promise<void>;
};
const Waiters = plugin("ram4.balancer").registry<Waiter, readonly Waiter[]>("waiters", { version: 1 });

/** How often it is looked at, and how long one was asked for before it is; the tests can't wait that long. */
const LOST_MS = Number(process.env.RAM4_COLLIES_LOST_MS ?? 5 * 60_000);

export function serveWaiting(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, captainsPlugin.id("queue-waiter"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const tell = (ticket: string, news: Static<typeof WaitingNews>["news"], root: Root) => {
			const [home, thing] = ticket.split("/") as [WorkspaceId, LogbookId];
			return runtime.value.host.root(async (ctx) => {
				const book = await ctx.get(LogbookKind.contract, { workspace: home, thing });
				await withTicks(book, "work")!.waitingNews({ id: ticket, news }, ctx);
			}, root);
		};
		self.contribute(Waiters, {
			origin: captainsPlugin.name,
			granted: (ticket, root) => tell(ticket, { kind: "granted" }, root),
			ended: (ticket, how, why, root) => tell(ticket, { kind: "ended", how, why }, root),
			moved: (ticket, { place, why }, root) => tell(ticket, { kind: "moved", place, why }, root),
		});
		// Those no balancer has: it was turned off, or lost them. Their collies hear of it, and nobody waits for ever.
		const queue = self.registry(CrewQueues);
		let missing = 0;
		const look = async (root: Root) => {
			const now = queue.value;
			// Off at two looks in a row: one being updated is back by the next.
			missing = now === undefined ? missing + 1 : 0;
			if (missing === 1) return;
			for (const home of await homes(root)) {
				const thing = (await logbookOf(home, root)) as LogbookId | undefined;
				if (thing === undefined) continue;
				const book = withTicks(await root.get(LogbookKind.contract, { workspace: home, thing }), "work")!;
				const old = (await until(book.waiting, () => true, root)).filter(({ at }) => epochNow() - at > LOST_MS);
				if (old.length === 0) continue;
				const known =
					(await now?.waiting(
						old.map(({ id }) => id),
						root,
					)) ?? [];
				const why = now === undefined ? "the Balancer is off" : "the Balancer has it no more";
				for (const { id } of old)
					if (!known.includes(id))
						await book.waitingNews({ id, news: { kind: "ended", how: "refused", why } }, root);
			}
		};
		self.open(
			async () => {
				const timer = setInterval(
					() =>
						void runtime.value.host
							.root(look, BACKGROUND_CONTEXT)
							.catch((error: unknown) =>
								reportError("collies: those that wait were not looked at", error, BACKGROUND_CONTEXT),
							),
					LOST_MS,
				);
				return () => clearInterval(timer);
			},
			(stop) => stop(),
		);
	});
}
