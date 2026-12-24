// The parts of writing a review: a pending comment, the bar that counts them and the sheet that sends them together.
import { type PersonId, type SessionId, uuidv7 } from "@earendil-works/pi-roam/v1";
import { SheetFrame, useSheet } from "@earendil-works/pi-roam/v1/web";
import { useId, useState } from "react";
import { type Texts, useCall, useT } from "./calls.ts";
import type { Draft, ReviewEvent, Submission, Submitted } from "./contract.ts";
import type { Range } from "./diff.ts";
import styles from "./panel.module.css";
import { Act, ActLink, Prose } from "./parts.tsx";

/** What the panel does with the review: the server's `PrReview`, each call rejecting with words for the person. */
export type ReviewActions = {
	readonly add: (args: { range: Range; sha: string; body: string }) => Promise<unknown>;
	readonly edit: (args: { draft: string; body?: string; to?: { range: Range; sha: string } }) => Promise<unknown>;
	readonly remove: (draft: string) => Promise<unknown>;
	readonly moveUp: (sha: string) => Promise<{ moved: number; left: number }>;
	readonly submit: (args: {
		requestId: string;
		sha: string;
		drafts: string[];
		event: ReviewEvent;
		body: string;
	}) => Promise<Submitted>;
	readonly check: (submission: string) => Promise<{ arrived: boolean; url: string }>;
	readonly ask: (args: { submission: string; session: SessionId; requestId: string }) => Promise<unknown>;
};

export type Review = {
	readonly me: PersonId;
	/** The session the panel is beside; none where it is beside none. */
	readonly session: SessionId | undefined;
	readonly drafts: readonly Draft[];
	readonly submissions: readonly Submission[];
	/** The review's summary while it is written: this device keeps it. */
	readonly summary: string;
	readonly setSummary: (summary: string) => void;
	readonly actions: ReviewActions;
};

export const isMine = (review: Review, { who }: Draft | Submission) =>
	who.kind === "person" && who.person === review.me;

/** Where a comment is, as people read it: its file, its lines and which side of the diff. */
export function rangeLabel(t: Texts, { path, side, startLine, line }: Range) {
	return t("place", path, startLine === line ? String(line) : `${startLine}–${line}`, side);
}

/** Who wrote it, in the reader's eyes. */
export function writerLabel(t: Texts, review: Review, row: Draft | Submission) {
	if (isMine(review, row)) return t("you");
	return row.who.kind === "agent" ? t("agentNamed", row.who.name) : row.who.name;
}

/** A pending comment: whose it is, where, and what its writer can do with it. */
export function DraftCard({
	draft,
	review,
	sha,
	onMove,
}: {
	draft: Draft;
	review: Review;
	sha: string;
	/** Starts choosing another line for it. */
	onMove: (draft: Draft) => void;
}) {
	const t = useT();
	const field = useId();
	const { busy, error, run } = useCall();
	const [text, setText] = useState<string>();
	const mine = isMine(review, draft);
	const outdated = draft.sha !== sha;
	const taken = draft.submission !== "";
	return (
		<article className={styles.comment} data-pending={mine ? "mine" : "agent"} data-draft={draft.draft}>
			<div className={styles.commentByline}>
				<span className={styles.state} data-tone={mine ? "pending" : "accent"}>
					{t(taken ? "beingSent" : "pending")}
				</span>
				<strong>{writerLabel(t, review, draft)}</strong>
				<span className={styles.location}>{rangeLabel(t, draft)}</span>
				{outdated && (
					<span className={styles.state} data-tone="bad">
						{t("outdated")}
					</span>
				)}
			</div>
			{outdated && (
				<>
					<small>{t("writtenOn", draft.sha.slice(0, 7))}</small>
					<pre className={styles.quote}>{draft.quote.join("\n")}</pre>
				</>
			)}
			{text === undefined ? (
				<Prose text={draft.body} />
			) : (
				<form
					className={styles.form}
					onSubmit={(event) => {
						event.preventDefault();
						void run(async () => {
							await review.actions.edit({ draft: draft.draft, body: text });
							setText(undefined);
						});
					}}
				>
					<label htmlFor={field}>{t("editComment")}</label>
					{/* biome-ignore lint/a11y/noAutofocus: the person just pressed Edit. */}
					<textarea id={field} rows={3} value={text} autoFocus onChange={(event) => setText(event.target.value)} />
					<div className={styles.toolbar}>
						<Act type="submit" act="main" disabled={busy || !text.trim()}>
							{t("save")}
						</Act>
						<Act act="quiet" onClick={() => setText(undefined)}>
							{t("cancel")}
						</Act>
					</div>
				</form>
			)}
			{error && (
				<p role="alert" className={styles.notice}>
					{error}
				</p>
			)}
			{!taken && text === undefined && (
				<div className={styles.toolbar}>
					{mine && (
						<Act act="quiet" density="compact" disabled={busy} onClick={() => setText(draft.body)}>
							{t("edit")}
						</Act>
					)}
					{mine && outdated && (
						<Act act="plain" density="compact" disabled={busy} onClick={() => onMove(draft)}>
							{t("chooseItsLine")}
						</Act>
					)}
					<Act
						act="drop"
						density="compact"
						disabled={busy}
						onClick={() => void run(() => review.actions.remove(draft.draft))}
					>
						{t(mine ? "delete" : "discard")}
					</Act>
				</div>
			)}
		</article>
	);
}

/** The button that sends it says what it does by its color too. */
const SENDS = { COMMENT: "main", REQUEST_CHANGES: "stop", APPROVE: "go" } as const satisfies Record<
	ReviewEvent,
	string
>;

const EVENTS = [
	{ event: "COMMENT", label: "eventComment", line: "eventCommentLine" },
	{ event: "REQUEST_CHANGES", label: "eventChanges", line: "eventChangesLine" },
	{ event: "APPROVE", label: "eventApprove", line: "eventApproveLine" },
] as const satisfies { event: ReviewEvent; label: string; line: string }[];

/** A review GitHub may or may not have: someone has to look. */
export const isLost = ({ state }: Submission) => state === "uncertain";

/** The count of pending comments, and the sheet that sends them. */
export function ReviewBar({
	review,
	sha,
	own,
	docked,
	disabled,
	onSent,
}: {
	review: Review;
	sha: string;
	/** Whether the PR is the GitHub account's own: it takes only comments then. */
	own: boolean;
	/** Whether it stays in sight at the panel's foot; else it is a line where it is put. */
	docked: boolean;
	disabled: boolean;
	onSent: (sent: Submitted) => void;
}) {
	const t = useT();
	const sheet = useSheet();
	const { busy, error, run } = useCall();
	const [checked, setChecked] = useState("");
	const mine = review.drafts.filter((draft) => isMine(review, draft));
	const outdated = mine.filter((draft) => draft.sha !== sha).length;
	const others = review.drafts.length - mine.length;
	const lost = review.submissions.find((row) => isMine(review, row) && isLost(row));
	return (
		<section className={docked ? styles.reviewBar : styles.reviewLine} aria-label={t("yourReview")}>
			<output data-pending-count={mine.length}>
				<strong>{t("pendingCount", mine.length)}</strong>
				{outdated > 0 && ` · ${t("outdatedCount", outdated)}`}
				{others > 0 && ` · ${t("fromAgents", others)}`}
			</output>
			<Act act={mine.length > 0 ? "main" : "plain"} disabled={disabled} onClick={() => sheet.open("finish")}>
				{t("finishReview")}
			</Act>
			{lost && (
				<div className={styles.notice} role="alert">
					{t("reviewLost")}{" "}
					<Act
						act="plain"
						disabled={busy}
						onClick={() =>
							void run(async () => {
								const { arrived, url } = await review.actions.check(lost.submission);
								if (arrived) onSent({ submission: lost.submission, url, sent: lost.count });
								else setChecked(t("notArrived"));
							})
						}
					>
						{t(busy ? "checking" : "checkOnGithub")}
					</Act>
				</div>
			)}
			{(error || checked) && !(lost && !error) && <output className={styles.feedback}>{error ?? checked}</output>}
			{sheet.isOpen("finish") && (
				<SheetFrame title={t("finishTitle")} onClose={sheet.close}>
					<FinishReview
						review={review}
						sha={sha}
						own={own}
						onSent={(sent) => {
							sheet.close();
							setChecked("");
							onSent(sent);
						}}
					/>
				</SheetFrame>
			)}
		</section>
	);
}

function FinishReview({
	review,
	sha,
	own,
	onSent,
}: {
	review: Review;
	sha: string;
	own: boolean;
	onSent: (sent: Submitted) => void;
}) {
	const t = useT();
	const field = useId();
	const { busy, error, run } = useCall();
	const [event, setEvent] = useState<ReviewEvent>("COMMENT");
	const [moved, setMoved] = useState("");
	// One id per opening: the same press sent twice is one review.
	const [requestId] = useState(() => uuidv7());
	const mine = review.drafts.filter((draft) => isMine(review, draft));
	const ready = mine.filter((draft) => draft.sha === sha);
	const outdated = mine.length - ready.length;
	const empty = ready.length === 0 && review.summary.trim() === "" && event !== "APPROVE";
	return (
		<form
			className={styles.sheet}
			data-finish-review=""
			onSubmit={(submitted) => {
				submitted.preventDefault();
				void run(async () => {
					const sent = await review.actions.submit({
						requestId,
						sha,
						drafts: ready.map(({ draft }) => draft),
						event,
						body: review.summary,
					});
					review.setSummary("");
					onSent(sent);
				});
			}}
		>
			{outdated > 0 && (
				<div className={styles.notice} role="alert">
					{t("earlierCommit", outdated)}{" "}
					<Act
						act="plain"
						disabled={busy}
						onClick={() =>
							void run(async () => {
								const { moved, left } = await review.actions.moveUp(sha);
								setMoved(t("movedUp", moved, left));
							})
						}
					>
						{t("moveSame")}
					</Act>
				</div>
			)}
			{moved && <output className={styles.feedback}>{moved}</output>}
			<div>
				<strong>{t("toSend", ready.length)}</strong>
				<ul className={styles.toSend}>
					{ready.map((draft) => (
						<li key={draft.draft}>
							<span className={styles.location}>{rangeLabel(t, draft)}</span> {draft.body.split("\n")[0]}
						</li>
					))}
				</ul>
			</div>
			<label htmlFor={field}>{t("summaryLabel")}</label>
			<textarea
				id={field}
				rows={4}
				maxLength={60_000}
				value={review.summary}
				onChange={(change) => review.setSummary(change.target.value)}
			/>
			<fieldset className={styles.verdict}>
				<legend>{t("sendAs")}</legend>
				{EVENTS.filter((each) => !own || each.event === "COMMENT").map((each) => (
					<label key={each.event}>
						<input
							type="radio"
							name={`${field}-event`}
							value={each.event}
							checked={event === each.event}
							onChange={() => setEvent(each.event)}
						/>
						<span>
							<strong>{t(each.label)}</strong>
							<small>{t(each.line)}</small>
						</span>
					</label>
				))}
				{own && <small>{t("ownPr")}</small>}
			</fieldset>
			{error && (
				<p role="alert" className={styles.notice}>
					{error}
				</p>
			)}
			<Act type="submit" act={SENDS[event]} data-send-review="" disabled={busy || empty}>
				{busy ? t("sending") : t("sendReview", ready.length)}
			</Act>
		</form>
	);
}

/** The reviews sent from this Pi, each to hand to a session. */
export function SentReviews({ review, onAsk }: { review: Review; onAsk: (submission: string) => void }) {
	const t = useT();
	const sent = review.submissions.filter(({ state }) => state === "sent").reverse();
	if (sent.length === 0) return null;
	return (
		<section className={styles.stack} aria-label={t("sentReviews")}>
			<h3>{t("sentReviews")}</h3>
			<ul className={styles.sent}>
				{sent.map((row) => (
					<li key={row.submission}>
						<span>
							<strong>{writerLabel(t, review, row)}</strong>{" "}
							{t("didReview", row.event, row.sha.slice(0, 7), row.count)}
						</span>
						<span className={styles.toolbar}>
							<ActLink act="quiet" href={row.url}>
								{t("view")}
							</ActLink>
							<Act act="plain" onClick={() => onAsk(row.submission)}>
								{t("askForChanges")}
							</Act>
						</span>
					</li>
				))}
			</ul>
		</section>
	);
}
