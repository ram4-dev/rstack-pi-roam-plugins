// What the Agent access plugin asks of whoever has captains, copied from its `contract.server.ts`: a registry it owns,
// bound by name and version. Without that plugin nobody reads the contribution.

import { type Ctx, type PiRoamPrincipal, plugin, type SessionId, type WorkspaceId } from "@earendil-works/pi-roam/v1";

export type AccessCaptains = {
	/** The captain whose place `place` is; `null`: it is no captain's, or it has none yet. */
	captainAt(
		place: WorkspaceId,
		root: Ctx<PiRoamPrincipal>,
	): Promise<{ readonly captain: SessionId; readonly name: string } | null>;
};

export const AccessCaptainsRegistry = plugin("ram4.agent-access").registry<AccessCaptains, AccessCaptains | undefined>(
	"captains",
	{ version: 1 },
);
