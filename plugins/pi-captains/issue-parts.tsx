// What every open issue shows, wherever it lives: its session, its last report, and texts people or agents wrote.

import { imageLinks, Markdown } from "@earendil-works/elanor-markdown/react";
import { Link, Stack, Text } from "@earendil-works/elanor-react";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import { ErrorLine, useLinks, useMessages, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { markOf, reasonOf, SessionMark } from "@earendil-works/pi-roam/v1/web/sessions";
import type { ReactNode } from "react";
import styles from "./captains.module.css";
import type { Book } from "./contract.ts";
import { messages } from "./messages.ts";

const SESSION = ["info", "activity"] as const;

/** A task's box shows what the text says: ticking it here would change nothing where the text lives. */
const TASKS = { ticked: new Map<number, boolean>(), onChange: () => {} };

export function Section({ title, children }: { readonly title: ReactNode; readonly children: ReactNode }) {
	return (
		<div>
			<h3 className={styles.issueHeading}>{title}</h3>
			{children}
		</div>
	);
}

/** The crew session on an issue and the last it reported. */
export function IssueWork({ session, book }: { readonly session: SessionId | null; readonly book: Book }) {
	const { t } = useMessages(messages);
	const report = session === null ? undefined : book.reports.findLast((each) => each.session === session);
	return (
		<>
			<Section title={t("workedBy")}>
				{session === null ? (
					<Text className={styles.muted}>{t("noSession")}</Text>
				) : (
					<WorkingSession session={session} />
				)}
			</Section>
			<Section title={t("lastReport")}>
				{report === undefined ? (
					<Text className={styles.muted}>{t(session === null ? "noReportNoSession" : "noReport")}</Text>
				) : (
					<Stack align="stretch" gap="xSmall">
						<Text className={styles.muted}>{t("reportedAt", report.at)}</Text>
						{report.outcome === "answered" ? null : (
							<Text>{t(report.outcome === "failed" ? "failed" : "stopped")}</Text>
						)}
						{report.text.trim() === "" ? null : <Prose text={report.text} />}
					</Stack>
				)}
			</Section>
		</>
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

/** A link to the session, or why there is none to open: a released one is in the archive. */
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
	return (
		<div className={styles.issueSession}>
			<Link data-captain-issue-session="live" href={links.href({ kind: "workspace", workspace: session })}>
				{info.name}
			</Link>
			<SessionMark reason={reasonOf(row)} status={markOf(row)} />
		</div>
	);
}
