// The contract with the Captains plugin (0.6.0 or later, its `contract.server.ts`), copied: a registry it
// owns, bound by name and version. With Captains absent the contribution waits unread; without this plugin Captains
// starts its sessions as it always did.

import {
	type Ctx,
	type PersonId,
	type PiRoamPrincipal,
	plugin,
	type SessionId,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { LocationChoiceInput } from "@earendil-works/pi-roam/v1/sessions";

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
export const CrewPlacers = plugin("ram4.captains").registry<CrewPlacer, CrewPlacer | undefined>("crew-placer", {
	version: 1,
});
