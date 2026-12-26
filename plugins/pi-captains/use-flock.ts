// A collie's flock as the page reads it: for the sidebar, always, and for the Lobby while it is open. What a session is
// doing is decided by the one rule (`sheep.ts`) and said by the same words, so it shows the same in both.

import { type SelectionRow, sessionOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useHeld, useSelection } from "@earendil-works/pi-roam/v1/web";
import { markOf, reasonOf } from "@earendil-works/pi-roam/v1/web/sessions";
import { useMemo } from "react";
import { CaptainSessions, type FlockFact, FlockFacts, type LogbookId } from "./contract.ts";
import { type Seen, seenAs } from "./sheep.ts";
import { useLogbook, useLogbookId } from "./use-logbook.ts";

export type SessionRow = SelectionRow<WorkspaceId>;
/** What the logbook says of each session of a flock; `loading`; `none`: it can't be had. */
export type Facts = ReadonlyMap<string, FlockFact> | "loading" | "none";

const OWN = ["captain"] as const;
const FACTS = ["facts"] as const;
const NO_ROWS: readonly SessionRow[] = [];

/** `screen`: whose list of its sessions, each with its own "Show more". */
export function useFlock(captain: WorkspaceId, screen: string) {
	const sessions = useSelection(CaptainSessions, { workspace: captain, screen });
	const logbook = useLogbook(captain, OWN);
	const facts = useFacts(captain, useLogbookId(captain));
	const rows = sessions.kind === "ready" ? sessions.rows : NO_ROWS;
	// Which one is the collie's own only the logbook says: until then none is of its flock.
	const id = logbook.kind === "ready" ? logbook.held.data.captain : undefined;
	const own = rows.find((each) => each.row === id);
	const crew = useMemo(() => (id === undefined ? NO_ROWS : rows.filter((each) => each.row !== id)), [rows, id]);
	return { sessions, logbook: logbook.kind, captain: id, own, crew, facts };
}

function useFacts(workspace: WorkspaceId, thing: LogbookId | undefined): Facts {
	const params = useMemo(() => (thing === undefined ? undefined : { workspace, thing }), [workspace, thing]);
	const hold = useHeld(FlockFacts, params, FACTS);
	const facts = hold.kind === "ready" ? hold.held.data.facts : undefined;
	const known = useMemo(() => facts && new Map(facts.map((each) => [each.session as string, each])), [facts]);
	return known ?? (hold.kind === "loading" ? "loading" : "none");
}

/** The sheep of a session and its words; `undefined` while the logbook's part isn't known. */
export function seenOf(row: SessionRow, asking: ReadonlySet<string>, facts: Facts): Seen | undefined {
	if (typeof facts === "string") return undefined;
	const now = { asks: asking.has(row.row), status: markOf(row), stopped: row.summary?.run === "stopped" };
	return seenAs(facts.get(sessionOf(row.row)), now);
}

/** What `row` is doing, in words: with why, where it failed. */
export function saysOf({ sheep, says }: Seen, row: SessionRow, t: (word: Seen["says"]) => string): string {
	const reason = sheep === "negra" ? reasonOf(row) : undefined;
	return reason === undefined ? t(says) : `${t(says)}: ${reason}`;
}
