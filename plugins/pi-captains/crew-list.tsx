// The captain's crew: each session as a sheep that shows what it does, the same in words, and what it last said.

import { Button, EmptyState } from "@earendil-works/elanor-react";
import { type EpochMs, sessionOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ErrorLine, useAction, useHeld, useLinks, useMessages, useSelection } from "@earendil-works/pi-roam/v1/web";
import { markOf, reasonOf, SessionMark, TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import { useId } from "react";
import styles from "./captains.module.css";
import { type Book, CaptainSessions, type CrewRole, CrewRoles } from "./contract.ts";
import type { Tracker } from "./github-contract.ts";
import { messages } from "./messages.ts";
import { plainStart } from "./plain.ts";
import drawn from "./sheep.module.css";
import { factOf, seenAs } from "./sheep.ts";
import { useAsking } from "./use-asking.ts";
import { useLogbook } from "./use-logbook.ts";

const ROLES = ["roles"] as const;
const WAITING = ["waiting"] as const;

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
	home,
}: {
	readonly home: WorkspaceId;
	readonly crew: Crew;
	readonly book: Book;
	readonly tracker: Tracker;
	readonly open: (issue: string) => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction();
	const asking = useAsking();
	const posts = useHeld(CrewRoles, book.home === null ? undefined : { workspace: book.home }, ROLES);
	const roles = posts.kind === "ready" ? posts.held.data.roles : [];
	// Those with no machine yet, the next one first. Read here alone: no other tab shows them.
	const logbook = useLogbook(home, WAITING);
	const waiting = logbook.kind === "ready" ? logbook.held.data.waiting : [];
	if (sessions.kind === "failed") return <ErrorLine text={sessions.error} />;
	if (rows === undefined) return null;
	if (rows.length === 0 && waiting.length === 0)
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
				{waiting.map(({ id, name, place, why, at }) => (
					<li className={`${styles.row} ${styles.crewRow}`} data-captain-waiting={id} key={id}>
						<span aria-hidden="true" className={drawn.sheep} data-sheep="dormida" />
						<span className={styles.rowBody}>
							<span>{name}</span>
							<span className={styles.rowMeta}>
								<span className={styles.crewState}>{t("inQueue", place)}</span>
								<TimeAgo at={at} />
							</span>
							<span className={styles.rowText}>{why}</span>
						</span>
					</li>
				))}
				{rows.map((row) => (
					<CrewItem
						asks={asking.has(row.row)}
						book={book}
						key={row.row}
						open={open}
						role={roles.find((each) => each.session === row.row)?.role ?? null}
						row={row}
						tracker={tracker}
					/>
				))}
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

function CrewItem({
	row,
	book,
	tracker,
	open,
	asks,
	role,
}: {
	readonly row: CrewRow;
	readonly book: Book;
	readonly tracker: Tracker;
	readonly open: (issue: string) => void;
	readonly asks: boolean;
	readonly role: CrewRole | null;
}) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const state = useId();
	const session = sessionOf(row.row);
	const report = book.reports.findLast((each) => each.session === session);
	const own = book.issues.filter((each) => each.session === session);
	const local = own.find((each) => each.status !== "done") ?? own.at(-1);
	const on = tracker.work.find((each) => each.session === session)?.ref ?? (local && String(local.id));
	const status = markOf(row);
	const stopped = row.summary?.run === "stopped";
	const { sheep, says } = seenAs(factOf(session, book, tracker, role), { asks, status, stopped });
	const said =
		report?.outcome === "answered" ? plainStart(report.text) : sheep === "negra" ? (reasonOf(row) ?? "") : "";
	// A time beside "Working" would be read as since when it works.
	const ended = status === "working" ? undefined : report;
	return (
		<li className={`${styles.row} ${styles.crewRow}`} data-captain-sheep={sheep}>
			<span aria-hidden="true" className={drawn.sheep} data-sheep={sheep} />
			<span className={styles.rowBody}>
				<a
					aria-describedby={state}
					className={styles.rowMain}
					href={links.href({ kind: "workspace", workspace: row.row })}
				>
					{row.name}
				</a>
				<span className={styles.rowMeta}>
					<span className={styles.crewState} id={state}>
						{t(says)}
					</span>
					{on === undefined ? null : (
						<button className={styles.rowLink} onClick={() => open(on)} type="button">
							{shortRef(on, tracker.repos.length)}
						</button>
					)}
					{ended && said === "" ? <TimeAgo at={ended.at as EpochMs} /> : null}
				</span>
				{report === undefined || said === "" ? null : (
					<span className={styles.rowText}>
						<TimeAgo at={report.at as EpochMs} /> · {said}
					</span>
				)}
			</span>
			{/* The sheep says the rest; that there is an answer they haven't read, only this. */}
			{status === "unread" ? (
				<span className={styles.rowEnd}>
					<SessionMark status={status} />
				</span>
			) : null}
		</li>
	);
}
