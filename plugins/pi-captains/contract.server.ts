// What a balancer plugs into: with one installed, `start` asks it where each crew session goes; with none, sessions
// start where they always did. A balancer copies this file: the registry's name and version bind them.

import type { Ctx, PersonId, PiRoamPrincipal, SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { LocationChoiceInput } from "@earendil-works/pi-roam/v1/sessions";
import type { CrewRole } from "./contract.ts";
import { captainsPlugin } from "./plugin.ts";
/** A crew session to place. */
export type CrewAsked = {
	/** The captain's place, where the session is made, and the person it is made for. */
	readonly home: WorkspaceId;
	readonly owner: PersonId;
	/** The captain's own session: it leads, so it takes no place. */
	readonly captain: SessionId;
	/** Where the captain's sessions start; `null`: a new folder on This device. */
	readonly usual: LocationChoiceInput | null;
	readonly machine?: string | undefined;
	readonly folder?: string | undefined;
	readonly role?: "worker" | "verifier" | "validation" | "architect" | undefined;
	readonly repo?: string | undefined;
	readonly complexity?: "low" | "medium" | "high" | undefined;
	readonly workerMachine?: string | undefined;
};

export type CrewPlaced = {
	readonly machine: string;
	readonly why: string;
	readonly discarded: readonly { readonly machine: string; readonly why: string }[];
};

export type CrewPlacer = {
	/**
	 * Chooses where the session goes, keeps the place and runs `make` there; `make` rejecting gives the place back.
	 * Rejects in words when no machine takes it. `null`: not set up (no machine was ever let in or excluded), nothing
	 * was run.
	 */
	place(
		asked: CrewAsked,
		make: (location: LocationChoiceInput) => Promise<SessionId>,
		root: Ctx<PiRoamPrincipal>,
	): Promise<CrewPlaced | null>;
};

/** Contributor: a balancer; consumer: Captains' `start`. The first by plugin name is used. */
export const CrewPlacers = captainsPlugin.registry<CrewPlacer, CrewPlacer | undefined>("crew-placer", {
	version: 1,
});

/** What a balancer with a queue plugs into besides. */
export type CrewQueue = {
	/**
	 * As `CrewPlacer.place`, but where there is no room now the session waits under its `ticket`: `queued`, nothing was
	 * run. As its turn comes the balancer tells (`Waiters`, a registry of its own, `waiting.ts`), and asked again with
	 * the same ticket it runs `make`. Rejects in words when no machine may ever take it. `null`: not set up.
	 */
	place(
		asked: CrewAsked & {
			readonly ticket: {
				readonly id: string;
				/** The session's name, and who asks for it, as people read them in the queue. */
				readonly name: string;
				readonly by: string;
				readonly urgent?: boolean | undefined;
			};
			readonly ramGb?: number | undefined;
		},
		make: (location: LocationChoiceInput) => Promise<SessionId>,
		root: Ctx<PiRoamPrincipal>,
	): Promise<CrewPlaced | { readonly queued: { readonly place: number; readonly why: string } } | null>;
	/** Takes out one that still waits, with nobody told; `false`: too late, it has its machine, or it isn't there. */
	cancel(ticket: string, root: Ctx<PiRoamPrincipal>): Promise<boolean>;
	/** The same, its machine given back if it had one: nobody will open it. */
	leave(ticket: string, root: Ctx<PiRoamPrincipal>): Promise<void>;
	/** Which of `tickets` are in the queue. */
	waiting(tickets: readonly string[], root: Ctx<PiRoamPrincipal>): Promise<readonly string[]>;
};

/** Contributor: a balancer with a queue; consumer: Captains' `startOrWait`. */
export const CrewQueues = captainsPlugin.registry<CrewQueue, CrewQueue | undefined>("crew-queue", { version: 1 });

/** A crew session's answered run, as its captain is about to hear of it. */
export type CrewEnd = {
	/** The run that ended: asked again after a restart, it is the same. */
	readonly run: string;
	readonly session: SessionId;
	/** The role the captain started it in; `null`: none. A session can't give itself one. */
	readonly role: CrewRole | null;
	readonly text: string;
	/** The repositories its captain is linked to. */
	readonly repos: readonly string[];
};

export type CrewListener = {
	/** What it answers goes to the captain with the report. One that rejects or takes long is left out. */
	ended(end: CrewEnd, root: Ctx<PiRoamPrincipal>): Promise<string | undefined>;
};

/** Contributors: whoever does something with what the crew reports; consumer: the logbook's `report`. */
export const CrewListeners = captainsPlugin.registry<CrewListener, readonly CrewListener[]>("crew-listener", {
	version: 1,
});
