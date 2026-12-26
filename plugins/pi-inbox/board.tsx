// The section: the list at one side and what is open at the other, in Pi's own tabs. On a phone, one or the other.

import { Button, IconButton } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ArrowBackIcon,
	plugin,
	SmartToyIcon,
	type ThingViewProps,
	useMessages,
	useNarrowViewport,
	usePageSlot,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import {
	applyPaneEdit,
	closePanes,
	groupOf,
	groupsOf,
	openPending,
	type Pane,
	type PaneId,
	PaneLayout,
	type PaneNode,
	panesOf,
	paneTree,
} from "@earendil-works/pi-roam/v1/web/layout";
import { type ComponentProps, type KeyboardEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { PiInboxLink } from "./agents.tsx";
import { requestsBroke } from "./broken.ts";
import type { DeskKind } from "./contract.ts";
import { ErrandSheet } from "./errand.tsx";
import { ErrandBar } from "./errand-bar.tsx";
import { type Service, useAnswers, useDo, useServices } from "./feeds.tsx";
import { Guard } from "./guard.tsx";
import styles from "./inbox.module.css";
import { type Act, type Filter, List, NO_FILTER, PAGE } from "./list.tsx";
import type { Row } from "./merge.ts";
import { messages } from "./messages.ts";
import { inboxPlugin } from "./plugin.ts";
import { type InboxRoute, ofPane, paneName } from "./route.ts";
import { useRowRoom } from "./row-room.ts";
import { AGENTS, MAIL } from "./services.ts";
import type { SourceAccount, SourceAnswer, SourceAsk } from "./source.web.ts";
import { type ErrandsHere, useErrands } from "./use-errands.ts";
import { useSorting } from "./use-sorting.ts";

type Stored = { readonly [key: string]: never } & { readonly tree: PaneNode };
const Tabs = plugin(inboxPlugin.name).pageSlot<Stored>("tabs", { initial: { tree: paneTree([]) } as Stored });
const DID = {
	done: "didDone",
	archive: "didArchive",
	trash: "didTrash",
	mute: "didMute",
	unmute: "didUnmute",
	quiet: "didQuiet",
	always: "didAlways",
	read: "didRead",
	unread: "didUnread",
	important: "didImportant",
	unimportant: "didUnimportant",
} as const satisfies Record<Exclude<Act, "ask">, string>;

const ATTENTION: SourceAsk = { view: "waits", words: "", limit: 500, people: [] };

/** What scrolls it: Pi's own page. */
function scrollerOf(element: Element | null): Element | null {
	for (let at = element; at !== null; at = at.parentElement)
		if (at.scrollHeight > at.clientHeight && /auto|scroll/.test(getComputedStyle(at).overflowY)) return at;
	return document.scrollingElement;
}

/** The keys of Mail, by what they press: in the row one is at, or in the conversation that is open. */
const KEYS: Readonly<Record<string, readonly [inRow: string, inOpen: string]>> = {
	a: ["[data-inbox-act=ask]", "[data-inbox-ask]"],
	e: ["[data-inbox-act=archive]", "[data-mail-act=archive]"],
	"#": ["[data-inbox-act=trash]", "[data-mail-act=trash]"],
	u: ["[data-inbox-act=read], [data-inbox-act=unread]", "[data-mail-act=unread]"],
	s: ["", "[data-mail-act=star]"],
};
/** `/` searches; `j` and `k` go through the list, without opening anything. */
function pressed(event: KeyboardEvent<HTMLElement>): void {
	const { key, currentTarget, target } = event;
	if (event.ctrlKey || event.metaKey || event.altKey || !(target instanceof Element)) return;
	if (
		target.closest(
			"input, textarea, [contenteditable], [role=combobox], [role=listbox], [role=dialog], [role=alertdialog]",
		) !== null
	)
		return;
	if (key === "/") {
		event.preventDefault();
		currentTarget.querySelector<HTMLElement>("[data-inbox-search]")?.focus();
		return;
	}
	const rows = [...currentTarget.querySelectorAll<HTMLElement>("[data-inbox-row]")];
	if (key === "j" || key === "k") {
		const at = rows.indexOf(document.activeElement as HTMLElement);
		rows[Math.min(Math.max(at + (key === "j" ? 1 : -1), 0), rows.length - 1)]?.focus();
		return;
	}
	const [inRow, inOpen] = KEYS[key] ?? [];
	if (inOpen === undefined) return;
	// At the row of the one that is open, it is the conversation that is meant.
	const row = target.closest("li:has(> [data-inbox-row]:not([aria-current]))");
	const element =
		row !== null && inRow !== ""
			? row.querySelector<HTMLElement>(inRow!)
			: [...currentTarget.querySelectorAll<HTMLElement>(`[data-inbox-conversation] :is(${inOpen})`)].find((each) =>
					each.checkVisibility(),
				);
	if (element == null) return;
	event.preventDefault();
	element.click();
}

export function Board({ workspace, route }: ThingViewProps<typeof DeskKind, readonly [], InboxRoute>) {
	const { t } = useMessages(messages);
	const narrow = useNarrowViewport();
	const [bar, room] = useRowRoom();
	const { services, apart } = useServices(workspace);
	/** Gone with the page: next time, everything is there again. */
	const [filter, setFilter] = useState<Filter>({ ...NO_FILTER, limit: PAGE });
	const narrowTo = (part: Partial<Filter>) => setFilter((before) => ({ ...before, limit: PAGE, ...part }));
	const { view, words, limit } = filter;
	const ask = useMemo<SourceAsk>(() => ({ view, words, limit, people: [] }), [view, words, limit]);
	const sorting = useSorting();
	const errands = useErrands();
	const { answers, feeds } = useAnswers(workspace, services, () => ({ ask }), sorting.verdicts);
	/** Asked for apart: however old, all of it is on top. */
	const { answers: attention, feeds: more } = useAnswers(
		workspace,
		services,
		() => ({ ask: ATTENTION }),
		sorting.verdicts,
	);
	/** Each row that was seen: what a tab is called and where its answer goes out, also once it left the list. */
	const [known, setKnown] = useState<Readonly<Record<string, Row>>>({});
	useEffect(() => {
		const rows = [answers, attention].flatMap((all) =>
			Object.entries(all).flatMap(([source, each]) => each.rows.map((row) => ({ ...row, source }))),
		);
		setKnown((before) => ({
			...before,
			...Object.fromEntries(rows.map((row) => [paneName(row.source, row.id), row])),
		}));
	}, [answers, attention]);
	const [did, setDid] = useState<{
		readonly says: string;
		readonly act: Act | "closed";
		readonly undo?: () => Promise<void>;
		/** Put aside: what the person wants of all that its sender writes. */
		readonly more?: readonly { readonly act: "always" | "quiet"; readonly run: () => void }[];
	}>();
	useEffect(() => {
		if (did === undefined) return;
		const timer = setTimeout(() => setDid(undefined), 7_000);
		return () => clearTimeout(timer);
	}, [did]);

	const whole = useRef<HTMLDivElement>(null);
	/** On a phone a conversation takes the list's place: back from it, the list is where it was. */
	const place = useRef(0);
	const at = route.value;
	const shown = at.kind === "open" ? (paneName(at.source, at.id) as PaneId) : undefined;
	const [{ tree: kept }, keep] = usePageSlot(Tabs, workspace);
	const [leaving, setLeaving] = useState<PaneId>();
	// Looked at in one passing tab, until the person keeps it (Pi's own way: a double click on it).
	const tree =
		shown === undefined || shown === leaving || groupOf(kept, shown)?.active === shown
			? kept
			: openPending(kept, shown, groupsOf(kept)[0]!.paneGroup).tree;
	useEffect(() => {
		if (leaving !== undefined && leaving !== shown) setLeaving(undefined);
		if (!narrow && tree !== kept) keep({ tree } as Stored);
	}, [leaving, shown, narrow, tree, kept, keep]);
	/** Closed by the person, the next tab shows; done with (`done`), the list, as in Mail. */
	const close = (panes: readonly PaneId[], done = false) => {
		if (narrow || shown === undefined) return route.replace({ kind: "list" });
		const left = closePanes(tree, panes, shown);
		keep({ tree: left.tree } as Stored);
		const next = done && panes.includes(shown) ? undefined : left.focus;
		if (next === shown) return;
		setLeaving(shown);
		route.replace(next === undefined ? { kind: "list" } : { kind: "open", ...ofPane(next) });
	};
	useLayoutEffect(() => {
		if (!narrow || shown !== undefined || place.current === 0) return;
		scrollerOf(whole.current)?.scrollTo({ top: place.current, behavior: "instant" });
		place.current = 0;
	}, [narrow, shown]);
	// The keys work from the moment it shows.
	useEffect(() => {
		if (shown !== undefined && !whole.current?.contains(document.activeElement)) whole.current?.focus();
	}, [shown]);
	const doOther = useDo(services, answers);
	const doIt = async (row: Row, what: Exclude<Act, "ask">): Promise<() => Promise<void>> => {
		const errand = errands.of(row.source, row.id);
		// How it ended was seen; and what it was about is done with, if its service still has it.
		if (what === "done" && errand !== undefined && errand.ended > 0 && !errand.seen) {
			await errands.see(errand.id, true);
			const undo = await doOther(row, "done").catch(() => async () => undefined);
			return async () => {
				await undo();
				await errands.see(errand.id, false);
			};
		}
		if (what !== "important" && what !== "unimportant") return doOther(row, what).finally(sorting.again);
		const say = (important: boolean) => sorting.correct({ source: row.source, conversation: row.id, important });
		await say(what === "important");
		return () => say(what !== "important");
	};
	const failed = (act: Act | "closed") => (error: unknown) =>
		setDid({ act, says: error instanceof Error ? error.message : String(error) });
	/** What is being asked of an agent; a step of the page's history: Back closes it. */
	const [asking, setAsking] = useState<Row>();
	const sheet = useSheet();
	const askFor = (row: Row) => {
		setAsking(row);
		sheet.open("inbox-errand");
	};
	const askedOf = services.find(({ id }) => id === asking?.source);
	const asked =
		asking === undefined || askedOf === undefined || !sheet.isOpen("inbox-errand") ? null : (
			<ErrandSheet
				answer={answers[asking.source]}
				key={`${asking.source} ${asking.id}`}
				onClose={sheet.close}
				last={errands.last(asking.source)}
				onSend={async ({ who: whom, once, ...rest }) => {
					if (errands.give === undefined) throw new Error(t("askGone"));
					const { source, id: conversation, who, subject = "" } = asking;
					const { text, link, files = [] } = rest.given;
					const { name } = await errands.give({
						...{ id: once, source, conversation, whom, who, subject },
						...{ wants: rest.wants, draft: rest.draft },
						given: { text, files: [...files], ...(link === undefined ? {} : { link }) },
					});
					setDid({ act: "closed", says: t("didAsk", name) });
				}}
				row={asking}
				source={askedOf.source}
				workspace={workspace}
			/>
		);
	const act = (row: Row, what: Act) => (what === "ask" ? askFor(row) : actOn(row, what));
	const actOn = (row: Row, what: Exclude<Act, "ask">) =>
		void doIt(row, what).then(
			(undo) =>
				setDid({
					...{ act: what, says: t(DID[what]), undo },
					...(what === "done"
						? {
								more: (["always", "quiet"] as const)
									.filter((each) => (each === "quiet" ? row.acts : (row.also ?? [])).includes(each as never))
									.map((each) => ({ act: each, run: () => act(row, each) })),
							}
						: {}),
				}),
			failed(what),
		);
	/** Each is one of its own: what one refuses is said, and the others go. */
	const all = async (rows: readonly Row[]) => {
		const undos = await Promise.allSettled(rows.map((row) => doIt(row, "done")));
		const done = undos.flatMap((each) => (each.status === "fulfilled" ? [each.value] : []));
		setDid({
			act: "done",
			says: t("didAll", done.length, rows.length - done.length),
			undo: async () => {
				await Promise.all(done.map((undo) => undo()));
			},
		});
	};
	/** How many times the person asked for what is in sight: again, of one already open, is to look again. */
	const [look, setLook] = useState(1);
	const contentOf = (pane: PaneId) => {
		const { source, id } = ofPane(pane);
		const service = services.find((each) => each.id === source);
		return service === undefined ? null : (
			<Conversation
				account={answers[source]?.account}
				id={id}
				look={shown === pane ? look : 0}
				reach={at.kind === "open" && shown === pane ? at.reach : undefined}
				row={known[pane]}
				onAsk={askFor}
				errands={errands}
				draft={answers[source]?.draft}
				onClose={(done) => {
					close([pane], true);
					if (done !== undefined) setDid({ act: "closed", ...done });
				}}
				service={service}
				workspace={workspace}
			/>
		);
	};
	const list = (
		<List
			answers={answers}
			attention={attention}
			filter={filter}
			apart={apart}
			onAct={act}
			onAll={(rows) => void all(rows)}
			onFilter={narrowTo}
			onOpen={(row) => {
				const { source, id, reach, href } = row;
				// Gone to, it was seen: the link itself takes one there.
				if (href !== undefined) return void doIt(row, "done").catch(() => undefined);
				place.current = scrollerOf(whole.current)?.scrollTop ?? 0;
				setLook((before) => before + 1);
				route.go({ kind: "open", source, id, ...(reach === undefined ? {} : { reach }) });
			}}
			open={at.kind === "open" ? `${at.source} ${at.id}` : ""}
			services={services}
			sorting={sorting}
			workspace={workspace}
		/>
	);
	const note =
		did === undefined ? null : (
			<output className={styles.note} data-inbox-note={did.act}>
				<span>{did.says}</span>
				{(did.more ?? []).map(({ act, run }) => (
					<Button data-inbox-tell={act} density="compact" hierarchy="tertiary" key={act} onClick={run}>
						{t(act)}
					</Button>
				))}
				{did.undo === undefined ? null : (
					<Button
						data-inbox-undo=""
						density="compact"
						hierarchy="tertiary"
						onClick={() => {
							did.undo!().then(() => setDid(undefined), failed(did.act));
						}}
					>
						{t("undo")}
					</Button>
				)}
			</output>
		);
	const title = t("inbox");
	if (narrow)
		return (
			// biome-ignore lint/a11y/noStaticElementInteractions: its keys are short ways to the buttons in it.
			<div className={styles.phone} data-inbox-board="phone" onKeyDown={pressed} ref={whole} tabIndex={-1}>
				{feeds}
				{more}
				{shown === undefined ? null : (
					<div className={styles.back}>
						<IconButton
							aria-label={t("back")}
							data-inbox-back=""
							hierarchy="tertiary"
							onClick={() => route.go({ kind: "list" })}
						>
							<ArrowBackIcon />
						</IconButton>
						<span className={styles.muted}>{title}</span>
					</div>
				)}
				{shown === undefined ? list : contentOf(shown)}
				{asked}
				{note}
			</div>
		);
	// A tab of a service that is gone waits, out of sight, for it to come back.
	const there = panesOf(tree).filter((pane) => services.some(({ id }) => id === ofPane(pane).source));
	const panes = there.map((pane): Pane => {
		const { source } = ofPane(pane);
		const service = services.find((each) => each.id === source);
		const row = known[pane];
		return {
			pane,
			title: row === undefined ? (service?.title ?? "") : (row.subject ?? "") === "" ? row.who : row.subject!,
			closable: true,
			content: contentOf(pane),
			...(service === undefined ? {} : { icon: service.source.Icon }),
		};
	});
	/** The list has the whole width until something is opened. Its tabs are kept for the next one. */
	const reading = shown !== undefined && there.length > 0;
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: its keys are short ways to the buttons in it.
		<div className={styles.board} data-inbox-board="desktop" onKeyDown={pressed} ref={whole} tabIndex={-1}>
			{feeds}
			{more}
			{asked}
			<header
				className={styles.head}
				ref={bar}
				style={{ paddingInlineStart: room.start, paddingInlineEnd: room.end }}
			>
				{reading ? (
					<IconButton
						aria-label={t("back")}
						data-inbox-back=""
						density="compact"
						hierarchy="tertiary"
						onClick={() => route.go({ kind: "list" })}
						title={t("back")}
					>
						<ArrowBackIcon />
					</IconButton>
				) : null}
				<h2 className={styles.heading}>{title}</h2>
			</header>
			<div className={styles.sides} data-reading={reading ? "" : undefined}>
				<div className={styles.side}>
					{list}
					{note}
				</div>
				{reading ? (
					<div className={styles.open}>
						<PaneLayout
							focused={shown}
							onChange={(edit) =>
								keep((before) => ({ tree: applyPaneEdit(before.tree, edit) ?? before.tree }) as Stored)
							}
							onClose={close}
							onFocus={(pane, { by }) => {
								const next = { kind: "open", ...ofPane(pane) } as const;
								if (by === "tab") route.go(next);
								else route.replace(next);
							}}
							panes={panes}
							tree={tree}
						/>
					</div>
				) : null}
			</div>
		</div>
	);
}

/** The service's own view and, under it, what is always said the same way: from where an answer goes out, and to whom. */
function Conversation({
	service: { id: name, title, source },
	id,
	look,
	reach,
	row,
	account,
	workspace,
	onAsk,
	errands,
	draft,
	onClose,
}: {
	readonly errands: ErrandsHere;
	readonly draft: SourceAnswer["draft"];
	readonly onAsk: (row: Row) => void;
	readonly service: Service;
	readonly id: string;
	readonly look: number;
	readonly reach: string | undefined;
	readonly row: Row | undefined;
	readonly account: SourceAccount | undefined;
	readonly workspace: WorkspaceId;
	readonly onClose: ComponentProps<Service["source"]["View"]>["onClose"];
}) {
	const { t } = useMessages(messages);
	const from = row?.account ?? account;
	const errand = errands.of(name, id);
	const failed = (
		<p className={styles.pick} data-inbox-failed={name}>
			{t("failed")} {name === AGENTS ? <PiInboxLink request={id} workspace={workspace} /> : null}
		</p>
	);
	return (
		<div className={styles.conversation} data-inbox-conversation={name}>
			{errand === undefined || row === undefined ? null : (
				<ErrandBar
					errand={errand}
					errands={errands}
					key={errand.id}
					onAsk={() => onAsk(row)}
					onDraft={draft === undefined ? undefined : (text) => draft(id, text)}
				/>
			)}
			{name === AGENTS || row === undefined || errand !== undefined ? null : (
				<div className={styles.hand}>
					<Button data-inbox-ask="" density="compact" hierarchy="secondary" onClick={() => onAsk(row)}>
						<SmartToyIcon />
						{t("ask")}
					</Button>
				</div>
			)}
			<div className={styles.filled}>
				<Guard instead={failed} key={id} {...(name === AGENTS ? { onFail: requestsBroke } : {})}>
					<source.View
						id={id}
						look={look}
						{...(onClose === undefined ? {} : { onClose })}
						{...(reach === undefined ? {} : { reach })}
						workspace={workspace}
					/>
				</Guard>
			</div>
			{/* A mail says from whom and to whom in its own editor: they may be others than those of its row. */}
			{source.answers === false ? (
				<p className={styles.from} data-inbox-via={name}>
					<source.Icon />
					<span>{t("cantAnswer", title)}</span>
				</p>
			) : source.asides === true || name === MAIL.id || row === undefined || from === undefined ? null : (
				<p className={styles.from} data-inbox-via={name}>
					<source.Icon />
					<span>
						{t("goesOut", title, [from.name, from.address].filter(Boolean).join(" · "))}{" "}
						<b>{t("goesTo", row.who)}</b>
					</span>
				</p>
			)}
		</div>
	);
}
