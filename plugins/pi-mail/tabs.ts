// The section's tabs, over Pi's own pane tree: the list first and always there, then what the person opened.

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
} from "@earendil-works/pi-roam/v1/web/layout";
import { mailPlugin } from "./plugin.ts";
import type { MailRoute } from "./route.ts";

export const LIST = "list" as PaneId;
const OWN = ["accounts", "agents"] as const;
const PREFIX = "thread-";
const LETTER = "letter-";

export const paneOf = (route: MailRoute): PaneId =>
	route.kind === "thread"
		? (`${PREFIX}${route.id}` as PaneId)
		: route.kind === "letter"
			? (`${LETTER}${route.id}` as PaneId)
			: route.kind === "list"
				? LIST
				: (route.kind as string as PaneId);
export function routeOf(pane: PaneId): MailRoute {
	if (pane === LIST) return { kind: "list" };
	if (pane.startsWith(LETTER)) return { kind: "letter", id: pane.slice(LETTER.length) };
	const own = OWN.find((each) => each === (pane as string));
	return own === undefined ? { kind: "thread", id: pane.slice(PREFIX.length) } : { kind: own };
}

/** A tree is JSON; its own type says so with no index signature. */
type Stored = { readonly [key: string]: never } & { readonly tree: PaneNode };
export const NO_TABS = { tree: paneTree([LIST]) } as Stored;
export const OpenTabs = plugin(mailPlugin.name).pageSlot<Stored>("tabs", {
	initial: NO_TABS,
	stored: {
		version: 1,
		parse: (value) => {
			const tree = parsePaneTree((value as { tree?: unknown } | null)?.tree);
			return tree !== undefined && panesOf(tree).includes(LIST) ? ({ tree } as Stored) : undefined;
		},
	},
});

/** `tree` with `pane` open and shown. */
export function showing(tree: PaneNode, pane: PaneId): PaneNode {
	const group = groupOf(tree, pane);
	if (group === undefined) return openPane(tree, pane);
	return group.active === pane ? tree : activatePane(tree, pane);
}
/** After the person dragged, split or resized: the list stays first. */
export function arranged(tree: PaneNode, edit: PaneEdit): PaneNode {
	if ((edit.kind === "move" || edit.kind === "split") && edit.pane === LIST) return tree;
	return edit.kind === "move" && edit.before === LIST ? tree : (applyPaneEdit(tree, edit) ?? tree);
}
export function without(tree: PaneNode, closed: readonly PaneId[], shown: PaneId) {
	const left = closePanes(
		tree,
		closed.filter((pane) => pane !== LIST),
		shown,
	);
	return { tree: left.tree, shown: left.focus ?? LIST };
}
