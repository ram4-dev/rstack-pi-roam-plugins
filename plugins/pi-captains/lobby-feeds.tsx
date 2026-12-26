// The flocks the Lobby shows, each read by a component of its own that draws nothing and leaves what it knows in one
// place: the page's. They are here only while the page is open, so the Lobby asks nothing while it isn't.

import type { Context, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { markOf, reasonOf, type SessionStatus } from "@earendil-works/pi-roam/v1/web/sessions";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { CrewRole, Icon } from "./contract.ts";
import { type SheepMove, sheepMove } from "./lobby-moves.ts";
import { messages } from "./messages.ts";
import { captainsPlugin } from "./plugin.ts";
import type { Sheep } from "./sheep.ts";
import { type SessionRow, saysOf, seenOf, useFlock } from "./use-flock.ts";
import { useLogbook } from "./use-logbook.ts";

/** Whose lists the Lobby's are: what "Show more" gets here doesn't make the sidebar's longer. */
export const SCREEN = captainsPlugin.id("lobby");
const ICON = ["icon"] as const;

export type LobbySheep = {
	readonly id: WorkspaceId;
	readonly name: string;
	/** Its drawing; `undefined`: what it does can't be read. */
	readonly look: Sheep | undefined;
	/** What it does, in the sidebar's words. */
	readonly says: string;
	readonly role: CrewRole | null;
	/** It has an answer whoever looks hasn't read. */
	readonly unread: boolean;
};
export type LobbyFlock = {
	readonly id: WorkspaceId;
	readonly name: string;
	/** Its avatar; `null`: none of its own. */
	readonly icon: Icon | null;
	/** Its own session's mark, as in the sidebar; `undefined`: it can't be known. */
	readonly status: SessionStatus | undefined;
	readonly reason: string | undefined;
	/** It waits for whoever looks. */
	readonly asks: boolean;
	readonly sheep: readonly LobbySheep[];
	/** Gets more of its sessions; `undefined`: these are all. */
	readonly more: ((context: Context) => Promise<unknown>) | undefined;
	/** Whether some of it isn't in yet: what comes was there before. */
	readonly loading: boolean;
	/** When something of it last changed: its newest message, or what was seen to change here. */
	readonly changedAt: number;
};

/** How many sheep of `flock` do `move`. */
export const doing = ({ sheep }: LobbyFlock, move: SheepMove): number =>
	sheep.filter(({ look }) => sheepMove(look) === move).length;

type Props = {
	readonly row: SessionRow;
	readonly asking: ReadonlySet<string>;
	/** Tells what is known of it, once all of it is; `undefined`: it is gone. */
	readonly onFlock: (id: WorkspaceId, flock: LobbyFlock | undefined) => void;
};

export const FlockFeed = memo(function FlockFeed({ row, asking, onFlock }: Props) {
	const { t } = useMessages(messages);
	const { sessions, logbook, captain, own, crew, facts } = useFlock(row.row, SCREEN);
	const book = useLogbook(row.row, ICON);
	const icon = book.kind === "ready" ? book.held.data.icon : null;
	const loading = sessions.kind === "loading" || logbook === "loading" || facts === "loading";
	const known = useLate() || !loading;
	const more = sessions.kind === "ready" && sessions.moreAfter ? sessions.more : undefined;
	// Where its logbook can't be read they are there all the same, their state not known. Which one is the collie's own
	// only the logbook says: it is made with its name.
	const all = useMemo(
		() =>
			logbook === "ready" || sessions.kind !== "ready"
				? crew
				: sessions.rows.filter(({ name }) => name !== row.name),
		[logbook, sessions, crew, row.name],
	);
	const sheep = useMemo(
		() =>
			all.map((each): LobbySheep => {
				const seen = seenOf(each, asking, facts);
				return {
					id: each.row,
					name: each.name,
					look: seen?.sheep,
					says: seen === undefined ? t("notKnown") : saysOf(seen, each, t),
					role: typeof facts === "string" ? null : (facts.get(each.row)?.role ?? null),
					unread: markOf(each) === "unread",
				};
			}),
		[all, asking, facts, t],
	);
	// Made just now, it has no session yet: nothing is wrong with it.
	const status = captain === null ? "idle" : own === undefined ? undefined : markOf(own);
	const asks = own !== undefined && asking.has(own.row);
	const reason = status === "failed" && own !== undefined ? reasonOf(own) : undefined;
	const newest = Math.max(row.touchedAt, own?.touchedAt ?? 0, ...all.map(({ touchedAt }) => touchedAt));
	// A failure and a stop are no message, nor is an issue that closes: those count from when they are seen here.
	const now = JSON.stringify([status, asks, sheep.map(({ id, look }) => [id, look])]);
	const last = useRef<{ readonly now: string; readonly at: number }>(undefined);
	useEffect(() => {
		if (!known) return;
		if (last.current?.now !== now) last.current = { now, at: last.current === undefined ? 0 : Date.now() };
		const changedAt = Math.max(newest, last.current.at);
		onFlock(row.row, { id: row.row, name: row.name, icon, status, reason, asks, sheep, more, loading, changedAt });
	}, [known, now, newest, row.row, row.name, icon, status, reason, asks, sheep, more, loading, onFlock]);
	useEffect(() => () => onFlock(row.row, undefined), [row.row, onFlock]);
	return null;
});

/** So long a flock is waited for: what isn't in by then may never be, as a logbook one isn't let in on. */
const PATIENCE_MS = 2_500;
function useLate(): boolean {
	const [late, setLate] = useState(false);
	useEffect(() => {
		const timer = setTimeout(() => setLate(true), PATIENCE_MS);
		return () => clearTimeout(timer);
	}, []);
	return late;
}
