// The bar's entry as it was last seen from a place. A page opened again draws it at once, and asks for the desk with its
// first questions instead of after the list of things has answered.
import { int, nul, obj, type Static, ThingId, union, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { plugin, usePageSlot, useThings } from "@earendil-works/pi-roam/v1/web";
import { useEffect } from "react";
import { DeskKind } from "./contract.ts";
import { whatsappPlugin } from "./plugin.ts";

const SeenSchema = union([obj({ desk: ThingId, waiting: int() }), nul()]);
type Seen = Static<typeof SeenSchema>;
const Entry = plugin(whatsappPlugin.name).pageSlot<Seen>("rail-entry", {
	initial: null,
	stored: { version: 1, schema: SeenSchema },
});

/** The entry `root`'s bar draws, `null` for none: what is there now or, until that is known, what there was. */
export function useSeenEntry(root: WorkspaceId) {
	const desks = useThings(root, { kind: DeskKind });
	const [seen, setSeen] = usePageSlot(Entry, root);
	const ready = desks.kind === "ready";
	const desk = ready ? desks.rows.at(-1)?.thing : seen?.desk;
	// Gone, or no longer this person's to see: nothing of it stays.
	const gone = desks.kind === "unavailable" || (ready && desk === undefined);
	useEffect(() => {
		if (gone) setSeen(null);
		else if (ready && desk !== undefined)
			setSeen((before) => (before?.desk === desk ? before : { desk, waiting: 0 }));
	}, [gone, ready, desk, setSeen]);
	if (gone || desk === undefined) return null;
	return { desk, waiting: seen?.desk === desk ? seen.waiting : 0, setSeen };
}
