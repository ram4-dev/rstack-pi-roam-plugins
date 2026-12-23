// A captain's plan beside its chat: its crew, its issues, and the files it keeps. The same rows are the logbook
// thing's Settings part.

import { Button, Field, Stack, Text, TextArea } from "@earendil-works/elanor-react";
import { sessionOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ChoiceRow,
	ErrorLine,
	PickRow,
	RowHeading,
	RowList,
	RowNote,
	SheetFrame,
	type ThingSettingsProps,
	useAction,
	useLinks,
	useMessages,
	useRegistry,
	useSelection,
	useSheet,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { markOf, reasonOf, SessionMark } from "@earendil-works/pi-roam/v1/web/sessions";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import styles from "./captains.module.css";
import { type Book, type BookFile, CaptainSessions, DEFAULT_LIMIT, FILES, type LogbookKind } from "./contract.ts";
import { CaptainPanelParts } from "./contract.web.ts";
import { type GithubStatus, type RepoCopy, refOf, statusOf } from "./github-contract.ts";
import { IssueDetail, type IssueFrame } from "./issue-detail.tsx";
import { messages } from "./messages.ts";
import { ReposSheet } from "./repos-sheet.tsx";

export const LOGBOOK_READ = ["book", "tracker"] as const;
/** GitHub is read again this often while a panel shows. */
const AGAIN_MS = 2 * 60_000;

const LABELS = { mission: "missionFile", rules: "rulesFile", crew: "crewFile", notes: "notesFile" } as const;
const LIMITS = [1, 2, 3, DEFAULT_LIMIT, 8, 12, 20, 50];
/** Issues being worked on first, the done ones last. */
const ORDER = [
	"blocked",
	"review",
	"failed",
	"doing",
	"ready",
	"todo",
	"done",
] as const satisfies readonly GithubStatus[];

type PanelProps = Pick<ThingSettingsProps<typeof LogbookKind, typeof LOGBOOK_READ>, "held" | "readOnly">;
export type LogbookHeld = PanelProps["held"];

/** Which issue is open (`null`: the list), and what opens and leaves it: the address in a captain's own view. */
export type OpenIssue = {
	readonly issue: string | null;
	readonly open: (issue: string) => void;
	readonly frame: IssueFrame;
};

/** The logbook thing's Settings part: it has no address of its own to keep the open issue in. */
export function LogbookSettings({ held, readOnly }: PanelProps) {
	const [issue, setIssue] = useState<string | null>(null);
	const opened = { issue, open: setIssue, frame: { full: false, onBack: () => setIssue(null) } };
	return <LogbookPanel held={held} opened={opened} readOnly={readOnly} />;
}

export function LogbookPanel({ held, readOnly, opened }: PanelProps & { readonly opened: OpenIssue }) {
	const { t } = useMessages(messages);
	const { book } = held.data;
	const { issue, open, frame } = opened;
	const added = useRegistry(CaptainPanelParts);
	const list = useRef<HTMLDivElement>(null);
	// Back from an issue: the keyboard goes on at its row.
	const left = useRef<string | null>(null);
	useLayoutEffect(() => {
		if (issue === null && left.current !== null)
			list.current?.querySelector<HTMLElement>(`[data-captain-issue-row="${left.current}"]`)?.focus();
		left.current = issue;
	}, [issue]);
	// One that was open as the panel came takes no focus: the person may be writing to the captain.
	const [first] = useState(issue);
	const entered = useRef(false);
	if (issue !== first) entered.current = true;
	if (issue !== null)
		return <IssueDetail entered={entered.current} frame={frame} held={held} id={issue} key={issue} open={open} />;
	return (
		<Stack align="stretch" gap="medium" data-captain-logbook="" ref={list}>
			<div>
				<RowHeading>{t("crew")}</RowHeading>
				{book.home === null ? null : <Crew book={book} home={book.home} />}
			</div>
			<Issues held={held} open={open} readOnly={readOnly} />
			{book.home === null
				? null
				: added?.map(({ part, component: Part }) => <Part captain={book.home as WorkspaceId} key={part} />)}
			<Files held={held} readOnly={readOnly} />
		</Stack>
	);
}

function Crew({ book, home }: { readonly book: Book; readonly home: WorkspaceId }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const action = useAction();
	const sessions = useSelection(CaptainSessions, { workspace: home, screen: "ram4.captains.panel" });
	if (sessions.kind === "loading" || sessions.kind === "unavailable") return null;
	if (sessions.kind === "failed") return <ErrorLine text={sessions.error} />;
	const crew = sessions.rows.filter((row) => row.row !== book.captain);
	if (crew.length === 0) return <RowNote>{t("noCrew")}</RowNote>;
	return (
		<>
			<RowList>
				{crew.map((row) => {
					const report = book.reports.find((each) => each.session === sessionOf(row.row));
					const words =
						report === undefined
							? undefined
							: report.outcome === "answered"
								? report.text
								: t(report.outcome === "failed" ? "failed" : "stopped");
					return (
						<ChoiceRow
							description={words === undefined ? undefined : <span className={styles.clamp}>{words}</span>}
							end={<SessionMark reason={reasonOf(row)} status={markOf(row)} />}
							href={links.href({ kind: "workspace", workspace: row.row })}
							Icon={undefined}
							key={row.row}
							name={row.name}
						/>
					);
				})}
			</RowList>
			{sessions.moreAfter ? (
				<Button hierarchy="tertiary" onClick={() => action.run(sessions.more)} pending={action.pending}>
					{t("more")}
				</Button>
			) : null}
			<ErrorLine text={action.error} />
		</>
	);
}

const byStatus = (a: GithubStatus, b: GithubStatus) => ORDER.indexOf(a) - ORDER.indexOf(b);

function Issues({ held, readOnly, open }: PanelProps & { readonly open: (issue: string) => void }) {
	const { t } = useMessages(messages);
	const { book, tracker } = held.data;
	const { repos } = tracker;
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
	const local = [...book.issues].sort((a, b) => byStatus(a.status, b.status) || a.id - b.id);
	return (
		<div data-captain-issues="">
			{repos.map((copy) => (
				<RepoIssues copy={copy} key={copy.repo} loading={pending} open={open} />
			))}
			<ErrorLine text={error} />
			{linked && local.length === 0 ? null : (
				<>
					<RowHeading>{linked ? `${t("issues")} · ${t("local")}` : t("issues")}</RowHeading>
					{local.length === 0 ? (
						<RowNote>{t("noIssues")}</RowNote>
					) : (
						<RowList>
							{local.map(({ id, title, status }) => (
								<ValueRow
									data={{ "data-captain-issue-row": String(id) }}
									description={t("local")}
									key={id}
									label={`#${id} ${title}`}
									onChoose={() => open(String(id))}
									value={t(status)}
								/>
							))}
						</RowList>
					)}
				</>
			)}
			<div className={styles.after}>
				<RowList>
					<ValueRow
						data={{ "data-captain-repos-open": "" }}
						description={t("reposHint")}
						label={t(linked ? "repos" : "linkRepo")}
						onChoose={() => sheet.open("repos")}
						value={linked ? String(repos.length) : ""}
					/>
				</RowList>
			</div>
			{sheet.isOpen("repos") ? (
				<ReposSheet edit={readOnly ? undefined : held.can.edit} onClose={sheet.close} repos={repos} />
			) : null}
		</div>
	);
}

/** A repository's issues, as they were last read; when that failed, since when they are and why. */
function RepoIssues({
	copy,
	loading,
	open,
}: {
	readonly copy: RepoCopy;
	readonly loading: boolean;
	readonly open: (issue: string) => void;
}) {
	const { t } = useMessages(messages);
	const { repo, visibility, at, problem } = copy;
	const issues = copy.issues
		.map((issue) => ({ ...issue, status: statusOf(issue.open, issue.labels) }))
		.sort((a, b) => byStatus(a.status, b.status) || b.number - a.number);
	const more = copy.open - issues.filter((issue) => issue.open).length;
	return (
		<div data-captain-repo-issues={repo}>
			<RowHeading>{`${repo} · ${t(visibility)}`}</RowHeading>
			{problem === null ? null : (
				<output className={styles.problem} data-captain-problem={problem.kind}>
					{t("githubProblem", problem.kind)} {at === null ? t("neverRead") : t("lastKnown", at)}
				</output>
			)}
			{issues.length > 0 ? (
				<RowList>
					{issues.map(({ number, title, status, author, labels }) => (
						<ValueRow
							data={{ "data-captain-issue-row": refOf(repo, number) }}
							description={<span className={styles.clamp}>{[author, ...labels].join(" · ")}</span>}
							key={number}
							label={`#${number} ${title}`}
							onChoose={() => open(refOf(repo, number))}
							value={t(status)}
						/>
					))}
				</RowList>
			) : at !== null ? (
				<RowNote>{t("noIssuesIn")}</RowNote>
			) : problem === null ? (
				<RowNote>{t(loading ? "loading" : "neverRead")}</RowNote>
			) : null}
			{more > 0 ? <RowNote>{t("moreOpen", more)}</RowNote> : null}
		</div>
	);
}

function Files({ held, readOnly }: PanelProps) {
	const { t } = useMessages(messages);
	const { book } = held.data;
	const edit = readOnly ? undefined : held.can.edit;
	const action = useAction(held);
	const sheet = useSheet();
	const open = FILES.find((file) => sheet.isOpen(file));
	const limits = [...new Set([...LIMITS, book.limit])].sort((a, b) => a - b);
	return (
		<div>
			<RowHeading>{t("files")}</RowHeading>
			<RowList>
				{FILES.map((file) => (
					<ValueRow
						data={{ "data-captain-file": file }}
						description={
							<span className={styles.clamp}>{book[file].trim() === "" ? t("emptyFile") : book[file]}</span>
						}
						key={file}
						label={t(LABELS[file])}
						onChoose={() => sheet.open(file)}
					/>
				))}
				<PickRow
					description={t("limitHint")}
					label={t("limit")}
					options={limits.map((limit) => ({ value: String(limit), label: String(limit) }))}
					value={String(book.limit)}
					{...(edit === undefined
						? {}
						: { onPick: (limit: string) => action.run((ctx) => edit.setLimit({ limit: Number(limit) }, ctx)) })}
				/>
			</RowList>
			<ErrorLine text={action.error} />
			{open === undefined ? null : (
				<SheetFrame onClose={sheet.close} title={t(LABELS[open])}>
					{/* The notes are the captain's memory: read here, changed by telling it. */}
					{edit === undefined || open === "notes" ? (
						<Text className={styles.text}>{book[open].trim() === "" ? t("emptyFile") : book[open]}</Text>
					) : (
						<Editor close={sheet.close} edit={edit} file={open} text={book[open]} />
					)}
				</SheetFrame>
			)}
		</div>
	);
}

function Editor({
	edit,
	file,
	text,
	close,
}: {
	readonly edit: NonNullable<PanelProps["held"]["can"]["edit"]>;
	readonly file: BookFile;
	readonly text: string;
	readonly close: () => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction(edit);
	const [draft, setDraft] = useState<string>();
	const save = async () => {
		const saved = await action.run((ctx) => edit.setFile({ file, text: draft ?? text }, ctx));
		if (saved.kind === "done") close();
	};
	return (
		<Stack align="stretch" gap="small">
			<Field.Root className={styles.field}>
				<TextArea
					aria-label={t(LABELS[file])}
					autoFocus
					onValueChange={(value: string) => setDraft(value)}
					rows={14}
					value={draft ?? text}
				/>
			</Field.Root>
			<ErrorLine text={action.error} />
			<Button
				data-captain-save=""
				disabled={draft === undefined || draft === text}
				onClick={save}
				pending={action.pending}
			>
				{t("save")}
			</Button>
		</Stack>
	);
}
