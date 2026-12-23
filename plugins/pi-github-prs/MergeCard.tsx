// How the PR stands for a merge, and the merge itself behind a confirmation that names exactly what will happen. With
// anything in the way there is no button to press: the reasons are shown instead.
import { SheetFrame, useMessageText, useSheet } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useId, useState } from "react";
import { useCall, useT, wordsOf } from "./calls.ts";
import type { MergeArgs, Merged, MergeMethod, Readiness, Ref } from "./contract.ts";
import styles from "./panel.module.css";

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
	merge: (args: Pick<MergeArgs, "sha" | "base" | "how">) => Promise<Merged>;
	onMerged: (merged: Merged, base: string) => void;
	onReload: () => void;
};

export function MergeCard({ pr, sha, disabled, readiness, merge, onMerged, onReload }: Props) {
	const t = useT();
	const text = useMessageText();
	const sheet = useSheet();
	const [now, setNow] = useState<Readiness>();
	const [error, setError] = useState<string>();
	const [look, setLook] = useState(0);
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
			<button
				type="button"
				className={styles.subtleButton}
				disabled={now === undefined && error === undefined}
				onClick={again}
			>
				{t("checkAgain")}
			</button>
		</div>
	);
	if (error !== undefined)
		return (
			<section className={styles.card} aria-label={t("merge")}>
				{heading}
				<div role="alert" className={styles.notice}>
					{t("standingFailed")} {error}{" "}
					<button type="button" className={styles.button} onClick={again}>
						{t("retry")}
					</button>
				</div>
			</section>
		);
	if (now === undefined)
		return (
			<section className={styles.card} aria-label={t("merge")}>
				{heading}
				<output>{t("standingChecking")}</output>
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
			{stale && (
				<div className={styles.notice} role="alert">
					{t("newHead", now.sha.slice(0, 7), sha.slice(0, 7))}{" "}
					<button type="button" className={styles.button} onClick={onReload}>
						{t("refresh")}
					</button>
				</div>
			)}
			{ready && (
				<div>
					<button
						type="button"
						className={styles.action}
						data-merge-open=""
						disabled={disabled}
						onClick={() => sheet.open("merge")}
					>
						{t(now.queue ? "addToQueue" : "mergeOpen")}
					</button>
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

const CONFLICTS = { none: "none", conflicts: "yes", unknown: "stillChecking" } as const;

function Standing({ now }: { now: Readiness }) {
	const t = useT();
	const { checks, reviews } = now;
	const ran = checks.passed + checks.failed + checks.pending;
	const verdict = [
		reviews.required > 0
			? t("approvalsRequired", reviews.approvals, reviews.required)
			: t("approvalsFree", reviews.approvals),
		...(reviews.changesRequestedBy.length > 0 ? [t("changesBy", reviews.changesRequestedBy.join(", "))] : []),
		...(reviews.unresolvedThreads > 0 ? [t("openConversations", reviews.unresolvedThreads)] : []),
	].join(" · ");
	const rows: [string, string][] = [
		[t("rowChecks"), ran === 0 ? t("noneRan") : t("checksRan", checks.passed, checks.failed, checks.pending)],
		...(checks.required.length > 0
			? ([
					[
						t("rowRequired"),
						checks.required.map(({ name, state }) => `${name}: ${t("status", state)}`).join(" · "),
					],
				] as [string, string][])
			: []),
		[t("rowConflicts"), t(CONFLICTS[now.conflicts])],
		[t("draft"), t(now.draft ? "yes" : "no")],
		[t("rowReviews"), verdict],
		[
			t("mergeQueue"),
			now.queue === null ? t("queueUnused") : now.queue.entered ? t("queueIn") : t("queueUsedBy", now.base),
		],
	];
	return (
		<dl className={styles.standing}>
			{rows.map(([name, value]) => (
				<div key={name}>
					<dt>{name}</dt>
					<dd>{value}</dd>
				</div>
			))}
		</dl>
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
			<dl className={styles.standing}>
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
					<button type="button" className={styles.button} onClick={onRefused}>
						{t("checkStanding")}
					</button>
				</div>
			)}
			<button type="submit" className={styles.action} data-merge-go="" disabled={busy}>
				{busy
					? t("askingGithub")
					: queue === null
						? t("mergeGo", t(METHODS[method]), now.base)
						: t("queueGo", now.base)}
			</button>
		</form>
	);
}
