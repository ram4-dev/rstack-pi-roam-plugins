// What a balancer plugs into: with one installed, `start` asks it where each crew session goes; with none, sessions
// start where they always did. A balancer copies this file: the registry's name and version bind them.

import type { Ctx, PersonId, PiRoamPrincipal, SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { LocationChoiceInput } from "@earendil-works/pi-roam/v1/sessions";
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
