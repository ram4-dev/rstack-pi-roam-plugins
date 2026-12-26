// What this plugin asks of others on the server, each optional. Captains contributes to `AutomationHosts` and Balancer
// to `AutomationPlacers`, from a copy of this file: the registries' names and versions bind them.

import {
	type Ctx,
	type PersonId,
	type PiRoamPrincipal,
	plugin,
	type SessionId,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { LocationChoiceInput } from "@earendil-works/pi-roam/v1/sessions";
import { automationsPlugin } from "./plugin.ts";

type Root = Ctx<PiRoamPrincipal>;
export type CaptainThere = { readonly captain: SessionId; readonly owner: PersonId | null; readonly name: string };

export type AutomationHost = {
	/** The captain whose place `place` is; `null`: it is no captain's, or it has none yet. */
	captainAt(place: WorkspaceId, root: Root): Promise<CaptainThere | null>;
	/** The place `session` is the captain of; `null`: it is no captain. */
	placeOf(session: SessionId, root: Root): Promise<WorkspaceId | null>;
	/** Whether `session` is in the crew of the captain at `place` now. */
	inCrew(place: WorkspaceId, session: SessionId, root: Root): Promise<boolean>;
	/** Opens a crew session for the captain at `place`, empty, as its own `start` does: its limit and its balancer. */
	open(
		asked: { readonly place: WorkspaceId; readonly name: string; readonly call: string },
		root: Root,
	): Promise<
		| { readonly opened: true; readonly session: SessionId }
		/**
		 * No room now: the crew is full, or no machine takes it. Nothing was made. `over`: it waited in a queue and waits no
		 * more, so asking again is of no use; left out by a Collies from before there was one.
		 */
		| { readonly opened: false; readonly why: string; readonly over?: "expired" | "cancelled" | "refused" }
	>;
};

export const AutomationHosts = automationsPlugin.registry<AutomationHost, AutomationHost | undefined>("hosts", {
	version: 1,
});

export type AutomationPlacer = {
	/**
	 * Chooses where a person's automation opens its session, keeps the place and runs `make` there; `make` rejecting
	 * gives the place back. `usual`: where sessions of that place start, used when its machine is chosen. A string: why
	 * no machine takes it now, nothing was run. `null`: not set up, nothing was run.
	 */
	place(
		asked: { readonly home: WorkspaceId; readonly owner: PersonId; readonly usual: LocationChoiceInput | null },
		make: (location: LocationChoiceInput) => Promise<SessionId>,
		root: Ctx<PiRoamPrincipal>,
	): Promise<{ readonly session: SessionId } | string | null>;
};

/** What a balancer with a queue plugs into besides: a session there is no room for keeps its place in it. */
export type AutomationQueue = {
	/**
	 * As `AutomationPlacer.place`, but with no room now it waits under its `ticket`: `queued`, nothing was run. As its
	 * turn comes the balancer tells (`Waiters`), and asked again with the same ticket it runs `make`; asked before that,
	 * it is where it was. Rejects in words when no machine may ever take it. `null`: not set up, nothing was run.
	 */
	place(
		asked: {
			readonly home: WorkspaceId;
			readonly owner: PersonId;
			readonly usual: LocationChoiceInput | null;
			/** `name` and `by`: the session's, and who asks for it, as people read them in the queue. */
			readonly ticket: { readonly id: string; readonly name: string; readonly by: string };
		},
		make: (location: LocationChoiceInput) => Promise<SessionId>,
		root: Ctx<PiRoamPrincipal>,
	): Promise<
		{ readonly session: SessionId } | { readonly queued: { readonly place: number; readonly why: string } } | null
	>;
	/** Takes it out, its machine given back if it had one: nobody will open it. */
	leave(ticket: string, root: Ctx<PiRoamPrincipal>): Promise<void>;
};
export const AutomationQueues = automationsPlugin.registry<AutomationQueue, AutomationQueue | undefined>("queue", {
	version: 1,
});

/** The balancer's own registry, copied from its `contract.server.ts`: it tells here what became of one that waits. */
export type Waiter = {
	readonly origin: string;
	granted(ticket: string, root: Root): Promise<void>;
	ended(ticket: string, how: "expired" | "cancelled" | "refused", why: string, root: Root): Promise<void>;
};
export const Waiters = plugin("ram4.balancer").registry<Waiter, readonly Waiter[]>("waiters", { version: 1 });

export const AutomationPlacers = automationsPlugin.registry<AutomationPlacer, AutomationPlacer | undefined>("placers", {
	version: 1,
});
