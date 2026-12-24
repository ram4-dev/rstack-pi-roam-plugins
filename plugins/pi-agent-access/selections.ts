import { CaptainPlace } from "./captains.ts";
import { accessPlugin } from "./plugin.ts";

/** The captains a reader may work for, from where the person stands. */
export const CaptainsBelow = accessPlugin.selection("captains", {
	kinds: [CaptainPlace],
	depth: "below",
	sort: [{ by: "touchedAt", dir: "desc" }],
});
