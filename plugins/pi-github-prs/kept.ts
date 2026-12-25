// What the page keeps of the pull requests seen: their last snapshot while it stays open, so one opened again (another
// tab, full screen, back from the list) shows at once and refreshes behind; and their names on this device.
import { arr, int, obj, type Static, str } from "@earendil-works/pi-roam/v1";
import { plugin } from "@earendil-works/pi-roam/v1/web";
import type { Recent, Ref, Snapshot } from "./contract.ts";
import { type PrRef, prName } from "./pr-route.ts";

const web = plugin("ram4.github-prs");

const SNAPSHOTS = 12;
const snapshots = new Map<string, Snapshot>();
/** GitHub's owners and repositories ignore case. */
export const keyOf = (pr: Ref | PrRef) => prName(pr).toLowerCase();
export const keptSnapshot = (pr: Ref) => snapshots.get(keyOf(pr));
export function keepSnapshot(pr: Ref, snapshot: Snapshot) {
	snapshots.delete(keyOf(pr));
	snapshots.set(keyOf(pr), snapshot);
	for (const old of [...snapshots.keys()].slice(0, -SNAPSHOTS)) snapshots.delete(old);
}

let recent: Recent["prs"] | undefined;
export const keptRecent = () => recent;
export function keepRecent(prs: Recent["prs"]) {
	recent = prs;
}

const SEEN = 8;
const SeenSchema = arr(obj({ owner: str(), repo: str(), number: int(), title: str() }));
type Seen = Static<typeof SeenSchema>;
export const SeenPrs = web.pageSlot<Seen>("seen", { initial: [], stored: { version: 1, schema: SeenSchema } });
export const withSeen = (seen: Seen, { owner, repo, number }: Ref, title: string): Seen =>
	[{ owner, repo, number, title }, ...seen.filter((each) => keyOf(each) !== keyOf({ owner, repo, number }))].slice(
		0,
		SEEN,
	);
