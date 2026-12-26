// The contract with the Automations plugin, its `contract.server.ts` copied: a registry it owns, bound by name and
// version. Without that plugin the contribution waits unread.

import {
	type Ctx,
	type PersonId,
	type PiRoamPrincipal,
	plugin,
	type SessionId,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { LocationChoiceInput } from "@earendil-works/pi-roam/v1/sessions";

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

export const AutomationPlacers = plugin("ram4.automations").registry<AutomationPlacer, AutomationPlacer | undefined>(
	"placers",
	{ version: 1 },
);
/** The same for what a person asks of an agent from the Inbox: a registry of that plugin's, bound the same way. */
export const ErrandPlacers = plugin("ram4.inbox").registry<AutomationPlacer, AutomationPlacer | undefined>("placers", {
	version: 1,
});
