// What Collies tells whoever wants to hear of its flocks' reports, copied from its `contract.server.ts`: a registry it
// owns, bound by name and version. Without that plugin nobody reads the contribution.

import { type Ctx, type PiRoamPrincipal, plugin, type SessionId } from "@earendil-works/pi-roam/v1";

/** A crew session's answered run, as its captain is about to hear of it. */
export type CrewEnd = {
	readonly run: string;
	readonly session: SessionId;
	readonly role: string | null;
	readonly text: string;
	readonly repos: readonly string[];
};
export type CrewListener = {
	/** What it answers goes to the captain with the report. */
	ended(end: CrewEnd, root: Ctx<PiRoamPrincipal>): Promise<string | undefined>;
};
export const CrewListeners = plugin("ram4.captains").registry<CrewListener, readonly CrewListener[]>("crew-listener", {
	version: 1,
});
