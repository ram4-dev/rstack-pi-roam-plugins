// What the Automations plugin asks of whoever has captains, copied from its `contract.server.ts`: a registry it owns,
// bound by name and version. Without that plugin nobody reads the contribution.

import {
	type Ctx,
	type PersonId,
	type PiRoamPrincipal,
	plugin,
	type SessionId,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";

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

export const AutomationHosts = plugin("ram4.automations").registry<AutomationHost, AutomationHost | undefined>(
	"hosts",
	{
		version: 1,
	},
);
