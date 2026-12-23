// The spaces as the page reads them: their list from the hub's children, the one the address is in, the last one this
// person used on this device, and what each asks for.
import {
	BACKGROUND_CONTEXT as BACKGROUND,
	type ChildRow,
	Locate,
	NOT_ASKED,
	nul,
	obj,
	PI_WORKSPACE,
	RequestInbox,
	str,
	union,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import {
	useHeld,
	useHeldEach,
	useMessages,
	usePageSlot,
	useSelection,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { markOf } from "@earendil-works/pi-roam/v1/web/sessions";
import { useEffect, useMemo, useState } from "react";
import { Asking, Hub, MainSpace, Space } from "./contract.ts";
import { type Look, lookOf } from "./looks.tsx";
import { messages } from "./messages.ts";
import { workspacesWeb } from "./web-plugin.ts";

const INFO_CHILDREN = ["info", "children"] as const;
const CHILDREN = ["children"] as const;

/** The last space used here (`null`: none yet, or the main one), per person and device. */
export const Last = workspacesWeb.pageSlot<string | null>("last", {
	initial: null,
	stored: { version: 1, schema: union([str(), nul()]) },
});

export type SpaceRow = {
	readonly id: WorkspaceId;
	readonly name: string;
	readonly look: Look;
	/** Root as a space, the first: what is in no other. */
	readonly main?: true;
};
export type Place = { readonly row: ChildRow; readonly from: WorkspaceId };
export type SpacesHere = {
	readonly ready: boolean;
	readonly pi: WorkspaceId | undefined;
	readonly hub: WorkspaceId | undefined;
	readonly rows: readonly SpaceRow[];
	/** What lives right in Root beside the hub: the main space's. */
	readonly strays: readonly Place[];
	/** What someone put right in the hub, in no space: Pi's own Move to… lets them. */
	readonly loose: readonly Place[];
	/** Whether this person is let in on Root itself, may move what is in it, and may archive or delete a space. */
	readonly atRoot: boolean;
	readonly mayBring: boolean;
	readonly mayMoveOut: boolean;
};

const NO_ROWS: readonly ChildRow[] = [];

/** The main space's name, icon and colour as last read, so a page starts with them (`""`: the word for it). */
const MainSeen = workspacesWeb.pageSlot("main", {
	initial: { name: "", icon: "home", color: "blue" },
	stored: { version: 1, schema: obj({ name: str(), icon: str(), color: str() }) },
});

function useMain(): { readonly name: string; readonly look: Look } {
	const { t } = useMessages(messages);
	const hold = useHeld(MainSpace, {}, ["changed"]);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const changed = held?.data.changed;
	const [seen, setSeen] = usePageSlot(MainSeen);
	useEffect(() => {
		if (held === undefined || changed === undefined) return;
		let over = false;
		held.plain.read({}, BACKGROUND).then(
			(look) => {
				if (!over && look !== null) setSeen(look);
			},
			() => {}, // the next change reads again
		);
		return () => {
			over = true;
		};
	}, [held, changed, setSeen]);
	const { name, icon, color } = seen;
	return useMemo(() => ({ name: name === "" ? t("main") : name, look: { icon, color } }), [name, icon, color, t]);
}

export function useSpaces(): SpacesHere {
	const pi = useWorkspace(PI_WORKSPACE, INFO_CHILDREN);
	const top = pi.kind === "ready" ? pi.held.data.children.rows : NO_ROWS;
	const piId = pi.kind === "ready" ? pi.held.data.info.workspace : undefined;
	const hub = top.find((row) => row.kind === Hub.name)?.workspace;
	const level = useWorkspace(hub, CHILDREN);
	const children = level.kind === "ready" ? level.held.data.children.rows : NO_ROWS;
	const atRoot = pi.kind === "ready" && pi.held.data.info.present;
	const mayBring = pi.kind === "ready" && pi.held.can.move !== undefined;
	const mayMoveOut = level.kind === "ready" && level.held.can.move !== undefined;
	const main = useMain();
	const ready = pi.kind === "ready" && (hub === undefined || level.kind === "ready");
	return useMemo(
		() => ({
			ready,
			pi: piId,
			hub,
			// Ids rise with time: in the order they were made, so no space changes place when another is renamed.
			rows: [
				...(atRoot && piId !== undefined ? [{ id: piId, ...main, main: true as const }] : []),
				...children
					.filter((row) => row.kind === Space.name && row.presence.kind === "present")
					.map((row) => ({
						id: row.workspace,
						name: row.name,
						look: lookOf(row.presence.kind === "present" ? row.presence.summary : null),
					}))
					.sort((a, b) => (a.id < b.id ? -1 : 1)),
			],
			strays: placesOf(top, Hub.name, piId),
			loose: placesOf(children, Space.name, hub),
			atRoot,
			mayBring,
			mayMoveOut,
		}),
		[ready, piId, hub, children, top, atRoot, mayBring, mayMoveOut, main],
	);
}

const placesOf = (rows: readonly ChildRow[], but: string, from: WorkspaceId | undefined): readonly Place[] =>
	from === undefined
		? []
		: rows.filter((row) => row.kind !== but && row.presence.kind === "present").map((row) => ({ row, from }));

/** Root's own faces, which are no space's: Global settings and the Inbox. */
const FACES = ["~settings", "~inbox"];

/**
 * The space the page is in: the one on its path, else the main one. In Root's own faces, and with no place in the
 * address, the last one, so the control keeps saying it.
 */
export function useCurrent(spaces: SpacesHere): SpaceRow | undefined {
	const route = useRoute();
	const [last, setLast] = usePageSlot(Last);
	const path = route.kind === "target" ? route.path : undefined;
	const face = path?.length === 1 && route.kind === "target" && FACES.includes(route.piece[0] ?? "");
	const main = spaces.rows.find((row) => row.main);
	const here =
		path === undefined || face
			? undefined
			: (spaces.rows.find((row) => !row.main && path.includes(row.id)) ??
				(spaces.hub !== undefined && path.includes(spaces.hub) ? undefined : main));
	useEffect(() => {
		if (here !== undefined) setLast(here.main ? null : here.id);
	}, [here, setLast]);
	return here ?? spaces.rows.find((row) => row.id === last) ?? main;
}

/** Whether the address names no place at all: the last space opens then. */
export function useNowhere(): boolean {
	const route = useRoute();
	return route.kind === "home" && route.piece.length === 0;
}

export type Status = { readonly failed: number; readonly waiting: number; readonly working: number };
export type StatusName = "failed" | "waiting" | "working" | "quiet";
export const statusOf = (status: Status): StatusName =>
	status.failed > 0 ? "failed" : status.waiting > 0 ? "waiting" : status.working > 0 ? "working" : "quiet";

export const STATUS_SCREEN = { screen: workspacesWeb.id("switcher") };

/**
 * What a space asks for: its failed sessions, those waiting for the person (a request, an unread answer), at work.
 * The main one's are Root's less the hub's: the same list, in the same order, at both.
 */
export function useStatus(
	{ id, main }: SpaceRow,
	{ hub }: SpacesHere,
	asked: ReadonlyMap<WorkspaceId, number>,
): Status {
	const list = useSelection(Asking, { workspace: id, ...STATUS_SCREEN });
	const less = main && hub !== undefined ? hub : undefined;
	const others = useSelection(Asking, { workspace: less ?? id, ...STATUS_SCREEN });
	const rows = list.kind === "ready" ? list.rows : undefined;
	const not = less === undefined ? NONE : others.kind === "ready" ? others.rows : undefined;
	const requests = asked.get(id) ?? 0;
	return useMemo(() => {
		const count = { failed: 0, waiting: requests, working: 0 };
		// Never for a moment as its own what is another's.
		if (rows === undefined || not === undefined) return count;
		const out = new Set(not.map((row) => row.row));
		for (const row of rows) {
			if (out.has(row.row)) continue;
			const mark = row.attention === "needs-you" ? "unread" : markOf(row);
			if (mark === "failed") count.failed++;
			else if (mark === "working") count.working++;
			else if (mark === "unread") count.waiting++;
		}
		return count;
	}, [rows, not, requests]);
}

const NONE: readonly { readonly row: WorkspaceId }[] = [];

/** The Inbox's waiting requests by space: each request's place located once, its path naming the space. */
export function useAsked(spaces: SpacesHere): ReadonlyMap<WorkspaceId, number> {
	const inbox = useHeld(RequestInbox, {}, ["revision"]);
	const held = inbox.kind === "ready" ? inbox.held : undefined;
	const revision = held?.data.revision;
	const [places, setPlaces] = useState<readonly WorkspaceId[]>([]);
	useEffect(() => {
		if (held === undefined || revision === undefined) return;
		let over = false;
		held.plain
			.actionablePage({ limit: 50 }, BACKGROUND)
			.then(({ rows }) => {
				if (!over) setPlaces(rows.map((row) => row.conversation?.session ?? row.workspace) as WorkspaceId[]);
			})
			.catch(() => {}); // the next revision reads again
		return () => {
			over = true;
		};
	}, [held, revision]);
	const params = useMemo(() => [...new Set(places)].map((workspace) => ({ ...NOT_ASKED, workspace })), [places]);
	const located = useHeldEach(Locate, params, ["located"]);
	return useMemo(() => {
		const count = new Map<WorkspaceId, number>();
		params.forEach(({ workspace }, at) => {
			const hold = located[at];
			const answer = hold?.kind === "ready" ? hold.held.data.located : undefined;
			if (answer?.kind !== "ready") return;
			const on = (id: WorkspaceId) => answer.path.some((row) => row.workspace === id);
			const space = (
				spaces.rows.find((row) => !row.main && on(row.id)) ??
				(spaces.hub !== undefined && on(spaces.hub) ? undefined : spaces.rows.find((row) => row.main))
			)?.id;
			if (space !== undefined)
				count.set(space, (count.get(space) ?? 0) + places.filter((place) => place === workspace).length);
		});
		return count;
	}, [params, located, places, spaces]);
}

/**
 * Where a start screen opened at home belongs (`undefined`: nowhere else): "New session" from outside the coding app
 * opens it there, where the sidebar is Root's; at its own place the sidebar is that place's space.
 */
export function useStartElsewhere(spaces: SpacesHere): WorkspaceId | undefined {
	const route = useRoute();
	const [first, place] = route.kind === "home" ? route.piece : [];
	return first === "~new" && place !== undefined && place !== spaces.pi ? (place as WorkspaceId) : undefined;
}
