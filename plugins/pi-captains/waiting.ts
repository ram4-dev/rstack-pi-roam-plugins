// A flock session there was no machine for: the balancer keeps its place in the queue, and here is kept what is needed
// to open it (its brief, its issue). As its turn comes it is opened as `start` would have, and the collie is told; also
// when it can't open any more, so that nobody waits by hand.

import {
	arr,
	bool,
	type Ctx,
	contribute,
	EpochMs,
	type FacetHost,
	int,
	nul,
	obj,
	opt,
	type PiRoamPrincipal,
	plugin,
	type SessionId,
	type Static,
	str,
	union,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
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
	place: int(),
	why: str(),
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

/** Without the brief: whoever sees the place sees these. */
export const shownWaiting = (all: readonly Pending[]): Waiting[] =>
	all.map(({ id, name, issue, at, place, why }) => ({
		...{ id, name, at, place, why },
		issue: issue === undefined ? null : String(issue),
	}));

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
	});
}
