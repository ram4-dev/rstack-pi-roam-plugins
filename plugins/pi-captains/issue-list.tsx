// The captain's issues in one list, wherever they live: what needs a person first, then what is being worked on, then
// what waits; the ended ones folded away.

import { Button, EmptyState, IconButton } from "@earendil-works/elanor-react";
import { type EpochMs, sessionOf } from "@earendil-works/pi-roam/v1";
import {
	ChevronRightIcon,
	ErrorLine,
	LinkIcon,
	RefreshIcon,
	SearchField,
	useAction,
	useMessages,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import { markOf, reasonOf, SessionMark, TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import { useEffect, useMemo } from "react";
import styles from "./captains.module.css";
import { type CrewRow, shortRef } from "./crew-list.tsx";
import { type GithubStatus, refOf, statusOf } from "./github-contract.ts";
import { GROUPS, StatusMark } from "./issue-status.tsx";
import type { LogbookHeld } from "./logbook-panel.tsx";
import { messages } from "./messages.ts";
import { ReposSheet } from "./repos-sheet.tsx";

/** GitHub is read again this often while a panel shows. */
const AGAIN_MS = 2 * 60_000;
/** From how many on a list is worth searching. */
const MANY = 9;

/** What of the list the person set, kept while an issue is open in its place. */
export type ListView = { readonly query: string; readonly ended: boolean };

type Row = {
	readonly id: string;
	readonly number: string;
	readonly title: string;
	readonly status: GithubStatus;
	/** `undefined`: only in the logbook. */
	readonly repo: string | undefined;
	readonly labels: readonly string[];
	readonly at: EpochMs | undefined;
	readonly session: string | null;
};

const timeOf = (text: string) => {
	const at = Date.parse(text);
	return Number.isNaN(at) ? undefined : (at as EpochMs);
};

export function IssueList({
	held,
	readOnly,
	open,
	crew,
	view,
	onView,
}: {
	readonly held: LogbookHeld;
	readonly readOnly: boolean;
	readonly open: (issue: string) => void;
	readonly crew: readonly CrewRow[];
	readonly view: ListView;
	readonly onView: (view: ListView) => void;
}) {
	const { t } = useMessages(messages);
	const { book, tracker } = held.data;
	const { repos, work } = tracker;
	const sheet = useSheet();
	const read = held.can.read;
	const { overlap, pending, error } = useAction(read);
	const linked = repos.length > 0;
	useEffect(() => {
		if (read === undefined || !linked) return;
		const again = () => {
			if (document.visibilityState === "visible") void overlap((ctx) => read.refresh({}, ctx));
		};
		again();
		const timer = setInterval(again, AGAIN_MS);
		return () => clearInterval(timer);
	}, [read, linked, overlap]);
	const rows = useMemo<readonly Row[]>(
		() => [
			...repos.flatMap(({ repo, issues }) =>
				issues.map((issue) => {
					const id = refOf(repo, issue.number);
					return {
						id,
						number: shortRef(id, repos.length),
						title: issue.title,
						status: statusOf(issue.open, issue.labels),
						repo,
						// Those that are the state are its mark already.
						labels: issue.labels.filter((label) => !label.startsWith("agent:")),
						at: timeOf(issue.updatedAt),
						session: work.find((each) => each.ref === id)?.session ?? null,
					};
				}),
			),
			...book.issues.map(({ id, title, status, session }) => ({
				id: String(id),
				number: `#${id}`,
				title,
				status,
				repo: undefined,
				labels: [],
				at: undefined,
				session,
			})),
		],
		[repos, work, book.issues],
	);
	const words = view.query.trim().toLowerCase();
	const found = words === "" ? rows : rows.filter((row) => `${row.number} ${row.title}`.toLowerCase().includes(words));
	const more = repos.reduce(
		(sum, { open: all, issues }) => sum + Math.max(0, all - issues.filter((issue) => issue.open).length),
		0,
	);
	const unread = repos.some(({ at, problem }) => at === null && problem === null);
	return (
		<div className={styles.issues} data-captain-issues="">
			{repos.map(({ repo, problem, at }) =>
				problem === null ? null : (
					<output className={styles.callout} data-captain-problem={problem.kind} data-tone="warning" key={repo}>
						{t("githubProblem", problem.kind)} {at === null ? t("neverRead") : t("lastKnown", at)}
					</output>
				),
			)}
			<ErrorLine text={error} />
			{rows.length < MANY && words === "" ? null : (
				<SearchField
					autoFocus={false}
					onChange={(query: string) => onView({ ...view, query })}
					placeholder={t("searchIssues")}
					value={view.query}
				/>
			)}
			{GROUPS.map(({ group, statuses }) => {
				const inIt = found
					.filter(({ status }) => (statuses as readonly GithubStatus[]).includes(status))
					.sort(
						(a, b) =>
							(statuses as readonly GithubStatus[]).indexOf(a.status) -
								(statuses as readonly GithubStatus[]).indexOf(b.status) || (b.at ?? 0) - (a.at ?? 0),
					);
				if (inIt.length === 0) return null;
				const folds = group === "closed" && words === "" && found.length > inIt.length;
				const shown = !folds || view.ended;
				return (
					<section aria-label={t(group)} data-captain-group={group} key={group}>
						{folds ? (
							<button
								aria-expanded={shown}
								className={styles.groupHead}
								data-captain-ended=""
								onClick={() => onView({ ...view, ended: !shown })}
								type="button"
							>
								{t(group)} <span className={styles.count}>{inIt.length}</span>
								<ChevronRightIcon className={styles.fold} size={16} />
							</button>
						) : (
							<h3 className={styles.groupHead}>
								{t(group)} <span className={styles.count}>{inIt.length}</span>
							</h3>
						)}
						{shown ? (
							<ul className={styles.rows}>
								{inIt.map((row) => (
									<IssueRow
										key={row.id}
										on={crew.find((each) => sessionOf(each.row) === row.session)}
										open={open}
										row={row}
									/>
								))}
							</ul>
						) : null}
					</section>
				);
			})}
			{rows.length > 0 ? (
				found.length === 0 ? (
					<p className={styles.muted}>{t("noneFound")}</p>
				) : null
			) : unread ? (
				<output className={styles.muted}>{t(pending ? "loading" : "neverRead")}</output>
			) : (
				<EmptyState.Root>
					<EmptyState.Body>
						<EmptyState.Copy>
							<EmptyState.Title level={3}>{t("noIssues")}</EmptyState.Title>
							<EmptyState.Description>{t(linked ? "noIssuesIn" : "noIssuesHint")}</EmptyState.Description>
						</EmptyState.Copy>
					</EmptyState.Body>
				</EmptyState.Root>
			)}
			{more > 0 ? <p className={styles.muted}>{t("moreOpen", more)}</p> : null}
			<div className={styles.source}>
				<Button
					data-captain-repos-open=""
					density="compact"
					hierarchy="tertiary"
					iconStart={<LinkIcon />}
					onClick={() => sheet.open("repos")}
					title={t("reposHint")}
				>
					<span className={styles.cut}>
						{repos.length === 0
							? t("linkRepo")
							: repos.length === 1
								? `${repos[0]!.repo} · ${t(repos[0]!.visibility)}`
								: t("reposLinked", repos.length)}
					</span>
				</Button>
				{linked && read !== undefined ? (
					<IconButton
						aria-label={t("refresh")}
						data-captain-refresh=""
						disabled={pending}
						onClick={() => void overlap((ctx) => read.refresh({}, ctx))}
						title={t("refresh")}
					>
						<RefreshIcon />
					</IconButton>
				) : null}
			</div>
			{sheet.isOpen("repos") ? (
				<ReposSheet edit={readOnly ? undefined : held.can.edit} onClose={sheet.close} repos={repos} />
			) : null}
		</div>
	);
}

function IssueRow({
	row,
	on,
	open,
}: {
	readonly row: Row;
	/** The crew session on it, where it is still there. */
	readonly on: CrewRow | undefined;
	readonly open: (issue: string) => void;
}) {
	const { t } = useMessages(messages);
	const { id, number, title, status, repo, labels, at } = row;
	return (
		<li className={styles.row}>
			<span className={styles.rowMark}>
				<StatusMark named status={status} />
			</span>
			<span className={styles.rowBody}>
				<button className={styles.rowMain} data-captain-issue-row={id} onClick={() => open(id)} type="button">
					<span className={styles.rowTitle}>{title.trim() === "" ? t("noTitle") : title}</span>
					<span className={styles.rowMeta}>
						<span className={styles.number}>{number}</span>
						{repo === undefined ? <span>{t("local")}</span> : null}
						{on !== undefined ? (
							<span className={styles.cut}>{on.name}</span>
						) : labels[0] === undefined ? null : (
							<span className={styles.cut}>{labels[0]}</span>
						)}
						{at === undefined ? null : <TimeAgo at={at} />}
					</span>
				</button>
			</span>
			{on === undefined || markOf(on) === "idle" ? null : (
				<span className={styles.rowEnd}>
					<SessionMark reason={reasonOf(on)} status={markOf(on)} />
				</span>
			)}
		</li>
	);
}
