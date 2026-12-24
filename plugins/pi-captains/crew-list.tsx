// The captain's crew: each session, what it is on and what it last said.

import { Button, EmptyState } from "@earendil-works/elanor-react";
import { type EpochMs, sessionOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ErrorLine, useAction, useLinks, useMessages, useSelection } from "@earendil-works/pi-roam/v1/web";
import { markOf, reasonOf, SessionMark, TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import styles from "./captains.module.css";
import { type Book, CaptainSessions } from "./contract.ts";
import type { Tracker } from "./github-contract.ts";
import { messages } from "./messages.ts";
import { plainStart } from "./plain.ts";

/** An issue as a row names it: with its repository only where there are several. */
export function shortRef(issue: string, repos: number): string {
	const mark = issue.indexOf("#");
	if (mark === -1) return `#${issue}`;
	return repos > 1 ? issue.slice(issue.indexOf("/") + 1) : issue.slice(mark);
}

/** The crew's rows (`undefined` while they load), without the captain's own session. */
export function useCrew(home: WorkspaceId, book: Book) {
	const sessions = useSelection(CaptainSessions, { workspace: home, screen: "ram4.captains.panel" });
	const rows =
		sessions.kind === "ready" ? sessions.rows.filter((row) => sessionOf(row.row) !== book.captain) : undefined;
	return { sessions, rows };
}
export type Crew = ReturnType<typeof useCrew>;
export type CrewRow = NonNullable<Crew["rows"]>[number];

export function CrewList({
	crew: { sessions, rows },
	book,
	tracker,
	open,
}: {
	readonly crew: Crew;
	readonly book: Book;
	readonly tracker: Tracker;
	readonly open: (issue: string) => void;
}) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const action = useAction();
	if (sessions.kind === "failed") return <ErrorLine text={sessions.error} />;
	if (rows === undefined) return null;
	if (rows.length === 0)
		return (
			<EmptyState.Root>
				<EmptyState.Body>
					<EmptyState.Copy>
						<EmptyState.Title level={3}>{t("noCrewTitle")}</EmptyState.Title>
						<EmptyState.Description>{t("noCrew")}</EmptyState.Description>
					</EmptyState.Copy>
				</EmptyState.Body>
			</EmptyState.Root>
		);
	return (
		<>
			<ul className={styles.rows}>
				{rows.map((row) => {
					const session = sessionOf(row.row);
					const report = book.reports.findLast((each) => each.session === session);
					const local = book.issues.find((each) => each.session === session && each.status !== "done");
					const on = tracker.work.find((each) => each.session === session)?.ref ?? (local && String(local.id));
					return (
						<li className={styles.row} key={row.row}>
							<span className={styles.rowMark}>
								<SessionMark reason={reasonOf(row)} status={markOf(row)} />
							</span>
							<span className={styles.rowBody}>
								<a className={styles.rowMain} href={links.href({ kind: "workspace", workspace: row.row })}>
									{row.name}
								</a>
								{report === undefined ? (
									<span className={styles.rowText}>{t("noReport")}</span>
								) : report.outcome === "answered" ? (
									<span className={styles.rowText}>{plainStart(report.text)}</span>
								) : (
									<span
										className={styles.rowText}
										data-tone={report.outcome === "failed" ? "negative" : "warning"}
									>
										{t(report.outcome === "failed" ? "failed" : "stopped")}
									</span>
								)}
								<span className={styles.rowMeta}>
									{on === undefined ? null : (
										<button className={styles.rowLink} onClick={() => open(on)} type="button">
											{shortRef(on, tracker.repos.length)}
										</button>
									)}
									{report === undefined ? null : <TimeAgo at={report.at as EpochMs} />}
								</span>
							</span>
						</li>
					);
				})}
			</ul>
			{sessions.kind === "ready" && sessions.moreAfter ? (
				<Button hierarchy="tertiary" onClick={() => action.run(sessions.more)} pending={action.pending}>
					{t("more")}
				</Button>
			) : null}
			<ErrorLine text={action.error} />
		</>
	);
}
