// What the Inbox asks of whoever has collies, to give one what its person asks of it: a registry it owns, bound by name
// and version. Without that plugin nobody reads the contribution.

import { type Ctx, type PiRoamPrincipal, plugin, type SessionId, type WorkspaceId } from "@earendil-works/pi-roam/v1";

export type ErrandCaptain = {
	/** The collie's own session at `place`; `null`: it is no collie's, or it has none yet. */
	captainAt(place: WorkspaceId, root: Ctx<PiRoamPrincipal>): Promise<{ readonly captain: SessionId } | null>;
};
export const ErrandCaptains = plugin("ram4.inbox").registry<ErrandCaptain, ErrandCaptain | undefined>("captains", {
	version: 1,
});
