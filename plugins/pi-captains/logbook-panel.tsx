// A captain's plan beside its chat: its crew, its issues, and the files it keeps. The same rows are the logbook
// thing's Settings part.

import { Button, Field, SegmentedControl, Stack, Text, TextArea } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	PickRow,
	plugin,
	RowHeading,
	RowList,
	SheetFrame,
	type ThingSettingsProps,
	useAction,
	useMessages,
	usePageSlot,
	useRegistry,
	useSheet,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import styles from "./captains.module.css";
import { type Book, type BookFile, DEFAULT_LIMIT, FILES, type LogbookKind } from "./contract.ts";
import { CaptainPanelParts } from "./contract.web.ts";
import { type Crew, CrewList, useCrew } from "./crew-list.tsx";
import { IssueDetail, type IssueFrame } from "./issue-detail.tsx";
import { IssueList, type ListView } from "./issue-list.tsx";
import { Section } from "./issue-parts.tsx";
import { MEMORY_READ, type MemoryHeld, MemoryList } from "./memory-list.tsx";
import { History, MemoryPage } from "./memory-page.tsx";
import { messages } from "./messages.ts";
import { plainStart } from "./plain.ts";
import { captainsPlugin } from "./plugin.ts";
import { useLogbook } from "./use-logbook.ts";

export const LOGBOOK_READ = ["book", "tracker"] as const;

/** The files in the setup; the notes are the memory's pages. */
const SHOWN_FILES = FILES.filter((file) => file !== "notes");
type ShownFile = Exclude<BookFile, "notes">;
const LABELS = { mission: "missionFile", rules: "rulesFile", crew: "crewFile" } as const;
const LIMITS = [1, 2, 3, DEFAULT_LIMIT, 8, 12, 20, 50];
const TABS = ["issues", "crew", "memory", "setup"] as const;
type Tab = (typeof TABS)[number];

/** What each captain's panel shows, while the page lives: hidden and back, or back from an issue, it is as it was. */
const Shown = plugin(captainsPlugin.name).pageSlot<{
	readonly tab: Tab;
	readonly view: ListView;
	/** The page of the memory that is open: `null` a new one. */
	readonly page?: string | null | undefined;
}>("panel-shown", {
	initial: { tab: "issues", view: { query: "", ended: false } },
});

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
	const { home } = held.data.book;
	return home === null ? null : <Panel held={held} home={home} opened={opened} readOnly={readOnly} />;
}

function Panel({
	held,
	home,
	readOnly,
	opened,
}: PanelProps & { readonly home: WorkspaceId; readonly opened: OpenIssue }) {
	const { book } = held.data;
	const { issue, open, frame } = opened;
	const crew = useCrew(home, book);
	const [{ tab, view, page }, setShown] = usePageSlot(Shown, home);
	const setTab = (next: Tab) => setShown((now) => ({ ...now, tab: next }));
	const setView = (next: ListView) => setShown((now) => ({ ...now, view: next }));
	const setPage = (next: string | null | undefined) => setShown((now) => ({ ...now, page: next }));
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
	if (tab === "memory" && page !== undefined)
		return (
			<Memory home={home}>
				{(memory) => (
					<MemoryPage
						held={memory}
						home={home}
						id={page}
						key={page}
						onBack={() => setPage(undefined)}
						onMade={setPage}
						readOnly={readOnly}
					/>
				)}
			</Memory>
		);
	return (
		<div className={styles.logbook} data-captain-logbook="" ref={list}>
			<Tabs book={book} crew={crew} onTab={setTab} tab={tab} tracker={held.data.tracker} />
			{tab === "issues" ? (
				<IssueList
					crew={crew.rows ?? []}
					held={held}
					onView={setView}
					open={open}
					readOnly={readOnly}
					view={view}
				/>
			) : tab === "crew" ? (
				<CrewList book={book} crew={crew} open={open} tracker={held.data.tracker} />
			) : tab === "memory" ? (
				<Memory home={home}>
					{(memory) => (
						<MemoryList
							book={book}
							held={memory}
							home={home}
							onNew={() => setPage(null)}
							open={setPage}
							readOnly={readOnly}
						/>
					)}
				</Memory>
			) : (
				<Setup held={held} home={home} readOnly={readOnly} />
			)}
		</div>
	);
}

/** The pages, read only while they are looked at: they change more often than the rest is drawn. */
function Memory({
	home,
	children,
}: {
	readonly home: WorkspaceId;
	readonly children: (held: MemoryHeld) => ReactNode;
}) {
	const thing = useLogbook(home, MEMORY_READ);
	if (thing.kind === "failed") return <ErrorLine text={thing.error} />;
	return thing.kind === "ready" ? children(thing.held) : null;
}

/** What the panel shows, each with how much of it there is now. */
function Tabs({
	tab,
	onTab,
	book,
	tracker,
	crew,
}: {
	readonly tab: Tab;
	readonly onTab: (tab: Tab) => void;
	readonly book: Book;
	readonly tracker: PanelProps["held"]["data"]["tracker"];
	readonly crew: Crew;
}) {
	const { t } = useMessages(messages);
	const counts = {
		issues:
			tracker.repos.reduce((sum, repo) => sum + repo.open, 0) +
			book.issues.filter(({ status }) => status !== "done").length,
		crew: crew.rows?.length ?? 0,
		memory: 0,
		setup: 0,
	};
	return (
		<div className={styles.tabs}>
			<SegmentedControl.Root<Tab>
				aria-label={t("plan")}
				density="compact"
				onValueChange={([next]) => {
					if (next !== undefined) onTab(next);
				}}
				value={[tab]}
			>
				{TABS.map((each) => (
					<SegmentedControl.Item data-captain-tab={each} key={each} value={each}>
						{t(each)}
						{counts[each] === 0 ? null : <span className={styles.count}>{counts[each]}</span>}
					</SegmentedControl.Item>
				))}
			</SegmentedControl.Root>
		</div>
	);
}

/** What the captain goes by and keeps, how many it may lead, and what other plugins add. */
function Setup({ held, home, readOnly }: PanelProps & { readonly home: WorkspaceId }) {
	const added = useRegistry(CaptainPanelParts);
	return (
		<Stack align="stretch" gap="medium">
			<Files held={held} home={home} readOnly={readOnly} />
			{added?.map(({ part, component: Part }) => (
				<Part captain={home} key={part} />
			))}
		</Stack>
	);
}

function Files({ held, home, readOnly }: PanelProps & { readonly home: WorkspaceId }) {
	const { t } = useMessages(messages);
	const { book } = held.data;
	const edit = readOnly ? undefined : held.can.edit;
	const action = useAction(held);
	const sheet = useSheet();
	const open = SHOWN_FILES.find((file) => sheet.isOpen(file));
	const limits = [...new Set([...LIMITS, book.limit])].sort((a, b) => a - b);
	return (
		<div>
			<RowHeading>{t("files")}</RowHeading>
			<RowList>
				{SHOWN_FILES.map((file) => (
					<ValueRow
						data={{ "data-captain-file": file }}
						description={
							<span className={styles.clamp}>
								{book[file].trim() === "" ? t("emptyFile") : plainStart(book[file])}
							</span>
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
					{edit === undefined ? (
						<Text className={styles.text}>{book[open].trim() === "" ? t("emptyFile") : book[open]}</Text>
					) : (
						<Editor close={sheet.close} edit={edit} file={open} text={book[open]} />
					)}
					<Section title={t("history")}>
						<History edit={edit} home={home} id={open} read={held.can.read} rev={book[open]} />
					</Section>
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
	readonly file: ShownFile;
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
