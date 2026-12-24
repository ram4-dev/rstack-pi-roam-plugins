// How the PR stands for a merge, and the merge itself behind a confirmation that names exactly what will happen. With
// anything in the way there is no button to merge: the reasons are shown instead, and a draft can be marked ready.
import { IconButton } from "@earendil-works/elanor-react";
import { RefreshIcon, SheetFrame, useMessageText, useSheet } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useId, useState } from "react";
import { useCall, useT, wordsOf } from "./calls.ts";
import type { MergeArgs, Merged, MergeMethod, Readiness, Ref } from "./contract.ts";
import styles from "./panel.module.css";
import { Act, StateIcon, type Tone } from "./parts.tsx";

const METHODS = { merge: "methodMerge", squash: "methodSquash", rebase: "methodRebase" } as const satisfies Record<
	MergeMethod,
	string
>;

type Props = {
	pr: Ref;
	/** The commit the panel shows. */
	sha: string;
	disabled: boolean;
	readiness: () => Promise<Readiness>;
	markReady: () => Promise<unknown>;
	merge: (args: Pick<MergeArgs, "sha" | "base" | "how">) => Promise<Merged>;
	onMarkedReady: () => void;
	onMerged: (merged: Merged, base: string) => void;
	onReload: () => void;
};

export function MergeCard({
	pr,
	sha,
	disabled,
	readiness,
	markReady,
	merge,
	onMarkedReady,
	onMerged,
	onReload,
}: Props) {
	const t = useT();
	const text = useMessageText();
	const sheet = useSheet();
	const [now, setNow] = useState<Readiness>();
	const [error, setError] = useState<string>();
	const [look, setLook] = useState(0);
	const marking = useCall();
	// biome-ignore lint/correctness/useExhaustiveDependencies: `look` and `sha` ask again on purpose.
	useEffect(() => {
		let gone = false;
		setError(undefined);
		readiness().then(
			(answer) => {
				if (!gone) setNow(answer);
			},
			(reason) => {
				if (!gone) setError(wordsOf(reason, t("ghFailed")));
			},
		);
		return () => {
			gone = true;
		};
	}, [readiness, sha, look]);
	const again = () => {
		setError(undefined);
		setNow(undefined);
		setLook((count) => count + 1);
	};
	const heading = (
		<div className={styles.row}>
			<h3>{t(now?.queue ? "mergeQueue" : "merge")}</h3>
			<IconButton
				aria-label={t("checkAgain")}
				title={t("checkAgain")}
				disabled={now === undefined && error === undefined}
				onClick={again}
			>
				<RefreshIcon />
			</IconButton>
		</div>
	);
	if (error !== undefined)
		return (
			<section className={styles.card} aria-label={t("merge")}>
				{heading}
				<div role="alert" className={styles.notice}>
					{t("standingFailed")} {error}{" "}
					<Act act="plain" onClick={again}>
						{t("retry")}
					</Act>
				</div>
			</section>
		);
	if (now === undefined)
		return (
			<section className={styles.card} aria-label={t("merge")}>
				{heading}
				<output className={styles.quiet}>{t("standingChecking")}</output>
			</section>
		);
	const stale = now.sha !== sha;
	const ready = now.blockers.length === 0 && !stale;
	return (
		<section className={styles.card} aria-label={t("merge")} data-merge={ready ? "ready" : "blocked"}>
			{heading}
			{now.state === "open" && <Standing now={now} />}
			{now.blockers.length > 0 && (
				<div className={now.state === "open" ? styles.notice : styles.feedback}>
					{now.state === "open" && <strong>{t("cantMerge")}</strong>}
					<ul>
						{now.blockers.map(text).map((why) => (
							<li key={why}>{why}</li>
						))}
					</ul>
				</div>
			)}
			{now.state === "open" && now.draft && (
				<>
					<div className={styles.toolbar}>
						<Act
							act="main"
							data-mark-ready=""
							disabled={disabled || marking.busy}
							onClick={() =>
								void marking.run(async () => {
									await markReady();
									again();
									onMarkedReady();
								})
							}
						>
							{t(marking.busy ? "askingGithub" : "markReady")}
						</Act>
					</div>
					{marking.error && (
						<div role="alert" className={styles.notice}>
							{marking.error}
						</div>
					)}
				</>
			)}
			{stale && (
				<div className={styles.notice} role="alert">
					{t("newHead", now.sha.slice(0, 7), sha.slice(0, 7))}{" "}
					<Act act="plain" onClick={onReload}>
						{t("refresh")}
					</Act>
				</div>
			)}
			{ready && (
				<div className={styles.toolbar}>
					<Act act="go" data-merge-open="" disabled={disabled} onClick={() => sheet.open("merge")}>
						{t(now.queue ? "addToQueue" : "mergeOpen")}
					</Act>
				</div>
			)}
			{sheet.isOpen("merge") && ready && (
				<SheetFrame title={t(now.queue ? "queueQuestion" : "mergeQuestion")} onClose={sheet.close}>
					<Confirm
						pr={pr}
						now={now}
						merge={merge}
						onRefused={() => {
							// Closed, not only hidden: what it asks next is another question, for the person to open.
							sheet.close();
							again();
						}}
						onDone={(merged) => {
							sheet.close();
							again();
							onMerged(merged, now.base);
						}}
					/>
				</SheetFrame>
			)}
		</section>
	);
}

const CONFLICTS = {
	none: ["good", "noConflicts"],
	conflicts: ["bad", "hasConflicts"],
	unknown: ["pending", "stillChecking"],
} as const;

/** What a merge waits for, one line each: only what this pull request has. */
function Standing({ now }: { now: Readiness }) {
	const t = useT();
	const { checks, reviews, queue } = now;
	const ran = checks.passed + checks.failed + checks.pending;
	const short = reviews.approvals < reviews.required;
	const [conflictTone, conflictWords] = CONFLICTS[now.conflicts];
	const lines: { key: string; tone: Tone; words: string }[] = [
		{
			key: "checks",
			tone: ran === 0 ? "neutral" : checks.failed > 0 ? "bad" : checks.pending > 0 ? "pending" : "good",
			words: ran === 0 ? t("noneRan") : t("checksRan", checks.passed, checks.failed, checks.pending),
		},
		...checks.required
			.filter(({ state }) => state !== "passed")
			.map(({ name, state }) => ({
				key: `required ${name}`,
				tone: state === "failed" ? ("bad" as const) : ("pending" as const),
				words: t("requiredCheck", name, state),
			})),
		{
			key: "reviews",
			tone: short ? "pending" : reviews.approvals > 0 ? "good" : "neutral",
			words:
				reviews.required > 0
					? t("approvalsRequired", reviews.approvals, reviews.required)
					: t("approvalsFree", reviews.approvals),
		},
		...(reviews.changesRequestedBy.length > 0
			? [
					{
						key: "changes",
						tone: "bad" as const,
						words: t("changesBy", reviews.changesRequestedBy.join(", ")),
					},
				]
			: []),
		...(reviews.unresolvedThreads > 0
			? [
					{
						key: "threads",
						tone: "pending" as const,
						words: t("openConversations", reviews.unresolvedThreads),
					},
				]
			: []),
		{ key: "conflicts", tone: conflictTone, words: t(conflictWords, now.base) },
		...(queue === null
			? []
			: [
					{
						key: "queue",
						tone: queue.entered ? ("pending" as const) : ("neutral" as const),
						words: queue.entered ? t("queueIn") : t("queueUsedBy", now.base),
					},
				]),
	];
	return (
		<ul className={styles.standing}>
			{lines.map(({ key, tone, words }) => (
				<li key={key}>
					<StateIcon tone={tone} />
					{words}
				</li>
			))}
		</ul>
	);
}

function Confirm({
	pr,
	now,
	merge,
	onRefused,
	onDone,
}: {
	pr: Ref;
	now: Readiness;
	merge: Props["merge"];
	onRefused: () => void;
	onDone: (merged: Merged) => void;
}) {
	const t = useT();
	const text = useMessageText();
	const field = useId();
	const { busy, error, run } = useCall();
	const [method, setMethod] = useState<MergeMethod>(now.methods[0] ?? "merge");
	const queue = now.queue;
	return (
		<form
			className={styles.sheet}
			data-merge-confirm=""
			onSubmit={(event) => {
				event.preventDefault();
				void run(async () => {
					const how = queue === null ? ({ kind: "merge", method } as const) : ({ kind: "queue" } as const);
					onDone(await merge({ sha: now.sha, base: now.base, how }));
				});
			}}
		>
			<dl className={styles.facts}>
				{(
					[
						[t("repository"), `${pr.owner}/${pr.repo}`],
						[t("prEyebrow"), `#${pr.number} · ${now.title}`],
						[t("rowInto"), now.base],
						[t("commit"), now.sha.slice(0, 12)],
						...(queue === null
							? []
							: [
									[
										t("method"),
										queue.method === null ? t("queueSets") : t("queueMethod", t(METHODS[queue.method])),
									],
								]),
					] as [string, string][]
				).map(([name, value]) => (
					<div key={name}>
						<dt>{name}</dt>
						<dd>{value}</dd>
					</div>
				))}
			</dl>
			{queue === null && (
				<fieldset className={styles.verdict}>
					<legend>{t("method")}</legend>
					{now.methods.map((each) => (
						<label key={each}>
							<input
								type="radio"
								name={`${field}-method`}
								value={each}
								checked={method === each}
								onChange={() => setMethod(each)}
							/>
							<strong>{t(METHODS[each])}</strong>
						</label>
					))}
				</fieldset>
			)}
			{queue !== null && <p>{t("queueLater")}</p>}
			{now.notes.length > 0 && (
				<div className={styles.notice}>
					<ul>
						{now.notes.map(text).map((note) => (
							<li key={note}>{note}</li>
						))}
					</ul>
				</div>
			)}
			<small>{t("mergeSafe")}</small>
			{error && (
				<div role="alert" className={styles.notice}>
					{error}{" "}
					<Act act="plain" onClick={onRefused}>
						{t("checkStanding")}
					</Act>
				</div>
			)}
			<Act type="submit" act="go" data-merge-go="" disabled={busy}>
				{busy
					? t("askingGithub")
					: queue === null
						? t("mergeGo", t(METHODS[method]), now.base)
						: t("queueGo", now.base)}
			</Act>
		</form>
	);
}
