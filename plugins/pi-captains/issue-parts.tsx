// What every open issue shows, wherever it lives: its session, its last report, and texts people or agents wrote.

import { imageLinks, Markdown } from "@earendil-works/elanor-markdown/react";
import { Button, Text } from "@earendil-works/elanor-react";
import type { EpochMs, SessionId } from "@earendil-works/pi-roam/v1";
import { ErrorLine, useLinks, useMessages, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { markOf, reasonOf, SessionMark, TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import type { ReactNode } from "react";
import styles from "./captains.module.css";
import type { Book } from "./contract.ts";
import { messages } from "./messages.ts";

const SESSION = ["info", "activity"] as const;

/** A task's box shows what the text says: ticking it here would change nothing where the text lives. */
const TASKS = { ticked: new Map<number, boolean>(), onChange: () => {} };

export function Section({ title, children }: { readonly title: ReactNode; readonly children: ReactNode }) {
	return (
		<section>
			<h3 className={styles.issueHeading}>{title}</h3>
			{children}
		</section>
	);
}

/** The crew session on an issue and the last it reported, as one thing: who works on it and where it is. */
export function IssueWork({ session, book }: { readonly session: SessionId | null; readonly book: Book }) {
	const { t } = useMessages(messages);
	if (session === null) return <Text className={styles.muted}>{t("noSession")}</Text>;
	const report = book.reports.findLast((each) => each.session === session);
	return (
		<section aria-label={t("workedBy")} className={styles.card}>
			<WorkingSession session={session} />
			{report === undefined ? (
				<Text className={styles.muted}>{t("noReport")}</Text>
			) : (
				<>
					{report.outcome === "answered" ? null : (
						<p className={styles.outcome} data-tone={report.outcome === "failed" ? "negative" : "warning"}>
							{t(report.outcome === "failed" ? "failed" : "stopped")}
						</p>
					)}
					{report.text.trim() === "" ? null : <Prose text={report.text} />}
					<p className={styles.rowMeta}>
						{t("lastReport")} · <TimeAgo at={report.at as EpochMs} />
					</p>
				</>
			)}
		</section>
	);
}

/** Text of an agent or of anyone: no HTML of its own runs, and pictures show as links, so nothing is fetched. */
export function Prose({ text }: { readonly text: string }) {
	return (
		<div className={styles.prose}>
			<Markdown components={imageLinks} tasks={TASKS} text={text} />
		</div>
	);
}

/** The session, with the way into it, or why there is none: a released one is in the archive. */
function WorkingSession({ session }: { readonly session: SessionId }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const hold = useWorkspace(session, SESSION);
	if (hold.kind === "loading") return <Text className={styles.muted}>{t("loading")}</Text>;
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (hold.kind === "unavailable")
		return (
			<Text className={styles.muted} data-captain-issue-session="released">
				{t("sessionReleased")}
			</Text>
		);
	const { info, activity } = hold.held.data;
	const row = { attention: activity.attention, summary: activity.summary, marks: {} };
	const status = markOf(row);
	return (
		<div className={styles.cardHead} data-captain-issue-session="live">
			{status === "idle" ? null : <SessionMark reason={reasonOf(row)} status={status} />}
			<strong className={styles.cut}>{info.name}</strong>
			<Button
				className={styles.toEnd}
				density="compact"
				hierarchy="secondary"
				nativeButton={false}
				render={<a href={links.href({ kind: "workspace", workspace: session })}>{t("openSession")}</a>}
			/>
		</div>
	);
}
