// The collies, for the Inbox: one whose own session failed or answered something nobody looked at, and a session of a flock
// that failed and its collie let be. What a flock does otherwise is its collie's matter, never told here.

import { BACKGROUND_CONTEXT, MyMarks, type SelectionRow, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ReadAt } from "@earendil-works/pi-roam/v1/sessions";
import { useHeld, useHost, useLinks, useMessages, useSelection } from "@earendil-works/pi-roam/v1/web";
import { reasonOf } from "@earendil-works/pi-roam/v1/web/sessions";
import { useEffect, useRef, useState } from "react";
import { CaptainSessions, Captains } from "./contract.ts";
import { type Heard, heardWith } from "./heard.ts";
import { CaptainIcon } from "./icon.tsx";
import { messages } from "./messages.ts";
import { captainsPlugin } from "./plugin.ts";
import type { Source, SourceAnswer, SourceRow } from "./source.web.ts";
import { useLogbook } from "./use-logbook.ts";

const SCREEN = captainsPlugin.id("inbox");
const OWN = ["captain", "owed"] as const;
const NOTHING = [] as const;
const NONE: readonly Heard[] = [];
const idOf = (what: Heard["what"], session: string) => (what === "owner" ? `owner:${session}` : session);
/** How often what a collie let be is looked at again: time alone makes it news. */
const LOOK_MS = 60_000;

/** One collie's: drawn for each, as its sessions and its logbook are its own. */
function One({
	place,
	onHeard,
}: {
	readonly place: SelectionRow<WorkspaceId>;
	readonly onHeard: (place: WorkspaceId, heard: readonly Heard[]) => void;
}) {
	const sessions = useSelection(CaptainSessions, { workspace: place.row, screen: SCREEN });
	const logbook = useLogbook(place.row, OWN);
	const captain = logbook.kind === "ready" ? logbook.held.data.captain : undefined;
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), LOOK_MS);
		return () => clearInterval(timer);
	}, []);
	const rows = sessions.kind === "ready" ? sessions.rows : [];
	const owed = logbook.kind === "ready" ? logbook.held.data.owed.rows : [];
	const heard = captain == null ? NONE : heardWith(place.name, captain, owed, rows, now);
	const latest = useRef({ heard, onHeard });
	latest.current = { heard, onHeard };
	const said = JSON.stringify(heard);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `said`: it changed.
	useEffect(() => latest.current.onHeard(place.row, latest.current.heard), [said, place.row]);
	return null;
}

const Feed: Source["Feed"] = ({ workspace, ask, onAnswer }) => {
	const { t } = useMessages(messages);
	const links = useLinks();
	const host = useHost();
	const captains = useSelection(Captains, { workspace, screen: SCREEN });
	const marks = useHeld(MyMarks, {}, NOTHING);
	const [heard, setHeard] = useState<ReadonlyMap<WorkspaceId, readonly Heard[]>>(new Map());
	const onHeard = useRef((place: WorkspaceId, some: readonly Heard[]) =>
		setHeard((before) => new Map(before).set(place, some)),
	).current;
	const places = captains.kind === "ready" ? captains.rows : [];
	const all = places.flatMap(({ row }) => heard.get(row) ?? []);
	const sought = ask.words.trim().toLowerCase();
	const rows = all
		.map(
			({ session, collie, name, what, at, row, note = "" }): SourceRow => ({
				...{
					id: idOf(what, session),
					who: what === "letBe" || what === "owner" ? name : collie,
					person: "",
					group: false,
					at,
					muted: false,
				},
				// Its flock's reports make a collie answer too, and nobody says to whom: that is read, and asks for nothing.
				...{ unread: 1, waits: what !== "answered", why: "agent", acts: what === "answered" ? [] : ["done"] },
				subject: t(what === "owner" ? "owedOwner" : what === "answered" ? "toldAnswered" : "toldFailed"),
				start:
					what === "owner"
						? note
						: [what === "letBe" ? t("toldLetBe", collie) : "", what === "answered" ? "" : (reasonOf(row) ?? "")]
								.filter(Boolean)
								.join(" "),
				reason: t(what === "owner" ? "owedOwner" : what === "letBe" ? "toldLetBeShort" : "toldFailed"),
				href: links.href({ kind: "workspace", workspace: row.row }),
				about: `session:${session}`,
			}),
		)
		.filter(({ who, start }) => ask.people.length === 0 && `${who} ${start}`.toLowerCase().includes(sought));
	const answer: SourceAnswer = {
		state: captains.kind === "loading" ? "starting" : "on",
		...{ rows, more: false, waits: rows.filter(({ waits }) => waits).length, account: { name: "", address: "" } },
		act: async (id, act) => {
			const one = all.find(({ what, session }) => what !== "owner" && session === id)?.row;
			const answered = Number(one?.summary?.answeredAt ?? 0);
			if (act === "done" && one !== undefined && answered > 0 && marks.kind === "ready") {
				const change = { workspace: one.row, row: one.row, mark: ReadAt.name, value: answered };
				await host.root((ctx) => marks.held.plain.set(change, ctx), BACKGROUND_CONTEXT);
			}
			return async () => undefined;
		},
	};
	const latest = useRef({ answer, onAnswer });
	latest.current = { answer, onAnswer };
	const said = JSON.stringify(answer);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `said`: it changed.
	useEffect(() => latest.current.onAnswer(latest.current.answer), [said]);
	return places.map((place) => <One key={place.row} onHeard={onHeard} place={place} />);
};
export const SOURCE: Source = {
	...{ id: "captains", name: messages.message("captains"), Icon: CaptainIcon, asides: true, Feed, View: () => null },
};
