// The panel wherever it shows: a tab of a session's area, or the dock where there is none. Its bar (back, another one,
// full screen, close), its connection to the server, and the pull request itself.
import { IconButton } from "@earendil-works/elanor-react";
import { type PersonId, type SessionId, str, uuidv7 } from "@earendil-works/pi-roam/v1";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import {
	ArrowBackIcon,
	CloseIcon,
	CompressIcon,
	createPortal,
	OpenInFullIcon,
	plugin,
	useHeld,
	useMe,
	usePageSlot,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Beside } from "./areas.ts";
import { useCalls, useT } from "./calls.ts";
import { type MergeArgs, PrRemote, PrReview } from "./contract.ts";
import { keepRecent, keepSnapshot, keyOf, SeenPrs, withSeen } from "./kept.ts";
import { OWN } from "./links.ts";
import { BarActs, type Note, PrPanel } from "./PrPanel.tsx";
import { PrStart } from "./PrStart.tsx";
import styles from "./panel.module.css";
import { Act } from "./parts.tsx";
import { type PrRef, prUrl } from "./pr-route.ts";
import type { Review } from "./ReviewParts.tsx";

const web = plugin("ram4.github-prs");
/** A review's summary while it is written, by PR. The comments are the server's (`PrReview`). */
const Summary = web.pageSlot<string>("summary", { initial: "", stored: { version: 1, schema: str(), evict: "last" } });
const NO_READ = [] as const;
const REVIEW_READ = ["drafts", "submissions"] as const;

type Props = {
	pr: PrRef | undefined;
	onPr: (pr: PrRef | undefined) => void;
	/** The conversation it is beside, if any. */
	beside?: Beside | undefined;
	/** Leaves it, back to what it is over or beside; a tab has its own way. */
	onClose?: () => void;
	/** Whether it fills the window already. */
	whole?: boolean;
};

export function Viewer({ pr, onPr, beside, onClose, whole = false }: Props) {
	const t = useT();
	const me = useMe();
	const owner = me?.kind === "person" && me.owner;
	const sheet = useSheet();
	const full = sheet.isOpen("full") && !whole;
	const back = full ? sheet.close : onClose;
	const [acts, setActs] = useState<HTMLElement | null>(null);
	return (
		<Stage full={full} onEscape={full ? sheet.close : undefined}>
			<div className={styles.bar} data-pr-bar="">
				{back && (
					<Act act="quiet" iconStart={<ArrowBackIcon />} onClick={back} data-pr-back="">
						{t("back")}
					</Act>
				)}
				{pr && owner && (
					<Act act="quiet" onClick={() => onPr(undefined)} data-pr-other="">
						{t("openOther")}
					</Act>
				)}
				<span className={styles.barEnd}>
					<span className={styles.barActs} ref={setActs} />
					{!whole && (
						<IconButton
							density="default"
							aria-label={t(full ? "leaveFullScreen" : "fullScreen")}
							title={t(full ? "leaveFullScreen" : "fullScreen")}
							aria-pressed={full}
							onClick={() => (full ? sheet.close() : sheet.open("full"))}
							data-pr-full=""
						>
							{full ? <CompressIcon /> : <OpenInFullIcon />}
						</IconButton>
					)}
					{onClose && (
						<IconButton
							density="default"
							aria-label={t("close")}
							title={t("close")}
							onClick={onClose}
							data-pr-close=""
						>
							<CloseIcon />
						</IconButton>
					)}
				</span>
			</div>
			{me === undefined ? (
				<Waiting />
			) : owner ? (
				<BarActs.Provider value={acts}>
					<Connected pr={pr} onPr={onPr} beside={beside} me={me.person} />
				</BarActs.Provider>
			) : (
				<p className={styles.lone}>{t("ownerOnly")}</p>
			)}
		</Stage>
	);
}

/**
 * Its content on an element of its own, which full screen moves over the page and back: moved, not drawn again, so
 * what is being written, the tab and the file stay.
 */
function Stage({
	full,
	onEscape,
	children,
}: {
	full: boolean;
	onEscape: (() => void) | undefined;
	children: ReactNode;
}) {
	const place = useRef<HTMLDivElement>(null);
	const [stage] = useState(() => {
		const element = document.createElement("div");
		element.className = styles.stage ?? "";
		element.setAttribute(OWN, "");
		return element;
	});
	useLayoutEffect(() => {
		const focused = stage.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
		stage.toggleAttribute("data-full", full);
		// A session's tab grows over its area, beside the sidebar; the dock has said where its page begins.
		const area = full ? place.current?.closest("[data-coding-area]") : null;
		stage.style.insetInlineStart = area ? `${area.getBoundingClientRect().left}px` : "";
		(full ? document.body : place.current)?.append(stage);
		focused?.focus({ preventScroll: true });
	}, [stage, full]);
	useLayoutEffect(() => () => stage.remove(), [stage]);
	useEffect(() => {
		if (onEscape === undefined) return;
		const press = (event: KeyboardEvent) => {
			// A sheet over it takes its own Escape.
			if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
			if (event.target instanceof Element && event.target.closest('[role="dialog"], [role="menu"]') !== null) return;
			event.preventDefault();
			onEscape();
		};
		document.addEventListener("keydown", press);
		return () => document.removeEventListener("keydown", press);
	}, [onEscape]);
	return (
		<>
			<div ref={place} className={styles.place} />
			{createPortal(children, stage)}
		</>
	);
}

/** Nothing yet from Pi; after a while, a way out. */
function Waiting() {
	const t = useT();
	const [slow, setSlow] = useState(false);
	useEffect(() => {
		const timer = setTimeout(() => setSlow(true), 10_000);
		return () => clearTimeout(timer);
	}, []);
	return slow ? <Reload words={t("connectingSlow")} /> : <output className={styles.lone}>{t("connecting")}</output>;
}

/** Pi's own refusal or silence: a new page is a new try. */
function Reload({ words }: { words: string }) {
	const t = useT();
	return (
		<div role="alert" className={styles.lone}>
			<p>{words}</p>
			<Act act="plain" onClick={() => location.reload()}>
				{t("reloadPage")}
			</Act>
		</div>
	);
}

function Connected({ pr, onPr, beside, me }: Pick<Props, "pr" | "onPr" | "beside"> & { me: PersonId }) {
	const t = useT();
	const hold = useHeld(PrRemote, {}, NO_READ);
	const feed = useHeld(AgentConversation, beside, NO_READ);
	const remote = hold.kind === "ready" ? hold.held.plain : undefined;
	const submitter = feed.kind === "ready" ? feed.held.can.send : undefined;
	const call = useCalls(remote);
	const submit = useCalls(submitter);
	const [, setSeen] = usePageSlot(SeenPrs);
	const actions = useMemo(() => {
		if (remote === undefined) return undefined;
		return {
			recent: async () => {
				const { prs } = await call((ctx) => remote.recent({}, ctx));
				keepRecent(prs);
				return prs;
			},
			lastRecent: async () => (await call((ctx) => remote.lastRecent({}, ctx)))?.prs,
			...(pr && {
				load: async (signal: AbortSignal) => {
					const snapshot = await call((ctx) => remote.load(pr, ctx), { signal });
					keepSnapshot(pr, snapshot);
					setSeen((seen) => withSeen(seen, pr, snapshot.title));
					return snapshot;
				},
				last: () => call((ctx) => remote.lastLoad(pr, ctx)),
				publish: ({ startLine: _, ...comment }: Note) =>
					call((ctx) => remote.publish({ pr, comment }, ctx), { write: true }),
				readiness: () => call((ctx) => remote.readiness(pr, ctx)),
				markReady: () => call((ctx) => remote.markReady(pr, ctx), { write: true }),
				merge: (args: Pick<MergeArgs, "sha" | "base" | "how">) =>
					call((ctx) => remote.merge({ pr, ...args }, ctx), { write: true }),
			}),
		};
	}, [remote, call, pr, setSeen]);
	const send = useCallback(
		async (note: Note) => {
			if (submitter === undefined || pr === undefined) throw new Error(t("mayNotSend"));
			const lines = note.startLine === note.line ? String(note.line) : `${note.startLine}-${note.line}`;
			const place = note.path === null ? t("chatWhole") : t("place", note.path, lines, note.side ?? "RIGHT");
			const text = t("chatRequest", place, prUrl(pr), note.sha, note.body);
			await submit(
				(ctx) => submitter.submit({ parts: [text], to: "agent", whenBusy: "followUp", requestId: uuidv7() }, ctx),
				{ write: true },
			);
		},
		[pr, submitter, submit, t],
	);
	const review = useReview(pr, me, beside?.session);
	if (hold.kind === "failed") return <Reload words={hold.error} />;
	if (hold.kind === "unavailable") return <Reload words={hold.why ?? t("panelDenied")} />;
	if (actions === undefined) return <Waiting />;
	const { load, last, publish, readiness, markReady, merge, recent, lastRecent } = actions;
	if (pr === undefined || !load || !last || !publish || !readiness || !markReady || !merge)
		return <PrStart recent={recent} last={lastRecent} onOpen={onPr} />;
	return (
		<PrPanel
			key={keyOf(pr)}
			pr={pr}
			load={load}
			last={last}
			publish={publish}
			send={beside && send}
			review={review.review}
			reviewProblem={review.problem}
			readiness={readiness}
			markReady={markReady}
			merge={merge}
			onPr={onPr}
		/>
	);
}

/** The PR's review as the panel uses it; none while it connects, and `problem` when it can't. */
function useReview(
	pr: PrRef | undefined,
	me: PersonId,
	session: SessionId | undefined,
): { review?: Review; problem?: string } {
	const t = useT();
	const hold = useHeld(PrReview, pr, REVIEW_READ);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const remote = held?.plain;
	const call = useCalls(remote);
	const [summary, setSummary] = usePageSlot(Summary, pr === undefined ? "" : prUrl(pr).toLowerCase());
	const actions = useMemo<Review["actions"] | undefined>(() => {
		if (remote === undefined) return undefined;
		const write = { write: true } as const;
		return {
			add: (args) => call((ctx) => remote.add(args, ctx), write),
			edit: (args) => call((ctx) => remote.edit(args, ctx), write),
			remove: (draft) => call((ctx) => remote.remove({ draft }, ctx), write),
			moveUp: (sha) => call((ctx) => remote.moveUp({ sha }, ctx), write),
			submit: (args) => call((ctx) => remote.submit(args, ctx), write),
			check: (submission) => call((ctx) => remote.check({ submission }, ctx), write),
			ask: (args) => call((ctx) => remote.ask(args, ctx), write),
		};
	}, [remote, call]);
	if (hold.kind === "failed") return { problem: hold.error };
	if (hold.kind === "unavailable") return { problem: hold.why ?? t("panelDenied") };
	if (held === undefined || actions === undefined) return {};
	const { drafts, submissions } = held.data;
	return {
		review: { me, session, drafts: drafts.rows, submissions: submissions.rows, summary, setSummary, actions },
	};
}
