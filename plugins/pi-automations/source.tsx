// What automations ask of their person, for the Inbox: one that failed, paused by itself or waits for room, and the
// notices they asked for. One row for each automation, whatever it said; done with, its notices are taken note of.

import {
	BACKGROUND_CONTEXT,
	Request,
	RequestInbox,
	type RequestView,
	type SessionId,
	type ThingId,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { useHeld, useHost, useLinks, useMessages, useSelection } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useState } from "react";
import { asks } from "./asks.ts";
import { boardRoute } from "./board-route.ts";
import { Told, Troubled } from "./contract.ts";
import { useInstead } from "./elsewhere.ts";
import { AutomationIcon } from "./icon.tsx";
import { messages } from "./messages.ts";
import { automationsPlugin } from "./plugin.ts";
import { summaryOf, useDesk } from "./rows.tsx";
import type { Source, SourceAnswer, SourceRow } from "./source.web.ts";

const REVISION = ["revision"] as const;
/** The most Pi gives at once. */
const MOST = 100;
const WHAT = {
	done: "toldDone",
	failed: "toldFailed",
	stopped: "toldStopped",
	paused: "toldPaused",
	waiting: "toldWaiting",
} as const;
type Notice = {
	readonly automation: ThingId;
	readonly place: WorkspaceId;
	readonly name: string;
	readonly what: keyof typeof WHAT;
	readonly text: string;
	readonly session: SessionId | null;
};

/** What Pi's requests have of this plugin's, newest first. */
function useNotices(): readonly RequestView[] {
	const host = useHost();
	const hold = useHeld(RequestInbox, {}, REVISION);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const revision = held?.data.revision;
	const [notices, setNotices] = useState<readonly RequestView[]>([]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `revision`: something was asked or answered.
	useEffect(() => {
		if (held === undefined) return;
		let old = false;
		host
			.root(async (ctx) => (await held.plain.actionablePage({ limit: MOST }, ctx)).rows, BACKGROUND_CONTEXT)
			.then(
				(rows) => {
					if (!old) setNotices(rows.filter(({ type }) => type === Told.name));
				},
				// What was known stays: the next change asks again.
				() => undefined,
			);
		return () => {
			old = true;
		};
	}, [host, held, revision]);
	return notices;
}

const Feed: Source["Feed"] = ({ workspace, ask, instead = false, onAnswer }) => {
	useInstead(instead);
	const { t } = useMessages(messages);
	const host = useHost();
	const links = useLinks();
	const desk = useDesk(workspace);
	const troubled = useSelection(Troubled, { workspace, screen: automationsPlugin.id("inbox") });
	const notices = useNotices();
	const hrefOf = (place: WorkspaceId, thing: ThingId): { href: string } | undefined =>
		desk === undefined
			? undefined
			: {
					href: links.href(
						{ kind: "thing", workspace, thing: desk },
						{ kind: "piece", piece: boardRoute.format({ kind: "one", place, thing, edit: false }) },
					),
				};
	const rows = new Map<string, SourceRow>();
	const plain = { person: "", group: false, unread: 1, waits: true, muted: false, why: "agent" } as const;
	for (const { input, raisedAt } of notices) {
		const { automation, place, name, what, text, session } = input as unknown as Notice;
		if (rows.has(automation)) continue;
		rows.set(automation, {
			...{ ...plain, id: automation, who: name, at: raisedAt, subject: t(WHAT[what]), start: text },
			...{ reason: t(WHAT[what]), acts: ["done"], ...hrefOf(place, automation) },
			// Its session answered too: that is the same.
			...(session === null ? {} : { about: `session:${session}` }),
		});
	}
	for (const row of troubled.kind === "ready" ? troubled.rows.filter(asks) : []) {
		if (rows.has(row.row)) continue;
		const words = t(
			row.attention === "failed" ? "toldFailed" : summaryOf(row)?.state === "stopped" ? "toldPaused" : "toldWaiting",
		);
		rows.set(row.row, {
			...{ ...plain, id: row.row, who: row.name, at: row.touchedAt, subject: words, start: "", reason: words },
			...{ acts: ["done"], ...hrefOf(row.parent, row.row) },
		});
	}
	const sought = ask.words.trim().toLowerCase();
	const found = [...rows.values()].filter(({ who, start }) => `${who} ${start}`.toLowerCase().includes(sought));
	const answer: SourceAnswer = {
		state: troubled.kind === "loading" ? "starting" : "on",
		...{ rows: ask.people.length > 0 ? [] : found, more: false, waits: found.length },
		account: { name: "", address: "" },
		act: async (id, act) => {
			// Its notices are only to be taken note of: that is their one answer.
			if (act === "done")
				await host.root(async (ctx) => {
					for (const { request, input } of notices) {
						if ((input as unknown as Notice).automation !== id) continue;
						const held = await ctx.get(Request, { request });
						try {
							await held.answer!({ answer: { seen: true } }, ctx);
						} finally {
							held.release();
						}
					}
				}, BACKGROUND_CONTEXT);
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
export const SOURCE: Source = {
	...{ id: "automations", name: messages.message("automations"), Icon: AutomationIcon, asides: true },
	...{ Feed, View: () => null },
};
