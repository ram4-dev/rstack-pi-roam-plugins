// One issue, in the panel beside the captain's chat or over the whole screen: all that is known of it, and in words
// what is not, so it is never blank.

import { Button, IconButton, Stack, Text } from "@earendil-works/elanor-react";
import { ArrowBackIcon, CompressIcon, OpenInFullIcon, useMessages, useSheet } from "@earendil-works/pi-roam/v1/web";
import { createContext, type ReactNode, useEffect, useRef, useState } from "react";
import styles from "./captains.module.css";
import type { Issue } from "./contract.ts";
import { parseRef } from "./github-contract.ts";
import { GithubIssue } from "./github-issue.tsx";
import { IssueWork, Prose, Section } from "./issue-parts.tsx";
import { StatusWord } from "./issue-status.tsx";
import type { LogbookHeld } from "./logbook-panel.tsx";
import { messages } from "./messages.ts";
import { PublishSheet } from "./repos-sheet.tsx";

/** How an open issue is left, and made as big as the screen; no `onFull` where it has that room already. */
export type IssueFrame = {
	readonly full: boolean;
	readonly onBack: () => void;
	readonly onFull?: ((full: boolean) => void) | undefined;
};

/** The place in the bar for what is done with an issue: `null` until it is drawn. */
export const IssueActs = createContext<HTMLElement | null>(null);

/** Issue `id`: a number of the logbook's own, or `owner/name#number`. */
export function IssueDetail({
	id,
	held,
	frame,
	open,
	entered,
}: {
	readonly id: string;
	readonly held: LogbookHeld;
	readonly frame: IssueFrame;
	readonly open: (issue: string) => void;
	/** Whether the person came to it from the panel, whose row had the focus. */
	readonly entered: boolean;
}) {
	const { t } = useMessages(messages);
	const { book, tracker } = held.data;
	const issue = book.issues.find((each) => String(each.id) === id);
	// One that went to GitHub is shown there also at its old number.
	const ref = parseRef(id) === undefined ? tracker.moved.find((each) => String(each.id) === id)?.ref : id;
	return (
		<IssueShell entered={entered} frame={frame} id={id} label={ref ?? `#${id}`}>
			{ref !== undefined ? (
				<GithubIssue book={book} held={held} key={ref} refTo={ref} />
			) : issue === undefined ? (
				<Text className={styles.muted}>{t("issueGone")}</Text>
			) : (
				<LocalIssue held={held} issue={issue} open={open} />
			)}
		</IssueShell>
	);
}

/** The bar with the ways out, and the issue below it. */
function IssueShell({
	id,
	label,
	frame: { full, onBack, onFull },
	entered,
	children,
}: {
	readonly id: string;
	readonly label: string;
	readonly frame: IssueFrame;
	readonly entered: boolean;
	readonly children: ReactNode;
}) {
	const { t } = useMessages(messages);
	const back = useRef<HTMLButtonElement>(null);
	// Where the issue below puts its own acts, once it is known what it is.
	const [acts, setActs] = useState<HTMLElement | null>(null);
	// The row that opened it is gone: the keyboard goes on from here.
	// biome-ignore lint/correctness/useExhaustiveDependencies: as it opens, once.
	useEffect(() => {
		if (entered) back.current?.focus({ preventScroll: true });
	}, []);
	const size = t(full ? "exitFull" : "openFull");
	return (
		<section aria-label={t("issue", label)} className={styles.issue} data-captain-issue={id}>
			<div className={styles.issueBar}>
				<IconButton
					aria-label={t("backToIssues")}
					data-captain-issue-back=""
					hierarchy="tertiary"
					onClick={onBack}
					ref={back}
					title={t("backToIssues")}
				>
					<ArrowBackIcon />
				</IconButton>
				<span className={styles.number} data-not-a-pr="">
					{label}
				</span>
				<span className={styles.issueActs} data-captain-issue-acts="" ref={setActs} />
				{onFull === undefined ? null : (
					<IconButton
						aria-label={size}
						data-captain-issue-full={full ? "on" : "off"}
						hierarchy="tertiary"
						onClick={() => onFull(!full)}
						title={size}
					>
						{full ? <CompressIcon /> : <OpenInFullIcon />}
					</IconButton>
				)}
			</div>
			<IssueActs.Provider value={acts}>
				<div className={styles.issueBody}>{children}</div>
			</IssueActs.Provider>
		</section>
	);
}

function LocalIssue({
	issue,
	held,
	open,
}: {
	readonly issue: Issue;
	readonly held: LogbookHeld;
	readonly open: (issue: string) => void;
}) {
	const { t } = useMessages(messages);
	const { book, tracker } = held.data;
	const sheet = useSheet();
	const edit = held.can.edit;
	const text = tracker.texts.find((each) => each.id === issue.id)?.text ?? "";
	return (
		<Stack align="stretch" gap="small">
			<div className={styles.facts}>
				<StatusWord status={issue.status} />
				<span data-captain-issue-local="" title={t("localHint")}>
					{t("local")}
				</span>
			</div>
			<h2 className={styles.issueTitle}>{issue.title.trim() === "" ? t("noTitle") : issue.title}</h2>
			<IssueWork book={book} session={issue.session} />
			{text.trim() === "" ? null : (
				<Section title={t("description")}>
					<Prose text={text} />
				</Section>
			)}
			{edit === undefined || tracker.repos.length === 0 || issue.status === "done" ? null : (
				<div>
					<Button data-captain-publish-open="" hierarchy="secondary" onClick={() => sheet.open("publish")}>
						{t("publish")}
					</Button>
				</div>
			)}
			{edit !== undefined && sheet.isOpen("publish") ? (
				<PublishSheet
					description={text}
					edit={edit}
					issue={issue}
					onClose={sheet.close}
					onMoved={open}
					repos={tracker.repos}
				/>
			) : null}
		</Stack>
	);
}
