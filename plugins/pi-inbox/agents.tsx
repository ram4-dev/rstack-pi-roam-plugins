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
	useRegistry,
	useRequest,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useState } from "react";
import styles from "./inbox.module.css";
import { EVER } from "./kept.ts";
import { messages } from "./messages.ts";
import { AGENTS, AUTOMATIONS } from "./services.ts";
import type { Source, SourceAnswer, SourceAsk, SourceRow } from "./source.web.ts";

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

/** One no agent asked, a plugin's notice, stopped nobody: `told` says so in place of why it waits. */
const rowOf = (view: RequestView, told: string): SourceRow => ({
	...{ id: view.request, who: askerOf(view), person: "", group: false, subject: view.description, start: view.why },
	...{ at: view.raisedAt, unread: 1, waits: true, why: "agent", muted: false, acts: ["done"], mark: EVER },
	// Asked at the session, or from it about a place above.
	about: `session:${view.conversation?.session ?? view.workspace}`,
	...(view.conversation === undefined ? { reason: told } : {}),
});
/** What Automations tells its people by a request: where it gives a source, it tells it itself. */
const TOLD = "ram4.automations.told";
/** What Balancer tells of a machine short of room, in English: agents read it so. */
const STRAINED = "ram4.balancer.strained";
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

/** Those there are; `count`: how many Pi says, which may be more than it gives. */
type Open = { readonly rows: readonly RequestView[]; readonly count: number };

const Feed: Source["Feed"] = ({ ask, onAnswer }) => {
	const { t } = useMessages(messages);
	const host = useHost();
	const told = useRegistry(AUTOMATIONS.Registry) !== undefined;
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
		const all = open.rows.filter(({ type }) => !told || type !== TOLD);
		const said = (view: RequestView): SourceRow => {
			const row = rowOf(view, t("whyTold"));
			if (view.type !== STRAINED) return row;
			return { ...row, subject: t("machineSays", row.subject ?? ""), start: t("machineSays", row.start) };
		};
		const rows = all.map(said).filter((row) => fits(row, ask));
		return {
			...{ state: "on", rows: rows.slice(0, ask.limit), more: rows.length > ask.limit },
			// What the person put aside is told apart by who draws this (`asides`), of the rows it has.
			waits: open.count - (open.rows.length - all.length),
			account: NONE.account,
			act: NONE.act,
		};
	})();
	const latest = useRef({ answer, onAnswer });
	latest.current = { answer, onAnswer };
	const said = JSON.stringify(answer);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `said`: it changed.
	useEffect(() => latest.current.onAnswer(latest.current.answer), [said]);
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
	...{ id: AGENTS, name: messages.message("agents"), Icon: SmartToyIcon, asides: true, Feed, View },
};
