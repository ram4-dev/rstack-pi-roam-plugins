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
import { useEffect, useRef } from "react";
import styles from "./inbox.module.css";
import { messages } from "./messages.ts";
import { AGENTS } from "./services.ts";
import type { Source, SourceAnswer, SourceAsk, SourceRow } from "./source.web.ts";

const REVISION = ["revision"] as const;
/** The most Pi gives at once. */
const MOST = 100;
const fold = (text: string) =>
	text
		.normalize("NFD")
		.replace(/\p{Mn}/gu, "")
		.toLowerCase();
/** A session's agent is asked for as "<session>'s agent": people know the session. */
const askerOf = (view: RequestView) => view.asker.replace(/'s agent$/, "");

const rowOf = (view: RequestView): SourceRow => ({
	...{ id: view.request, who: askerOf(view), person: "", group: false, subject: view.description, start: view.why },
	...{ at: view.raisedAt, unread: 1, waits: true, why: "agent", muted: false, acts: [] },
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

const Feed: Source["Feed"] = ({ ask, onAnswer }) => {
	const host = useHost();
	const hold = useHeld(RequestInbox, {}, REVISION);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const revision = JSON.stringify(held?.data.revision);
	const tell = useRef(onAnswer);
	tell.current = onAnswer;
	const asked = JSON.stringify(ask);
	const { kind } = hold;
	// biome-ignore lint/correctness/useExhaustiveDependencies: `revision`: something was asked or answered.
	useEffect(() => {
		if (held === undefined) return tell.current({ ...NONE, state: kind === "loading" ? "starting" : "late" });
		let old = false;
		const now = JSON.parse(asked) as SourceAsk;
		const limit = Math.min(now.limit, MOST);
		host
			.root(async (ctx) => {
				const waits = await held.plain.count({}, ctx);
				const page = limit === 0 ? { rows: [] } : await held.plain.actionablePage({ limit }, ctx);
				return { waits, page };
			}, BACKGROUND_CONTEXT)
			.then(
				({ waits, page }) => {
					if (old) return;
					const rows = page.rows.map(rowOf).filter((row) => fits(row, now));
					const more = "next" in page && page.next !== undefined && limit < MOST;
					tell.current({ ...NONE, state: "on", rows, more, waits });
				},
				() => {
					if (!old) tell.current({ ...NONE, state: "late" });
				},
			);
		return () => {
			old = true;
		};
	}, [host, held, kind, revision, asked]);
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
