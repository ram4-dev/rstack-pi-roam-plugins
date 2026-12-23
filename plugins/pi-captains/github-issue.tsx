// An issue of GitHub in the panel: read as it opens, the last copy shown meanwhile and when GitHub can't be read, with
// the time it is from. Its texts are anyone's: drawn as Markdown with no HTML of their own, their pictures as links.

import { Button, Chip, Link, Stack, Text } from "@earendil-works/elanor-react";
import { ErrorLine, OpenInNewIcon, RefreshIcon, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useState } from "react";
import styles from "./captains.module.css";
import type { Book } from "./contract.ts";
import { type IssueReading, parseRef, sameRepo, statusOf } from "./github-contract.ts";
import { IssueWork, Prose, Section } from "./issue-parts.tsx";
import type { LogbookHeld } from "./logbook-panel.tsx";
import { messages } from "./messages.ts";

const PULL = { draft: "pullDraft", open: "pullOpen", merged: "pullMerged", closed: "pullClosed" } as const;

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
	return (
		<Stack align="stretch" gap="small">
			<h2 className={styles.issueTitle}>
				{issue === undefined ? refTo : issue.title.trim() === "" ? t("noTitle") : issue.title}
			</h2>
			{problem === undefined ? null : (
				<output className={styles.problem} data-captain-problem={problem.kind}>
					{t("githubProblem", problem.kind)}{" "}
					{issue === undefined || at === undefined ? t("nothingKnown") : t("lastKnown", at)}
				</output>
			)}
			<ErrorLine text={action.error} />
			<div className={styles.chips}>
				{issue === undefined ? null : (
					<Chip.Root data-captain-issue-status={statusOf(issue.open, issue.labels)} variant="soft">
						<Chip.Label>{t(statusOf(issue.open, issue.labels))}</Chip.Label>
					</Chip.Root>
				)}
				<Chip.Root variant="outline">
					<Chip.Label>{t(visibility)}</Chip.Label>
				</Chip.Root>
				{issue?.labels.map((label) => (
					<Chip.Root key={label} variant="outline">
						<Chip.Label>{label}</Chip.Label>
					</Chip.Root>
				))}
			</div>
			{issue === undefined ? null : (
				<Text className={styles.muted}>{t("by", issue.author, detail?.createdAt || issue.updatedAt)}</Text>
			)}
			<div className={styles.chips}>
				<Link href={address} rel="noreferrer noopener" target="_blank">
					{t("openInGithub")} <OpenInNewIcon />
				</Link>
				<Button
					data-captain-issue-refresh=""
					density="compact"
					hierarchy="tertiary"
					onClick={() => setAsked((times) => times + 1)}
					pending={action.pending}
				>
					<RefreshIcon /> {t("refresh")}
				</Button>
			</div>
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
					<Section title={t("description")}>
						{detail.body.trim() === "" ? (
							<Text className={styles.muted}>{t("noDescription")}</Text>
						) : (
							<Prose text={detail.body} />
						)}
					</Section>
					<Section title={t("blockedBy")}>
						<Refs
							empty={t("notBlocked")}
							rows={detail.blockedBy.map((each) => ({ ...each, state: t(each.open ? "pending" : "solved") }))}
						/>
					</Section>
					<Section title={t("pulls")}>
						<Refs
							empty={t("noPulls")}
							rows={detail.pulls.map((each) => ({ ...each, state: t(PULL[each.state]) }))}
						/>
					</Section>
					<Section title={t("comments", detail.commentCount)}>
						{detail.commentCount > detail.comments.length ? (
							<Text className={styles.muted}>
								{t("olderComments", detail.commentCount - detail.comments.length)}
							</Text>
						) : null}
						{detail.commentCount === 0 ? <Text className={styles.muted}>{t("noComments")}</Text> : null}
						<ul className={styles.comments}>
							{detail.comments.map((comment) => (
								<li key={`${comment.at} ${comment.author}`}>
									<Text className={styles.muted}>{t("by", comment.author, comment.at)}</Text>
									<Prose text={comment.body} />
								</li>
							))}
						</ul>
					</Section>
					<Text className={styles.muted}>{t("readAt", detail.at)}</Text>
				</>
			)}
		</Stack>
	);
}

function Refs({
	rows,
	empty,
}: {
	readonly rows: readonly {
		readonly ref: string;
		readonly title: string;
		readonly url: string;
		readonly state: string;
	}[];
	readonly empty: ReactNode;
}) {
	if (rows.length === 0) return <Text className={styles.muted}>{empty}</Text>;
	return (
		<ul className={styles.refs}>
			{rows.map(({ ref, title, url, state }) => (
				<li key={ref}>
					{url === "" ? (
						`${ref} ${title}`
					) : (
						<Link href={url} rel="noreferrer noopener" target="_blank">
							{`${ref} ${title}`}
						</Link>
					)}
					<span className={styles.muted}>{` · ${state}`}</span>
				</li>
			))}
		</ul>
	);
}
