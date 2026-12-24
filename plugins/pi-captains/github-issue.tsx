// An issue of GitHub in the panel: read as it opens, the last copy shown meanwhile and when GitHub can't be read, with
// the time it is from. Its texts are anyone's: drawn as Markdown with no HTML of their own, their pictures as links.

import { Chip, IconButton, Stack, Text } from "@earendil-works/elanor-react";
import {
	createPortal,
	ErrorLine,
	OpenInNewIcon,
	RefreshIcon,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useContext, useEffect, useState } from "react";
import styles from "./captains.module.css";
import type { Book } from "./contract.ts";
import { type IssueReading, parseRef, sameRepo, statusOf } from "./github-contract.ts";
import { IssueActs } from "./issue-detail.tsx";
import { IssueWork, Prose, Section } from "./issue-parts.tsx";
import { StatusWord, type Tone } from "./issue-status.tsx";
import type { LogbookHeld } from "./logbook-panel.tsx";
import { messages } from "./messages.ts";

const PULL = {
	draft: { word: "pullDraft", tone: "neutral" },
	open: { word: "pullOpen", tone: "positive" },
	merged: { word: "pullMerged", tone: "information" },
	closed: { word: "pullClosed", tone: "negative" },
} as const;

export function GithubIssue({
	refTo,
	held,
	book,
}: {
	readonly refTo: string;
	readonly held: LogbookHeld;
	readonly book: Book;
}) {
	const { t } = useMessages(messages);
	const acts = useContext(IssueActs);
	const { tracker } = held.data;
	const show = held.can.read;
	const action = useAction(show);
	const [reading, setReading] = useState<IssueReading>();
	const [asked, setAsked] = useState(0);
	const { overlap } = action;
	useEffect(() => {
		if (show === undefined) return;
		let gone = false;
		overlap((ctx) => show.showIssue({ ref: refTo, force: asked > 0 }, ctx)).then((read) => {
			if (!gone && read.kind === "done") setReading(read.value);
		});
		return () => {
			gone = true;
		};
	}, [show, refTo, asked, overlap]);
	const { repo, number } = parseRef(refTo)!;
	const copy = tracker.repos.find((each) => sameRepo(each.repo, repo));
	const detail = reading?.detail ?? undefined;
	const issue = detail?.issue ?? copy?.issues.find((each) => each.number === number);
	const problem = reading?.problem ?? undefined;
	const at = detail?.at ?? copy?.at ?? undefined;
	const visibility = detail?.visibility ?? copy?.visibility ?? "unknown";
	const address = issue?.url || `https://github.com/${repo}/issues/${number}`;
	const session = tracker.work.find((each) => each.ref === refTo)?.session ?? null;
	const status = issue === undefined ? undefined : statusOf(issue.open, issue.labels);
	const blockers = detail?.blockedBy.filter((each) => each.open) ?? [];
	return (
		<Stack align="stretch" gap="small">
			{acts === null
				? null
				: createPortal(
						<>
							<IconButton
								aria-label={t("refresh")}
								data-captain-issue-refresh=""
								disabled={action.pending}
								onClick={() => setAsked((times) => times + 1)}
								title={t("refresh")}
							>
								<RefreshIcon />
							</IconButton>
							<IconButton
								aria-label={t("openInGithub")}
								nativeButton={false}
								render={
									<a href={address} rel="noreferrer noopener" target="_blank">
										<OpenInNewIcon />
									</a>
								}
								title={t("openInGithub")}
							/>
						</>,
						acts,
					)}
			<div className={styles.facts}>
				{status === undefined ? null : <StatusWord status={status} />}
				<span>{t(visibility)}</span>
				{issue?.labels
					.filter((label) => !label.startsWith("agent:"))
					.map((label) => (
						<Chip.Root density="compact" key={label} variant="outline">
							<Chip.Label>{label}</Chip.Label>
						</Chip.Root>
					))}
			</div>
			<h2 className={styles.issueTitle}>
				{issue === undefined ? refTo : issue.title.trim() === "" ? t("noTitle") : issue.title}
			</h2>
			{issue === undefined ? null : (
				<p className={styles.rowMeta}>{t("by", issue.author, detail?.createdAt || issue.updatedAt)}</p>
			)}
			{problem === undefined ? null : (
				<output className={styles.callout} data-captain-problem={problem.kind} data-tone="warning">
					{t("githubProblem", problem.kind)}{" "}
					{issue === undefined || at === undefined ? t("nothingKnown") : t("lastKnown", at)}
				</output>
			)}
			<ErrorLine text={action.error} />
			{blockers.length === 0 ? null : (
				<section aria-label={t("blockedBy")} className={styles.callout} data-tone="warning">
					<strong>{t("blockedBy")}</strong>
					<Refs rows={blockers.map((each) => ({ ...each, tone: "neutral", state: undefined }))} />
				</section>
			)}
			<IssueWork book={book} session={session} />
			{detail === undefined ? (
				// Loading, or never read: said, not left blank.
				reading === undefined && action.error === undefined ? (
					<Text className={styles.muted} role="status">
						{t("loading")}
					</Text>
				) : null
			) : (
				<>
					{detail.pulls.length === 0 ? null : (
						<Section title={t("pulls")}>
							<Refs
								rows={detail.pulls.map((each) => ({
									...each,
									tone: PULL[each.state].tone,
									state: t(PULL[each.state].word),
								}))}
							/>
						</Section>
					)}
					{detail.body.trim() === "" ? null : (
						<Section title={t("description")}>
							<Prose text={detail.body} />
						</Section>
					)}
					{detail.commentCount === 0 ? null : (
						<Section title={t("comments", detail.commentCount)}>
							{detail.commentCount > detail.comments.length ? (
								<Text className={styles.muted}>
									{t("olderComments", detail.commentCount - detail.comments.length)}
								</Text>
							) : null}
							<ul className={styles.comments}>
								{detail.comments.map((comment) => (
									<li key={`${comment.at} ${comment.author}`}>
										<p className={styles.rowMeta}>{t("by", comment.author, comment.at)}</p>
										<Prose text={comment.body} />
									</li>
								))}
							</ul>
						</Section>
					)}
					<p className={styles.rowMeta}>{t("readAt", detail.at)}</p>
				</>
			)}
		</Stack>
	);
}

/** Issues or pull requests, each a link with its state in its color. */
function Refs({
	rows,
}: {
	readonly rows: readonly {
		readonly ref: string;
		readonly title: string;
		readonly url: string;
		readonly tone: Tone;
		readonly state: string | undefined;
	}[];
}) {
	return (
		<ul className={styles.refs}>
			{rows.map(({ ref, title, url, tone, state }) => {
				const words = (
					<>
						<span className={styles.number}>{ref.slice(ref.indexOf("/") + 1)}</span> {title}
					</>
				);
				return (
					<li key={ref}>
						{url === "" ? (
							<span>{words}</span>
						) : (
							<a href={url} rel="noreferrer noopener" target="_blank">
								{words}
							</a>
						)}
						{state === undefined ? null : (
							<span className={styles.status} data-tone={tone}>
								{state}
							</span>
						)}
					</li>
				);
			})}
		</ul>
	);
}
