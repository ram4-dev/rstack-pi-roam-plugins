// The section's tabs, over Pi's own pane tree: the list first and always there, then what the person opened. The
// address says which one shows; the rest is kept in the browser, for each place the section is seen from.

import type { ThingId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { plugin } from "@earendil-works/pi-roam/v1/web";
import {
	activatePane,
	applyPaneEdit,
	closePanes,
	groupOf,
	openPane,
	type PaneEdit,
	type PaneId,
	type PaneNode,
	panesOf,
	paneTree,
	parsePaneTree,
	replacePane,
} from "@earendil-works/pi-roam/v1/web/layout";
import type { BoardRoute } from "./board-route.ts";
import { automationsPlugin } from "./plugin.ts";

export const ALL = "all" as PaneId;
export const NEW = "new" as PaneId;

/** `places`: where each open automation lived when it was opened, for its address. */
export type Tabs = { readonly tree: PaneNode; readonly places: Readonly<Record<string, string>> };
export const NO_TABS: Tabs = { tree: paneTree([ALL]), places: {} };

type Kept = { readonly tree: unknown; readonly places: unknown };
function parse(value: unknown): Tabs | undefined {
	if (typeof value !== "object" || value === null) return undefined;
	const { tree: kept, places } = value as Kept;
	const tree = parsePaneTree(kept);
	if (tree === undefined || !panesOf(tree).includes(ALL) || typeof places !== "object" || places === null)
		return undefined;
	return Object.values(places).every((place) => typeof place === "string")
		? { tree, places: places as Tabs["places"] }
		: undefined;
}

/** A tree is JSON; its own type says so with no index signature. */
type StoredTabs = { readonly [key: string]: never } & Tabs;
export const OpenTabs = plugin(automationsPlugin.name).pageSlot<StoredTabs>("tabs", {
	initial: NO_TABS as StoredTabs,
	stored: { version: 1, parse: parse as (value: unknown) => StoredTabs | undefined },
});

export const paneOf = (route: BoardRoute): PaneId =>
	route.kind === "list" ? ALL : route.kind === "new" ? NEW : (route.thing as string as PaneId);

/** The address of `pane`; `editing`: something typed in it isn't saved, so it opens as the form. */
export function routeOf(pane: PaneId, { places }: Tabs, editing: boolean): BoardRoute {
	if (pane === ALL) return { kind: "list" };
	if (pane === NEW) return { kind: "new" };
	return {
		kind: "one",
		place: (places[pane] ?? "") as WorkspaceId,
		thing: pane as string as ThingId,
		edit: editing,
	};
}

/** `tabs` with what the address names open and shown. */
export function withRoute(tabs: Tabs, route: BoardRoute): Tabs {
	const pane = paneOf(route);
	const open = groupOf(tabs.tree, pane) !== undefined;
	const tree = open
		? groupOf(tabs.tree, pane)!.active === pane
			? tabs.tree
			: activatePane(tabs.tree, pane)
		: openPane(tabs.tree, pane);
	const places =
		route.kind === "one" && tabs.places[pane] !== route.place ? { ...tabs.places, [pane]: route.place } : tabs.places;
	return tree === tabs.tree && places === tabs.places ? tabs : { tree, places };
}

/** `tabs` after the person dragged, split or resized: the list stays first. */
export function arranged(tabs: Tabs, edit: PaneEdit): Tabs {
	if ((edit.kind === "move" || edit.kind === "split") && edit.pane === ALL) return tabs;
	const wanted = edit.kind === "move" && edit.before === ALL ? undefined : applyPaneEdit(tabs.tree, edit);
	return wanted === undefined || wanted === tabs.tree ? tabs : { ...tabs, tree: wanted };
}

/** `tabs` without `closed`, and the one that shows then. */
export function without(tabs: Tabs, closed: readonly PaneId[], shown: PaneId): { tabs: Tabs; shown: PaneId } {
	const leaving = closed.filter((pane) => pane !== ALL);
	const { tree, focus } = closePanes(tabs.tree, leaving, shown);
	const places = Object.fromEntries(Object.entries(tabs.places).filter(([pane]) => !leaving.includes(pane as PaneId)));
	return { tabs: { tree, places }, shown: focus ?? ALL };
}

/** `tabs` with the new one saved: its tab is that automation's from now on. */
export function saved(tabs: Tabs, thing: ThingId, place: WorkspaceId): Tabs {
	return {
		tree: replacePane(tabs.tree, NEW, thing as string as PaneId),
		places: { ...tabs.places, [thing]: place },
	};
}
