import { SheetFrame, useMessageText, useSheet } from "@earendil-works/pi-roam/v1/web";
import { Fragment, useEffect, useId, useMemo, useRef, useState } from "react";
import { AskSession } from "./AskSession.tsx";
import { CallError, type Texts, useCall, useT, wordsOf } from "./calls.ts";
import type { Draft, MergeArgs, Merged, Readiness, Ref, Snapshot, Submitted } from "./contract.ts";
import { commentLine, parsePatch, startsFor } from "./diff.ts";
import { keptSnapshot } from "./kept.ts";
import { MergeCard } from "./MergeCard.tsx";
import styles from "./panel.module.css";
import { type PrRef, parsePr, prName } from "./pr-route.ts";
import { DraftCard, type Review, ReviewBar, rangeLabel, SentReviews } from "./ReviewParts.tsx";

type Side = "LEFT" | "RIGHT";
type Anchor = { path: string | null; startLine: number | null; line: number | null; side: Side | null };
export type Note = Anchor & { body: string; sha: string };

type Props = {
	pr: Ref;
	load: (signal: AbortSignal) => Promise<Snapshot>;
	/** To the agent beside it; none where the panel is beside no conversation. */
	send: ((input: Note) => Promise<void>) | undefined;
	publish: (input: Note) => Promise<string>;
	/** The review being written; none while the page is still connecting to it. */
	review: Review | undefined;
	/** Why the review can't be written. */
	reviewProblem: string | undefined;
	readiness: () => Promise<Readiness>;
	merge: (args: Pick<MergeArgs, "sha" | "base" | "how">) => Promise<Merged>;
	onPr: (pr: PrRef) => void;
};
const tabs = ["tabOverview", "tabChecks", "tabFiles"] as const;
type Tab = (typeof tabs)[number];
type File = Snapshot["files"][number];
type Comment = Snapshot["comments"][number];
const overviewAnchor: Anchor = { path: null, startLine: null, line: null, side: null };
const number = Intl.NumberFormat();
/** How long a load goes on before it says that it is slow. */
const SLOW_MS = 6_000;

function httpsLink(value: string) {
	try {
		const url = new URL(value);
		if (url.protocol === "https:" && !url.username && !url.password) return url.href;
	} catch {
		// A missing or malformed URL is displayed without a link.
	}
	return null;
}

function anchorLabel(t: Texts, { path, startLine, line, side }: Anchor) {
	if (!path) return t("wholePr");
	if (line === null || side === null) return path;
	return rangeLabel(t, { path, side, startLine: startLine ?? line, line });
}

function dateLabel(value: string) {
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString(undefined, { dateStyle: "medium" });
}

function CommentCard({ comment }: { comment: Comment }) {
	const t = useT();
	const url = httpsLink(comment.url);
	return (
		<article className={styles.comment}>
			<div className={styles.commentByline}>
				<strong>{comment.author || t("unknownAuthor")}</strong>
				{comment.path && <span className={styles.location}>{anchorLabel(t, comment)}</span>}
				{comment.resolved !== null && (
					<span className={styles.badge} data-tone={comment.resolved ? "good" : "neutral"}>
						{t(comment.resolved ? "resolved" : "unresolved")}
					</span>
				)}
				{comment.outdated && <span className={styles.badge}>{t("outdated")}</span>}
				{url && (
					<a href={url} target="_blank" rel="noopener noreferrer" className={styles.commentLink}>
						{t("viewOnGithub")} ↗
					</a>
				)}
			</div>
			<div className={styles.prose}>{comment.body || t("noCommentText")}</div>
		</article>
	);
}

function Composer({
	draft,
	currentSha,
	disabled,
	busy,
	chat,
	publicationUncertain,
	onBody,
	onCancel,
	onSubmit,
}: {
	draft: Note;
	currentSha: string;
	disabled: boolean;
	busy: boolean;
	/** Whether there is a conversation beside it to send it to. */
	chat: boolean;
	publicationUncertain: boolean;
	onBody: (body: string) => void;
	onCancel: () => void;
	onSubmit: (destination: "chat" | "github") => void;
}) {
	const t = useT();
	const field = useId();
	const input = useRef<HTMLTextAreaElement>(null);
	const [consent, setConsent] = useState(false);
	const stale = draft.sha !== currentSha;
	const ready = !disabled && !busy && !stale && !!draft.body.trim();

	useEffect(() => {
		input.current?.focus();
	}, []);

	return (
		<section className={styles.composer} aria-label={t("writeNote")}>
			<div className={styles.row}>
				<label htmlFor={field}>
					<strong>{t("writeNote")}</strong>
				</label>
				<button type="button" className={styles.subtleButton} disabled={busy} onClick={onCancel}>
					{t("discard")}
				</button>
			</div>
			<div className={styles.location}>{anchorLabel(t, draft)}</div>
			{stale && <output className={styles.notice}>{t("noteStale")}</output>}
			<textarea
				id={field}
				ref={input}
				rows={3}
				placeholder={t("notePlaceholder")}
				value={draft.body}
				readOnly={busy}
				onChange={(event) => {
					setConsent(false);
					onBody(event.target.value);
				}}
			/>
			<div className={styles.destinations}>
				{chat && (
					<div className={styles.destination}>
						<button type="button" className={styles.action} disabled={!ready} onClick={() => onSubmit("chat")}>
							{t("toChat")}
						</button>
						<small>{t("toChatLine")}</small>
					</div>
				)}
				<div className={styles.destination}>
					<label className={styles.consent}>
						<input
							type="checkbox"
							checked={consent}
							disabled={!ready}
							onChange={(event) => setConsent(event.target.checked)}
						/>
						{t(publicationUncertain ? "postAgainConsent" : "postConsent")}
					</label>
					<button
						type="button"
						className={styles.button}
						disabled={!ready || !consent}
						onClick={() => {
							setConsent(false);
							onSubmit("github");
						}}
					>
						{t("post")}
					</button>
				</div>
			</div>
		</section>
	);
}

/** Writes a comment on lines of the diff: a draft of the review, or a note for the chat. */
function LineComposer({
	note,
	starts,
	currentSha,
	disabled,
	review,
	onChange,
	onClose,
	onChat,
}: {
	note: Note;
	/** The lines it may start at. */
	starts: number[];
	currentSha: string;
	disabled: boolean;
	review: Review | undefined;
	onChange: (note: Note) => void;
	onClose: () => void;
	/** Sends it to the conversation beside the panel, where there is one. */
	onChat: (() => void) | undefined;
}) {
	const t = useT();
	const field = useId();
	const input = useRef<HTMLTextAreaElement>(null);
	const { busy, error, run } = useCall();
	const stale = note.sha !== currentSha;
	const ready = !disabled && !busy && !stale && !!note.body.trim();
	const { path, side, startLine, line } = note;
	useEffect(() => {
		input.current?.focus();
	}, []);
	return (
		<form
			className={styles.composer}
			aria-label={t("commentDiff")}
			onSubmit={(event) => {
				event.preventDefault();
				if (!ready || review === undefined || path === null || side === null || line === null) return;
				void run(async () => {
					const range = { path, side, startLine: startLine ?? line, line };
					await review.actions.add({ range, sha: note.sha, body: note.body });
					onClose();
				});
			}}
		>
			<label htmlFor={field}>
				<strong>{t("comment")}</strong> <span className={styles.location}>{anchorLabel(t, note)}</span>
			</label>
			{starts.length > 1 && (
				<label className={styles.fromLine}>
					{t("fromLine")}{" "}
					<select
						value={startLine ?? line ?? undefined}
						disabled={busy}
						onChange={(event) => onChange({ ...note, startLine: Number(event.target.value) })}
					>
						{starts.map((start) => (
							<option key={start} value={start}>
								{start}
							</option>
						))}
					</select>{" "}
					{line !== null && t("toLine", line)}
				</label>
			)}
			{stale && <output className={styles.notice}>{t("lineStale")}</output>}
			<textarea
				id={field}
				ref={input}
				rows={3}
				placeholder={t("linePlaceholder")}
				value={note.body}
				readOnly={busy}
				onChange={(event) => onChange({ ...note, body: event.target.value })}
			/>
			{error && (
				<p role="alert" className={styles.notice}>
					{error}
				</p>
			)}
			<div className={styles.toolbar}>
				<button type="submit" className={styles.action} disabled={!ready || review === undefined}>
					{t(busy ? "saving" : "addToReview")}
				</button>
				{onChat && (
					<button type="button" className={styles.button} disabled={!ready} onClick={onChat}>
						{t("toChat")}
					</button>
				)}
				<button type="button" className={styles.subtleButton} disabled={busy} onClick={onClose}>
					{t("cancel")}
				</button>
			</div>
			<small>{t("addedLine")}</small>
		</form>
	);
}

function Diff({
	file,
	comments,
	anchor,
	composer,
	onChoose,
	busy,
	drafts,
	drawDraft,
}: {
	file: File;
	comments: Comment[];
	anchor: Anchor | null;
	composer: React.ReactNode;
	onChoose: (anchor: Anchor, extend: boolean) => void;
	busy: boolean;
	/** The file's pending comments on the commit shown, and how each is drawn. */
	drafts: readonly Draft[];
	drawDraft: (draft: Draft) => React.ReactNode;
}) {
	const t = useT();
	const rows = useMemo(() => (file.patch ? parsePatch(file.patch) : []), [file.patch]);
	const { byLine, detached } = useMemo(() => {
		const keys = new Set<string>();
		for (const row of rows) {
			if (row.left !== undefined) keys.add(`LEFT:${row.left}`);
			if (row.right !== undefined) keys.add(`RIGHT:${row.right}`);
		}
		const byLine = new Map<string, Comment[]>();
		const detached: Comment[] = [];
		for (const comment of comments) {
			const key = `${comment.side}:${comment.line}`;
			if (!keys.has(key)) detached.push(comment);
			else {
				const group = byLine.get(key);
				if (group) group.push(comment);
				else byLine.set(key, [comment]);
			}
		}
		return { byLine, detached };
	}, [rows, comments]);
	const draftsAt = (side: Side, line?: number) =>
		line === undefined ? [] : drafts.filter((draft) => draft.side === side && draft.line === line);
	const lost = drafts.filter(({ side, line }) => !rows.some((row) => commentLine(row, side) === line));
	const unmatchedDraft =
		anchor && !rows.some((row) => (anchor.side === "LEFT" ? row.left === anchor.line : row.right === anchor.line));
	return (
		<div>
			{rows.length === 0 ? (
				<p className={styles.empty}>{t("noPatch")}</p>
			) : (
				// biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard users must be able to scroll even a non-commentable diff.
				<section className={styles.diffScroller} aria-label={t("diffFor", file.path)} tabIndex={0}>
					<table className={styles.diff} aria-label={t("linesIn", file.path)}>
						<thead>
							<tr>
								<th scope="col">{t("oldLine")}</th>
								<th scope="col">{t("newLine")}</th>
								<th scope="col">{t("patch")}</th>
							</tr>
						</thead>
						<tbody>
							{rows.map((row, index) => {
								const left = byLine.get(`LEFT:${row.left}`) ?? [];
								const right = byLine.get(`RIGHT:${row.right}`) ?? [];
								const pending = [
									...draftsAt("LEFT", commentLine(row, "LEFT")),
									...draftsAt("RIGHT", commentLine(row, "RIGHT")),
								];
								const at = anchor?.side ? commentLine(row, anchor.side) : undefined;
								const selected =
									anchor?.line != null &&
									at !== undefined &&
									at >= (anchor.startLine ?? anchor.line) &&
									at <= anchor.line;
								const active =
									anchor && (anchor.side === "LEFT" ? row.left === anchor.line : row.right === anchor.line);
								return (
									// Patch row order is fixed for this render; whitespace and contents can repeat.
									// biome-ignore lint/suspicious/noArrayIndexKey: The ordinal identifies this read-only patch row.
									<Fragment key={index}>
										<tr data-kind={row.kind} data-selected={selected || undefined}>
											<td>
												{row.kind === "context" ? (
													<span className={styles.oldNumber}>{row.left}</span>
												) : (
													lineCell("LEFT", row.left)
												)}
											</td>
											<td>{lineCell("RIGHT", row.right)}</td>
											<td className={styles.code}>
												<code>{row.text}</code>
											</td>
										</tr>
										{(left.length > 0 || right.length > 0 || pending.length > 0 || active) && (
											<tr>
												<td colSpan={3} className={styles.inline}>
													<div className={styles.inlineContent}>
														{[...left, ...right].map((comment) => (
															<CommentCard key={comment.id} comment={comment} />
														))}
														{pending.map(drawDraft)}
														{active && composer}
													</div>
												</td>
											</tr>
										)}
									</Fragment>
								);
							})}
						</tbody>
					</table>
				</section>
			)}
			{detached.length > 0 && (
				<div className={styles.detached}>
					<h4>{t("detached")}</h4>
					{detached.map((comment) => (
						<CommentCard key={comment.id} comment={comment} />
					))}
				</div>
			)}
			{lost.length > 0 && <div className={styles.detached}>{lost.map(drawDraft)}</div>}
			{unmatchedDraft && <div className={styles.detached}>{composer}</div>}
		</div>
	);

	function lineCell(side: Side, line?: number) {
		if (!line) return null;
		return (
			<button
				type="button"
				className={styles.lineButton}
				disabled={busy}
				aria-label={t("commentOn", side, line, file.path)}
				title={t("shiftExtends")}
				onClick={(event) => onChoose({ path: file.path, startLine: line, line, side }, event.shiftKey)}
			>
				<span>{line}</span>
				<span className={styles.plus} aria-hidden="true">
					+
				</span>
			</button>
		);
	}
}

function tone(status: string) {
	switch (status.toLowerCase().replaceAll(" ", "_")) {
		case "open":
		case "success":
		case "passed":
			return "good";
		case "merged":
			return "accent";
		case "failure":
		case "failed":
		case "timed_out":
		case "action_required":
		case "startup_failure":
			return "bad";
		case "pending":
		case "queued":
		case "in_progress":
		case "waiting":
		case "requested":
			return "pending";
		default:
			return "neutral";
	}
}

export function PrPanel(props: Props) {
	const { owner, repo, number: prNumber } = props.pr;
	return <PrView key={JSON.stringify([owner, repo, prNumber])} {...props} />;
}

function PrView({ pr, load, send, publish, review, reviewProblem, readiness, merge, onPr }: Props) {
	const t = useT();
	const text = useMessageText();
	const heading = useId();
	const filePicker = useId();
	const [tab, setTab] = useState<Tab>("tabOverview");
	const [snapshot, setSnapshot] = useState<Snapshot | null>(() => keptSnapshot(pr) ?? null);
	const [refresh, setRefresh] = useState(0);
	const [loading, setLoading] = useState(true);
	const [loadError, setLoadError] = useState<Error | null>(null);
	// Whether this load goes on longer than one usually takes, and how to stop it.
	const [slow, setSlow] = useState(false);
	const loadNow = useRef<AbortController>(undefined);
	const [chosenFile, setChosenFile] = useState<string | null>(null);
	const [draft, setDraft] = useState<Note | null>(null);
	const [composerKey, setComposerKey] = useState(0);
	const [busy, setBusy] = useState<"chat" | "github" | null>(null);
	const [publicationUncertain, setPublicationUncertain] = useState(false);
	const [notice, setNotice] = useState<{
		message: string;
		error?: boolean;
		url?: string | null;
		link?: string;
		/** The review just sent, to hand to a session. */
		sent?: string;
	} | null>(null);
	const sheet = useSheet();
	// The sent review being handed to a session.
	const [asking, setAsking] = useState("");
	// The pending comment whose new line is being chosen.
	const [moving, setMoving] = useState<Draft | null>(null);
	const latestLoad = useRef(load);
	const inFlight = useRef(false);

	useEffect(() => {
		latestLoad.current = load;
	}, [load]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: Refresh deliberately restarts this request; load can change identity on render.
	useEffect(() => {
		let ignore = false;
		const stop = new AbortController();
		loadNow.current = stop;
		const timer = setTimeout(() => setSlow(true), SLOW_MS);
		async function read() {
			try {
				const result = await latestLoad.current(stop.signal);
				if (!ignore) setSnapshot(result);
			} catch (reason) {
				if (ignore) return;
				const stopped = stop.signal.aborted && new Error(t("loadCancelled"));
				setLoadError(stopped || (reason instanceof Error ? reason : new Error(t("ghFailed"))));
			} finally {
				clearTimeout(timer);
				if (!ignore) {
					setLoading(false);
					setSlow(false);
				}
			}
		}
		void read();
		return () => {
			ignore = true;
			clearTimeout(timer);
			// Nobody waits for it any more: the server lets GitHub go too.
			stop.abort();
		};
	}, [refresh]);

	function reload() {
		setLoading(true);
		setSlow(false);
		setLoadError(null);
		setRefresh((previous) => previous + 1);
	}

	function chooseAnchor(anchor: Anchor, extend = false) {
		if (!snapshot || inFlight.current) return;
		const { path, side, line } = anchor;
		if (moving !== null && review !== undefined && path !== null && side !== null && line !== null) {
			setMoving(null);
			review.actions
				.edit({ draft: moving.draft, to: { range: { path, side, startLine: line, line }, sha: snapshot.sha } })
				.then(
					() => setNotice({ message: t("moved") }),
					(reason) => setNotice({ message: wordsOf(reason, t("notMoved")), error: true }),
				);
			return;
		}
		let chosen = anchor;
		if (extend && draft?.path === path && draft.side === side && draft.line !== null && line !== null && side) {
			const end = Math.max(draft.line, line);
			const start = Math.min(draft.startLine ?? draft.line, line);
			const patch = snapshot.files.find((file) => file.path === path)?.patch;
			if (patch && startsFor(parsePatch(patch), side, end).includes(start))
				chosen = { path, side, startLine: start, line: end };
		}
		setDraft((previous) => ({ ...chosen, sha: snapshot.sha, body: previous?.body ?? "" }));
		setNotice(null);
		setComposerKey((previous) => previous + 1);
	}

	async function submit(destination: "chat" | "github") {
		if (
			!draft ||
			!snapshot ||
			!draft.body.trim() ||
			draft.sha !== snapshot.sha ||
			loading ||
			loadError ||
			inFlight.current
		)
			return;
		inFlight.current = true;
		setBusy(destination);
		setNotice(null);
		try {
			if (destination === "chat") {
				if (send === undefined) throw new Error(t("mayNotSend"));
				await send(draft);
				setNotice({ message: t("sentToChat") });
			} else {
				const url = httpsLink(await publish(draft));
				setPublicationUncertain(false);
				setNotice({ message: t("posted"), url });
				reload();
			}
			setDraft(null);
		} catch (reason) {
			if (destination === "github") {
				setPublicationUncertain(true);
				setNotice({
					message: wordsOf(reason, t("postUnconfirmed")),
					error: true,
				});
			} else {
				setNotice({ message: wordsOf(reason, t("notSent")), error: true });
			}
		} finally {
			inFlight.current = false;
			setBusy(null);
		}
	}

	function sentReview({ submission, url, sent }: Submitted) {
		const link = httpsLink(url);
		setNotice({
			message: t("reviewSent", sent),
			url: link,
			link: `${t("viewReview")} ↗`,
			sent: submission,
		});
		reload();
	}

	function ask(submission: string) {
		setAsking(submission);
		sheet.open("ask");
	}

	const drawDraft = (each: Draft) =>
		review && snapshot ? (
			<DraftCard
				key={each.draft}
				draft={each}
				review={review}
				sha={snapshot.sha}
				onMove={(chosen) => {
					setMoving(chosen);
					setDraft(null);
					if (snapshot.files.some((file) => file.path === chosen.path)) setChosenFile(chosen.path);
					setTab("tabFiles");
				}}
			/>
		) : null;
	const outdated = snapshot ? (review?.drafts ?? []).filter(({ sha }) => sha !== snapshot.sha) : [];
	const own = snapshot?.viewer != null && snapshot.viewer.toLowerCase() === snapshot.author.toLowerCase();

	const selected = snapshot?.files.find((file) => file.path === chosenFile) ?? snapshot?.files[0];
	const activeFile = !!selected && selected.path === draft?.path;
	const fileMissing = !!draft?.path && !snapshot?.files.some((file) => file.path === draft.path);
	const updated = snapshot && dateLabel(snapshot.updatedAt);
	const url = `https://github.com/${encodeURIComponent(pr.owner)}/${encodeURIComponent(pr.repo)}/pull/${pr.number}`;
	const status = snapshot
		? snapshot.draft && snapshot.state.toLowerCase() === "open"
			? "draft"
			: snapshot.state
		: "";
	// A repository that changed its name says the new one: a press goes there.
	const movedTo = loadError instanceof CallError && loadError.text?.key === "prMoved" ? loadError.text.params : null;
	const movedRef = movedTo && parsePr(`${movedTo[0]}#${movedTo[1]}`);
	const composer =
		snapshot && draft?.path && draft.side && draft.line !== null ? (
			<LineComposer
				key={`${composerKey}:${snapshot.sha}`}
				note={draft}
				starts={startsFor(
					parsePatch(snapshot.files.find(({ path }) => path === draft.path)?.patch ?? ""),
					draft.side,
					draft.line,
				)}
				currentSha={snapshot.sha}
				disabled={loading || !!loadError || fileMissing || !!busy}
				review={review}
				onChange={setDraft}
				onClose={() => {
					setDraft(null);
					setNotice(null);
				}}
				onChat={
					send &&
					(() => {
						void submit("chat");
					})
				}
			/>
		) : snapshot && draft ? (
			<Composer
				key={`${composerKey}:${snapshot.sha}`}
				draft={draft}
				currentSha={snapshot.sha}
				disabled={loading || !!loadError || fileMissing}
				busy={!!busy}
				chat={send !== undefined}
				publicationUncertain={publicationUncertain}
				onBody={(body) => setDraft({ ...draft, body })}
				onCancel={() => {
					setDraft(null);
					setNotice(null);
				}}
				onSubmit={(destination) => {
					void submit(destination);
				}}
			/>
		) : null;
	const draftInView = tab === "tabOverview" ? draft?.path === null : tab === "tabFiles" && (activeFile || fileMissing);
	return (
		<section className={styles.panel} aria-labelledby={heading}>
			<header className={styles.header}>
				<div className={styles.row}>
					<span className={styles.eyebrow}>{t("prEyebrow")}</span>
					<div className={styles.toolbar}>
						<button type="button" className={styles.button} onClick={reload} disabled={loading || !!busy}>
							{t(loading ? "refreshing" : "refresh")}
						</button>
						<a className={styles.button} href={url} target="_blank" rel="noopener noreferrer">
							{t("openOnGithub")} ↗
						</a>
					</div>
				</div>
				<h2 id={heading}>{snapshot?.title || prName(pr)}</h2>
				<div className={styles.metadata}>
					{status && (
						<span className={styles.badge} data-tone={tone(status)}>
							{t("status", status)}
						</span>
					)}
					{snapshot && (
						<strong>
							{pr.owner}/{pr.repo} #{pr.number}
						</strong>
					)}
					{snapshot?.author && <span>{t("by", snapshot.author)}</span>}
					{updated && snapshot && <time dateTime={snapshot.updatedAt}>{t("updated", updated)}</time>}
				</div>
				{snapshot && (
					<div className={styles.branches}>
						<code title={snapshot.head}>{snapshot.head}</code>
						<span>{t("into")}</span>
						<code title={snapshot.base}>{snapshot.base}</code>
						{snapshot.sha && (
							<span title={snapshot.sha} className={styles.sha}>
								{snapshot.sha.slice(0, 7)}
							</span>
						)}
					</div>
				)}
			</header>
			{loading && (!snapshot || slow) && (
				<output className={styles.loading} data-pr-loading="">
					<span>
						{!snapshot && t("loadingPr")} {slow && t("loadingSlow")}
					</span>
					{slow && (
						<button type="button" className={styles.button} onClick={() => loadNow.current?.abort()}>
							{t("cancel")}
						</button>
					)}
				</output>
			)}
			{!snapshot && loading && <div className={styles.skeleton} aria-hidden="true" />}
			{loadError && (
				<div className={styles.notice} role="alert" data-pr-failed="">
					<p>
						{t(snapshot ? "refreshFailed" : "loadFailed")} {loadError.message}
					</p>
					<div className={styles.toolbar}>
						{movedRef && (
							<button type="button" className={styles.action} onClick={() => onPr(movedRef)}>
								{t("openMoved", prName(movedRef))}
							</button>
						)}
						<button type="button" className={styles.button} onClick={reload}>
							{t("retry")}
						</button>
					</div>
				</div>
			)}
			{snapshot && reviewProblem !== undefined && (
				<p className={styles.notice} role="alert">
					{t("reviewDenied", reviewProblem)}
				</p>
			)}
			{snapshot && (
				<>
					<nav className={styles.tabs} aria-label={t("views")}>
						{tabs.map((item) => (
							<button type="button" key={item} aria-pressed={tab === item} onClick={() => setTab(item)}>
								{t(item)}
								{item !== "tabOverview" && (
									<span>{item === "tabChecks" ? snapshot.checks.length : snapshot.files.length}</span>
								)}
							</button>
						))}
					</nav>
					{snapshot.warnings.length > 0 && (
						<aside className={styles.notice} aria-label={t("dataWarnings")}>
							<strong>{t("mayBeIncomplete")}</strong>
							<ul>
								{[...new Set(snapshot.warnings.map(text))].map((warning) => (
									<li key={warning}>{warning}</li>
								))}
							</ul>
						</aside>
					)}
					{(busy || notice) && (
						<div
							className={notice?.error ? styles.notice : styles.feedback}
							role={notice?.error ? "alert" : "status"}
						>
							{busy ? t(busy === "chat" ? "sendingToChat" : "posting") : notice?.message}
							{notice?.url && (
								<>
									{" "}
									<a href={notice.url} target="_blank" rel="noopener noreferrer">
										{notice.link ?? `${t("view")} ↗`}
									</a>
								</>
							)}
							{notice?.sent && (
								<button type="button" className={styles.button} onClick={() => ask(notice.sent!)}>
									{t("askForChanges")}
								</button>
							)}
						</div>
					)}
					{moving && (
						<output className={styles.feedback}>
							{t("chooseLineFor", moving.body.split("\n")[0] ?? "")}
							<button type="button" className={styles.subtleButton} onClick={() => setMoving(null)}>
								{t("cancel")}
							</button>
						</output>
					)}
					{publicationUncertain && <p className={styles.notice}>{t("mayBePosted")}</p>}
					{draft && !draftInView && (
						<div className={styles.feedback}>
							<span>{t("draftNote", anchorLabel(t, draft))}</span>
							<button
								type="button"
								className={styles.subtleButton}
								onClick={() => {
									if (draft.path) {
										setChosenFile(draft.path);
										setTab("tabFiles");
									} else setTab("tabOverview");
								}}
							>
								{t("returnToDraft")}
							</button>
						</div>
					)}
					{tab === "tabOverview" && (
						<div className={styles.content}>
							<MergeCard
								pr={pr}
								sha={snapshot.sha}
								disabled={loading || !!loadError}
								readiness={readiness}
								merge={merge}
								onReload={reload}
								onMerged={({ kind }, base) => {
									setNotice({
										message:
											kind === "merged"
												? t("mergedInto", base)
												: kind === "queued"
													? t("queuedInto", base)
													: t("mergePending"),
									});
									reload();
								}}
							/>
							<section className={styles.card} aria-label={t("description")}>
								<h3>{t("description")}</h3>
								<div className={styles.prose}>{snapshot.body.trim() ? snapshot.body : t("noDescription")}</div>
							</section>
							{review && <SentReviews review={review} onAsk={ask} />}
							<section className={styles.stack} aria-label={t("comments")}>
								<div className={styles.row}>
									<h3>
										{t("comments")} <span className={styles.count}>{snapshot.comments.length}</span>
									</h3>
									<button
										type="button"
										className={styles.button}
										disabled={!!busy}
										onClick={() => chooseAnchor(overviewAnchor)}
									>
										{t(draft?.path === null && draft.sha !== snapshot.sha ? "draftOnHead" : "addNote")}
									</button>
								</div>
								{draft?.path === null && composer}
								{snapshot.comments.length === 0 && <p className={styles.empty}>{t("noComments")}</p>}
								{snapshot.comments.map((comment) => (
									<CommentCard key={comment.id} comment={comment} />
								))}
							</section>
						</div>
					)}
					{tab === "tabChecks" && (
						<section className={styles.content} aria-label={t("ciChecks")}>
							<h3>{t("ciChecks")}</h3>
							{snapshot.checks.length === 0 ? (
								<p className={styles.empty}>{t("noChecks")}</p>
							) : (
								<ul className={styles.checks}>
									{snapshot.checks.map((check) => {
										const href = httpsLink(check.url);
										return (
											<li key={JSON.stringify([check.name, check.url, check.status])}>
												{href ? (
													<a href={href} target="_blank" rel="noopener noreferrer">
														{check.name} ↗
													</a>
												) : (
													<span>{check.name}</span>
												)}
												<span className={styles.badge} data-tone={tone(check.status)}>
													{check.status ? t("status", check.status) : t("unknown")}
												</span>
											</li>
										);
									})}
								</ul>
							)}
						</section>
					)}
					{tab === "tabFiles" && (
						<section className={styles.content} aria-label={t("changedFiles")}>
							{fileMissing && (
								<div className={styles.stack}>
									<p className={styles.notice}>{t("draftFileGone")}</p>
									{composer}
								</div>
							)}
							{outdated.length > 0 && (
								<section className={styles.stack} aria-label={t("outdatedPending")}>
									<p className={styles.notice} role="alert">
										{t("outdatedLine", outdated.length)}
									</p>
									{outdated.map(drawDraft)}
								</section>
							)}
							{!selected ? (
								<p className={styles.empty}>{t("noFiles")}</p>
							) : (
								<>
									<div className={styles.fileControls}>
										<label htmlFor={filePicker}>{t("changedFile")}</label>
										<select
											id={filePicker}
											value={selected.path}
											onChange={(event) => setChosenFile(event.target.value)}
										>
											{snapshot.files.map(({ path }) => {
												const pending = (review?.drafts ?? []).filter((each) => each.path === path).length;
												return (
													<option key={path} value={path}>
														{pending > 0 ? t("filePending", path, pending) : path}
													</option>
												);
											})}
										</select>
									</div>
									<div className={styles.fileCard}>
										<div className={styles.fileHeader}>
											<h3>{selected.path}</h3>
											<div className={styles.fileStats}>
												<span className={styles.badge}>{t("status", selected.status)}</span>
												<span className={styles.additions} title={t("additions", selected.additions)}>
													+{number.format(selected.additions)}
												</span>
												<span className={styles.deletions} title={t("deletions", selected.deletions)}>
													−{number.format(selected.deletions)}
												</span>
											</div>
										</div>
										<Diff
											key={selected.path}
											file={selected}
											comments={snapshot.comments.filter((comment) => comment.path === selected.path)}
											anchor={activeFile ? draft : null}
											composer={composer}
											onChoose={chooseAnchor}
											busy={!!busy}
											drafts={(review?.drafts ?? []).filter(
												({ path, sha }) => path === selected.path && sha === snapshot.sha,
											)}
											drawDraft={drawDraft}
										/>
									</div>
								</>
							)}
						</section>
					)}
					{review && (
						<ReviewBar
							review={review}
							sha={snapshot.sha}
							own={own}
							disabled={loading || !!loadError}
							onSent={sentReview}
						/>
					)}
					{review && sheet.isOpen("ask") && (
						<SheetFrame title={t("askTitle")} onClose={sheet.close}>
							<AskSession
								current={review.session}
								onAsk={async (session, name, requestId) => {
									await review.actions.ask({ submission: asking, session, requestId });
									sheet.close();
									setNotice({ message: t("asked", name || t("untitled")) });
								}}
							/>
						</SheetFrame>
					)}
				</>
			)}
		</section>
	);
}
