// Pi's own sessions, but a collie's flock's: those that failed, and those that answered the person and weren't looked at. Where
// one is already asking something, that is what shows (`once`, notices.ts). Pressed, one goes there, which is how Pi knows
// that it was read.

import { BACKGROUND_CONTEXT, MyMarks, type SelectionRow, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ReadAt } from "@earendil-works/pi-roam/v1/sessions";
import { SmartToyIcon, useHeld, useHost, useLinks, useMessages, useSelection } from "@earendil-works/pi-roam/v1/web";
import { markOf, reasonOf } from "@earendil-works/pi-roam/v1/web/sessions";
import { useEffect, useRef } from "react";
import { CaptainPlaces, Unseen } from "./contract.ts";
import { messages } from "./messages.ts";
import { inboxPlugin } from "./plugin.ts";
import { SESSIONS } from "./services.ts";
import type { Source, SourceAnswer, SourceRow } from "./source.web.ts";

const SCREEN = inboxPlugin.id("sessions");
const NOTHING = [] as const;
/** One that failed longer ago than this was let be. */
const LATE_MS = 7 * 86_400_000;
type Session = SelectionRow<WorkspaceId>;

const Feed: Source["Feed"] = ({ workspace, ask, onAnswer }) => {
	const { t } = useMessages(messages);
	const links = useLinks();
	const host = useHost();
	const sessions = useSelection(Unseen, { workspace, screen: SCREEN });
	const captains = useSelection(CaptainPlaces, { workspace, screen: SCREEN });
	const marks = useHeld(MyMarks, {}, NOTHING);
	const held = marks.kind === "ready" ? marks.held : undefined;
	const rowOf = (row: Session): SourceRow | undefined => {
		const how = markOf(row);
		const answered = Number(row.summary?.answeredAt ?? 0);
		const at = how === "failed" ? row.touchedAt : answered;
		if ((how !== "failed" && how !== "unread") || at < Date.now() - LATE_MS) return undefined;
		const words = how === "failed" ? t("sessionFailed") : t("sessionAnswered");
		return {
			...{ id: row.row, who: row.name, person: "", group: false, at, unread: 1, waits: true, muted: false },
			...{ start: how === "failed" ? (reasonOf(row) ?? "") : "", subject: words, why: "agent", acts: ["done"] },
			reason: t(how === "failed" ? "failedNow" : "answeredYou"),
			href: links.href({ kind: "workspace", workspace: row.row }),
			about: `session:${row.row}`,
		};
	};
	const places = new Set(captains.kind === "ready" ? captains.rows.map(({ row }) => row) : []);
	const known = sessions.kind === "ready" && captains.kind !== "loading";
	const words = ask.words.trim().toLowerCase();
	const rows = known
		? sessions.rows
				.filter(({ parent, name }) => !places.has(parent) && name.toLowerCase().includes(words))
				.flatMap((row) => rowOf(row) ?? [])
		: [];
	const answer: SourceAnswer = {
		state:
			sessions.kind === "loading" || captains.kind === "loading"
				? "starting"
				: sessions.kind === "failed"
					? "late"
					: "on",
		...{ rows: ask.people.length > 0 ? [] : rows, more: false, waits: rows.length },
		account: { name: "", address: "" },
		act: async (id, act) => {
			const row = sessions.kind === "ready" ? sessions.rows.find((each) => each.row === id) : undefined;
			const answered = Number(row?.summary?.answeredAt ?? 0);
			// Read, as Pi marks it when it is opened: its own list says so too.
			if (act === "done" && held !== undefined && row !== undefined && answered > 0) {
				const change = { workspace: row.row, row: row.row, mark: ReadAt.name, value: answered };
				await host.root((ctx) => held.plain.set(change, ctx), BACKGROUND_CONTEXT);
			}
			return async () => undefined;
		},
	};
	const latest = useRef({ answer, onAnswer });
	latest.current = { answer, onAnswer };
	const said = JSON.stringify(answer);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `said`: it changed.
	useEffect(() => latest.current.onAnswer(latest.current.answer), [said]);
	return null;
};
export const SESSIONS_SOURCE: Source = {
	...{ id: SESSIONS, name: messages.message("sessions"), Icon: SmartToyIcon, asides: true, Feed, View: () => null },
};
