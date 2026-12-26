// The contracts by which Collies and Automations let their sessions wait here, copied from their `contract.server.ts`:
// registries they own, bound by name and version. Without them the contributions wait unread.

import {
	type Ctx,
	type PersonId,
	type PiRoamPrincipal,
	plugin,
	type SessionId,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { LocationChoiceInput } from "@earendil-works/pi-roam/v1/sessions";
import type { CrewAsked, CrewPlaced } from "./captains.ts";

type Root = Ctx<PiRoamPrincipal>;
type Make = (location: LocationChoiceInput) => Promise<SessionId>;

/** The same session each time it is asked for: how it is known in the queue. */
export type Ticket = {
	readonly id: string;
	/** The session's name, and who asks for it, as people read them in the queue. */
	readonly name: string;
	readonly by: string;
	readonly urgent?: boolean | undefined;
};
export type Queued = { readonly place: number; readonly why: string };

export type CrewQueue = {
	/**
	 * As `CrewPlacer.place`, but where there is no room now the session waits under its ticket (`queued`, nothing was
	 * run) until `Waiters` tells. Asked again while it waits, it is the same one, where it was. Rejects in words when no
	 * machine may ever take it. `null`: not set up, nothing was run.
	 */
	place(
		asked: CrewAsked & { readonly ticket: Ticket; readonly ramGb?: number | undefined },
		make: Make,
		root: Root,
	): Promise<CrewPlaced | { readonly queued: Queued } | null>;
	/** Takes out one that still waits, with nobody told; `false`: too late, it has its machine, or it isn't there. */
	cancel(ticket: string, root: Root): Promise<boolean>;
	/** The same, its machine given back if it had one: nobody will open it. */
	leave(ticket: string, root: Root): Promise<void>;
	/** Which of `tickets` are in the queue. */
	waiting(tickets: readonly string[], root: Root): Promise<readonly string[]>;
};
export const CrewQueues = plugin("ram4.captains").registry<CrewQueue, CrewQueue | undefined>("crew-queue", {
	version: 1,
});

export type AutomationQueue = {
	/** As `CrewQueue.place`, for a person's automation. */
	place(
		asked: {
			readonly home: WorkspaceId;
			readonly owner: PersonId;
			readonly usual: LocationChoiceInput | null;
			readonly ticket: Ticket;
		},
		make: Make,
		root: Root,
	): Promise<{ readonly session: SessionId } | { readonly queued: Queued } | null>;
	/** Takes it out, its machine given back if it had one: nobody will open it. */
	leave(ticket: string, root: Root): Promise<void>;
};
export const AutomationQueues = plugin("ram4.automations").registry<AutomationQueue, AutomationQueue | undefined>(
	"queue",
	{ version: 1 },
);
