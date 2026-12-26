// The captain's crew: each session as a sheep that shows what it does, the same in words, and what it last said.

import { Button, EmptyState } from "@earendil-works/elanor-react";
import { type EpochMs, type SessionId, sessionOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ErrorLine, useAction, useHeld, useLinks, useMessages, useSelection } from "@earendil-works/pi-roam/v1/web";
import { markOf, reasonOf, SessionMark, TimeAgo, useSessionAgent } from "@earendil-works/pi-roam/v1/web/sessions";
import { useId } from "react";
import styles from "./captains.module.css";
import { type Book, CaptainSessions, type CrewRole, CrewRoles } from "./contract.ts";
import type { Tracker } from "./github-contract.ts";
import { messages } from "./messages.ts";
import type { OwedShown } from "./owed-contract.ts";
import { plainStart } from "./plain.ts";
import drawn from "./sheep.module.css";
import { factOf, issueOn, seenAs } from "./sheep.ts";
import { useAsking } from "./use-asking.ts";
import { useLogbook } from "./use-logbook.ts";

const ROLES = ["roles"] as const;
const CONVERSATIONS = ["conversations"] as const;
const WAITING = ["waiting", "owed"] as const;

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
	readOnly,
}: {
	readonly home: WorkspaceId;
	readonly readOnly: boolean;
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
	const held = logbook.kind === "ready" ? logbook.held : undefined;
	const waiting = held?.data.waiting ?? [];
	const owed = held?.data.owed.rows ?? [];
	const left = owed.filter(({ state, after }) => state === "open" && after === null).length;
	const edit = readOnly ? undefined : held?.can.edit;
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
			{left === 0 ? null : (
				<p className={styles.owedCount} data-captain-owed-count={left}>
					{t("owedCount", left)}
				</p>
			)}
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
							<span className={styles.rowText}>{t("queueReason", why)}</span>
						</span>
					</li>
				))}
				{rows.map((row) => (
					<CrewItem
						asks={asking.has(row.row)}
						book={book}
						key={row.row}
						mark={edit === undefined ? undefined : (run) => action.run((ctx) => edit.markAttended({ run }, ctx))}
						onName={(session) => rows.find((each) => each.row === session)?.name ?? ""}
						open={open}
						owed={owed.find((each) => each.session === row.row && each.after === null)}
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

/** Since when a session at work shows nothing new: held only for those, while the tab is looked at. */
function LastEntry({ session }: { readonly session: SessionId }) {
	const { t } = useMessages(messages);
	const agent = useSessionAgent(session, CONVERSATIONS);
	const rows = agent.kind === "ready" ? agent.held.data.conversations.rows : [];
	const at = Math.max(0, ...rows.map(({ lastActivityAt }) => lastActivityAt));
	return at === 0 ? null : (
		<span data-captain-last-entry={at}>
			{t("lastEntry")} <TimeAgo at={at as EpochMs} />
		</span>
	);
}

function CrewItem({
	row,
	book,
	tracker,
	open,
	asks,
	role,
	owed,
	mark,
	onName,
}: {
	readonly row: CrewRow;
	readonly book: Book;
	readonly tracker: Tracker;
	readonly open: (issue: string) => void;
	readonly asks: boolean;
	readonly role: CrewRole | null;
	readonly owed: OwedShown | undefined;
	readonly mark: ((run: string) => void) | undefined;
	readonly onName: (session: string) => string;
}) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const state = useId();
	const session = sessionOf(row.row);
	const report = book.reports.findLast((each) => each.session === session);
	const on = issueOn(session, book, tracker);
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
					{status === "working" ? <LastEntry session={session} /> : null}
					{ended && said === "" ? <TimeAgo at={ended.at as EpochMs} /> : null}
				</span>
				{report === undefined || said === "" ? null : (
					<span className={styles.rowText}>
						<TimeAgo at={report.at as EpochMs} /> · {said}
					</span>
				)}
				{owed === undefined ? null : (
					<span className={styles.owed} data-captain-owed={owed.state}>
						<span className={styles.owedState}>
							{owed.state === "open"
								? t("owedOpen")
								: owed.state === "owner"
									? t("owedOwner")
									: owed.state === "session"
										? t("owedSession", onName(owed.on ?? ""))
										: t("owedDate", owed.until ?? 0)}
						</span>
						{owed.state === "date" ? null : <TimeAgo at={owed.since} />}
						{owed.note === "" || owed.state === "open" ? null : (
							<span className={styles.owedNote}>{owed.note}</span>
						)}
						{mark === undefined ? null : (
							<button
								aria-label={t("owedMarkOf", row.name)}
								className={styles.rowLink}
								data-captain-owed-mark=""
								onClick={() => mark(owed.run)}
								type="button"
							>
								{t("owedMark")}
							</button>
						)}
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
