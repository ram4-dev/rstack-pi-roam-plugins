// What this plugin takes from Captains (its `contract.server.ts`), copied: bound by name and version.

import { type Ctx, type PiRoamPrincipal, plugin, type SessionId } from "@earendil-works/pi-roam/v1";

export type CrewEnd = {
	/** The run that ended: asked again after a restart, it is the same. */
	readonly run: string;
	readonly session: SessionId;
	/** The role the captain started it in; `null`: none. */
	readonly role: string | null;
	readonly text: string;
	/** The repositories its captain is linked to. */
	readonly repos: readonly string[];
};
/** Hears a crew session's answered run; its answer, where it gives one, is told to the captain with the report. */
export type CrewListener = {
	ended(end: CrewEnd, root: Ctx<PiRoamPrincipal>): Promise<string | undefined>;
};
export const CrewListeners = plugin("ram4.captains").registry<CrewListener, readonly CrewListener[]>("crew-listener", {
	version: 1,
});
