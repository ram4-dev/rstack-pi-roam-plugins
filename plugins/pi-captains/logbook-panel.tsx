// A captain's plan beside its chat: its crew, its issues, and the files it keeps. The same rows are the logbook
// thing's Settings part.

import { SegmentedControl, Stack, Text } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	PickRow,
	plugin,
	RowHeading,
	RowList,
	SheetFrame,
	SwitchRow,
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
import { type Book, DEFAULT_LIMIT, FILES, type LogbookKind } from "./contract.ts";
import { CaptainPanelParts } from "./contract.web.ts";
import { type Crew, CrewList, useCrew } from "./crew-list.tsx";
import { IssueDetail, type IssueFrame } from "./issue-detail.tsx";
import { IssueList, type ListView } from "./issue-list.tsx";
import { Section } from "./issue-parts.tsx";
import { MEMORY_READ, type MemoryHeld, MemoryList } from "./memory-list.tsx";
import { FileForm, History, MemoryPage } from "./memory-page.tsx";
import { messages } from "./messages.ts";
import { EVERY, LATE, SILENT } from "./owed-contract.ts";
import { plainStart } from "./plain.ts";
import { captainsPlugin } from "./plugin.ts";
import { useLogbook } from "./use-logbook.ts";

export const LOGBOOK_READ = ["book", "tracker"] as const;
const BOARD_READ = ["board"] as const;
const OWED_READ = ["owed"] as const;

/** The files in the setup; the notes are the memory's pages. */
const SHOWN_FILES = FILES.filter((file) => file !== "notes");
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
						book={book}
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
				<CrewList book={book} crew={crew} home={home} open={open} readOnly={readOnly} tracker={held.data.tracker} />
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

/** Whether issues close as their pull requests are merged; read here alone, where it shows. */
function BoardRow({ home, readOnly }: { readonly home: WorkspaceId; readonly readOnly: boolean }) {
	const { t } = useMessages(messages);
	const thing = useLogbook(home, BOARD_READ);
	const held = thing.kind === "ready" ? thing.held : undefined;
	const action = useAction(held);
	if (held === undefined) return null;
	const { on } = held.data.board;
	const edit = readOnly ? undefined : held.can.edit;
	return (
		<>
			<SwitchRow
				checked={on}
				data={{ "data-captain-board": on ? "on" : "off" }}
				description={t("boardHint")}
				label={t("board")}
				{...(edit === undefined
					? {}
					: { onChange: (next: boolean) => action.run((ctx) => edit.setBoard({ on: next }, ctx)) })}
			/>
			<ErrorLine text={action.error} />
		</>
	);
}

/** How often what the collie left is sent again, and when its owner is told. */
function OwedRows({ home, readOnly }: { readonly home: WorkspaceId; readonly readOnly: boolean }) {
	const { t } = useMessages(messages);
	const thing = useLogbook(home, OWED_READ);
	const held = thing.kind === "ready" ? thing.held : undefined;
	const action = useAction(held);
	if (held === undefined) return null;
	const { every, late, silent, lift } = held.data.owed;
	const edit = readOnly ? undefined : held.can.edit;
	const row = (
		key: "every" | "late" | "silent",
		label: string,
		hint: string,
		now: number,
		given: readonly number[],
	) => (
		<PickRow
			description={hint}
			label={label}
			options={[...new Set([...given, now])]
				.sort((a, b) => a - b)
				.map((each) => ({ value: String(each), label: each === 0 ? t("owedNever") : t("owedMinutes", each) }))}
			value={String(now)}
			{...(edit === undefined
				? {}
				: { onPick: (next: string) => action.run((ctx) => edit.setOwed({ [key]: Number(next) }, ctx)) })}
		/>
	);
	return (
		<>
			{row("every", t("owedEvery"), t("owedEveryHint"), every, EVERY)}
			{row("late", t("owedLate"), t("owedLateHint"), late, LATE)}
			{row("silent", t("owedSilent"), t("owedSilentHint"), silent, SILENT)}
			{silent === 0 ? null : (
				<SwitchRow
					checked={lift}
					data={{ "data-captain-lift": lift ? "on" : "off" }}
					description={t("owedLiftHint")}
					label={t("owedLift")}
					{...(edit === undefined
						? {}
						: { onChange: (next: boolean) => action.run((ctx) => edit.setOwed({ lift: next }, ctx)) })}
				/>
			)}
			<ErrorLine text={action.error} />
		</>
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
				<BoardRow home={home} readOnly={readOnly} />
				<OwedRows home={home} readOnly={readOnly} />
			</RowList>
			<ErrorLine text={action.error} />
			{open === undefined ? null : (
				<SheetFrame onClose={sheet.close} title={t(LABELS[open])}>
					{edit === undefined ? (
						<Text className={styles.text}>{book[open].trim() === "" ? t("emptyFile") : book[open]}</Text>
					) : (
						<FileForm close={sheet.close} edit={edit} file={open} label={t(LABELS[open])} read={held.can.read} />
					)}
					<Section title={t("history")}>
						<History edit={edit} home={home} id={open} read={held.can.read} rev={book[open]} />
					</Section>
				</SheetFrame>
			)}
		</div>
	);
}
