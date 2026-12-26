// What agents ask: Pi's own requests, read and answered with Pi's own public parts. Nothing of it is copied, and Pi's
// Inbox has the same ones: whatever fails here, they are there (`PiInboxLink`, and the button in the bar, rail.tsx).

import {
	BACKGROUND_CONTEXT,
	type RequestId,
	RequestInbox,
	type RequestView,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import {
	RequestSheet,
	SmartToyIcon,
	useHeld,
	useHost,
	useLinks,
	useMessages,
	useRequest,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useState } from "react";
import { useAside } from "./aside.ts";
import styles from "./inbox.module.css";
import { messages } from "./messages.ts";
import { AGENTS } from "./services.ts";
import type { LaterAct, Source, SourceAct, SourceAnswer, SourceAsk, SourceRow } from "./source.web.ts";

const REVISION = ["revision"] as const;
/** The most Pi gives at once. */
const MOST = 100;
const DAY_MS = 86_400_000;
const fold = (text: string) =>
	text
		.normalize("NFD")
		.replace(/\p{Mn}/gu, "")
		.toLowerCase();
/** A session's agent is asked for as "<session>'s agent": people know the session. */
const askerOf = (view: RequestView) => view.asker.replace(/'s agent$/, "");

const rowOf = (view: RequestView, aside: boolean, note: string): SourceRow => ({
	...{ id: view.request, who: askerOf(view), person: "", group: false, subject: view.description, start: view.why },
	...{ at: view.raisedAt, muted: false },
	// Put aside it is still not answered, and says so.
	...(aside
		? { unread: 0, waits: false, note, acts: [], also: ["unread"] as const }
		: { unread: 1, waits: true, why: "agent" as const, acts: ["done"] as const }),
});
const fits = ({ who, subject = "", start }: SourceRow, { words, people }: SourceAsk): boolean => {
	const text = fold(`${who} ${subject} ${start}`);
	return (
		people.length === 0 &&
		fold(words)
			.split(/\s+/)
			.every((term) => text.includes(term))
	);
};
const NONE = {
	...{ rows: [], more: false, waits: 0, account: { name: "", address: "" } },
	act: async () => async () => undefined,
} satisfies Omit<SourceAnswer, "state">;

/** Those there are, each with whether it was put aside; `count`: how many Pi says, which may be more than it gives. */
type Open = { readonly rows: readonly RequestView[]; readonly count: number };

const Feed: Source["Feed"] = ({ ask, onAnswer }) => {
	const { t } = useMessages(messages);
	const host = useHost();
	const { aside, put } = useAside();
	const hold = useHeld(RequestInbox, {}, REVISION);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const revision = JSON.stringify(held?.data.revision);
	const { kind } = hold;
	const [open, setOpen] = useState<Open | "late">();
	/** Goes up when one of them runs out: nothing else says it at once. */
	const [round, setRound] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `revision`: something was asked or answered.
	useEffect(() => {
		if (held === undefined) return;
		let old = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		host
			.root(async (ctx) => {
				const count = await held.plain.count({}, ctx);
				const { rows } = await held.plain.actionablePage({ limit: MOST }, ctx);
				return { count, rows };
			}, BACKGROUND_CONTEXT)
			.then(
				(now) => {
					if (old) return;
					setOpen(now);
					const next = Math.min(...now.rows.map(({ expiresAt }) => expiresAt)) - Date.now() + 1_000;
					if (next < DAY_MS) timer = setTimeout(() => setRound((before) => before + 1), Math.max(next, 1_000));
				},
				() => {
					if (!old) setOpen("late");
				},
			);
		return () => {
			old = true;
			clearTimeout(timer);
		};
	}, [host, held, kind, revision, round]);

	const answer = ((): SourceAnswer => {
		if (held === undefined && open === undefined) return { ...NONE, state: kind === "loading" ? "starting" : "late" };
		if (open === undefined) return { ...NONE, state: "starting" };
		if (open === "late" || held === undefined) return { ...NONE, state: "late" };
		const all = open.rows.map((view) => rowOf(view, aside.includes(view.request), t("notAnswered")));
		const waiting = all.filter(({ waits }) => waits);
		const rows = (ask.view === "all" ? all : waiting).filter((row) => fits(row, ask));
		return {
			...{ state: "on", rows: rows.slice(0, ask.limit), more: rows.length > ask.limit },
			waits: waiting.length + Math.max(0, open.count - all.length),
			account: NONE.account,
			act: async (id: string, what: SourceAct | LaterAct) => {
				if (what !== "done" && what !== "unread") return async () => undefined;
				const known = open.count > open.rows.length ? undefined : open.rows.map(({ request }) => request as string);
				await put(id, what === "done", known);
				return () => put(id, what !== "done");
			},
		};
	})();
	const latest = useRef({ answer, onAnswer });
	latest.current = { answer, onAnswer };
	const told = JSON.stringify(answer);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `told`: what it says changed.
	useEffect(() => latest.current.onAnswer(latest.current.answer), [told]);
	return null;
};

/** Pi's own Inbox, at one of them or at its list, where the ones already closed are too. */
export function PiInboxLink({ workspace, request }: { readonly workspace: WorkspaceId; readonly request?: string }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const piece = request === undefined ? ["~inbox"] : ["~inbox", request];
	return (
		<a
			className={styles.link}
			data-inbox-pi=""
			href={links.href({ kind: "workspace", workspace }, { kind: "app", app: CodingApp, piece })}
		>
			{t(request === undefined ? "piInbox" : "piInboxOne")}
		</a>
	);
}

const View: Source["View"] = ({ workspace, id }) => {
	const { t } = useMessages(messages);
	const state = useRequest(id as RequestId);
	return (
		<div className={styles.request} data-inbox-request={id}>
			<RequestSheet
				requester={state.shown && <p className={styles.muted}>{t("asked", askerOf(state.shown))}</p>}
				state={state}
			/>
			<PiInboxLink request={id} workspace={workspace} />
		</div>
	);
};
export const AGENTS_SOURCE: Source = {
	...{ id: AGENTS, name: messages.message("agents"), Icon: SmartToyIcon, Feed, View },
};
