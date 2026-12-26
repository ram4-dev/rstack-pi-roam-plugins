// The section: the list and what the person opened from it, each a tab of Pi's own pane layout. On a phone the list, or
// one conversation over the whole screen with a way back.

import { Button, IconButton } from "@earendil-works/elanor-react";
import {
	ArrowBackIcon,
	type ThingViewProps,
	useAction,
	useMessages,
	useNarrowViewport,
	usePageSlot,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { type Pane, type PaneId, PaneLayout, panesOf } from "@earendil-works/pi-roam/v1/web/layout";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { Accounts } from "./accounts.tsx";
import { MailAgentParts } from "./agent-parts.web.ts";
import { Composer } from "./composer.tsx";
import type { DeskKind, Letter, LetterLine } from "./contract.ts";
import { FIRST, type Filter, List } from "./list.tsx";
import styles from "./mail.module.css";
import { messages } from "./messages.ts";
import { Outbox } from "./outbox.tsx";
import { MailIcon } from "./parts.tsx";
import type { Kind } from "./provider-kinds.ts";
import { type MailRoute, threadId } from "./route.ts";
import { useRowRoom } from "./row-room.ts";
import { parsed, SOURCE } from "./scope.ts";
import { SenderChoice } from "./sender-choice.tsx";
import { arranged, LIST, OpenTabs, paneOf, routeOf, showing, without } from "./tabs.ts";
import { type Done, ThreadView } from "./thread.tsx";
import { useConnect, useLookAgain, useTongue } from "./use-mail.ts";

/** What a key presses, in the pane shown. */
const KEYS: Readonly<Record<string, string>> = {
	"/": "[data-mail-search]",
	e: "[data-mail-act=archive]",
	"#": "[data-mail-act=trash]",
	u: "[data-mail-act=unread]",
	s: "[data-mail-act=star]",
	c: "[data-mail-write]",
};
/** On the message read last. */
const ANSWERS: Readonly<Record<string, string>> = { r: "answer", a: "all", f: "forward" };

function pressed(event: KeyboardEvent<HTMLElement>): void {
	const { key, currentTarget, target } = event;
	if (event.ctrlKey || event.metaKey || event.altKey) return;
	if (
		target instanceof Element &&
		target.closest(
			"input, textarea, [contenteditable], [role=combobox], [role=listbox], [role=dialog], [role=alertdialog]",
		) !== null
	)
		return;
	const shown = [...currentTarget.querySelectorAll<HTMLElement>("[data-mail-pane]")].find((pane) =>
		pane.checkVisibility(),
	);
	if (key === "j" || key === "k") {
		const rows = [...(shown?.querySelectorAll<HTMLElement>("[data-mail-row]") ?? [])];
		const at = rows.indexOf(document.activeElement as HTMLElement);
		rows[Math.min(Math.max(at + (key === "j" ? 1 : -1), 0), rows.length - 1)]?.focus();
		return;
	}
	const found = KEYS[key];
	const how = ANSWERS[key];
	const element =
		how !== undefined
			? [...(shown?.querySelectorAll<HTMLElement>(`[data-mail-answer=${how}]`) ?? [])].at(-1)
			: found === undefined
				? null
				: ((shown ?? currentTarget).querySelector<HTMLElement>(found) ??
					currentTarget.querySelector<HTMLElement>(found));
	if (element == null) return;
	event.preventDefault();
	if (key === "/") element.focus();
	else element.click();
}

export function Board({
	held,
	workspace,
	route,
}: ThingViewProps<typeof DeskKind, readonly ["mine", "letters"], MailRoute>) {
	const { t } = useMessages(messages);
	const narrow = useNarrowViewport();
	const { connect, isRoot } = useConnect(workspace);
	const [kept, keep] = usePageSlot(OpenTabs, workspace);
	const [filter, setFilter] = useState<Filter>(FIRST);
	/** The subject each tab was opened by, until it says its own. */
	const [names, setNames] = useState<Readonly<Record<string, string>>>({});
	/** The kind of account chosen in the list, for the form to open on. */
	const [adding, setAdding] = useState<Kind>();
	const action = useAction();
	const [done, setDone] = useState<Done>();
	/** The new ones this page began, by what they started as. */
	const [begun, setBegun] = useState<Readonly<Record<string, Letter>>>({});
	const tongue = useTongue();
	const compose = () =>
		void action.run(async (ctx) => {
			const letter = await held.can.write!.begin({ account: filter.account, how: "new", ...tongue }, ctx);
			if ("kind" in letter) return;
			setBegun((before) => ({ ...before, [letter.id]: letter }));
			route.go({ kind: "letter", id: letter.id });
		});
	const seeLetter = ({ id, home, thread, subject }: LetterLine) => {
		if (thread === "" || !held.data.mine.accounts.some((each) => each.id === home))
			return route.go({ kind: "letter", id });
		const of = threadId(home, thread);
		setNames((before) => ({ ...before, [of]: subject }));
		route.go({ kind: "thread", id: of });
	};
	useLookAgain(held.can.read?.refresh);
	const parts = useRegistry(MailAgentParts);
	const [bar, room] = useRowRoom();
	const whole = useRef<HTMLDivElement>(null);
	const shown = paneOf(route.value);
	// Just closed, and the address still names it until it moves on: not opened again meanwhile.
	const [leaving, setLeaving] = useState<PaneId>();
	const tree = leaving === shown ? kept.tree : showing(kept.tree, shown);
	useEffect(() => {
		if (leaving !== undefined && leaving !== shown) setLeaving(undefined);
	}, [leaving, shown]);
	useEffect(() => {
		if (!narrow && tree !== kept.tree) keep({ tree } as typeof kept);
	}, [narrow, tree, kept, keep]);
	// The keys work from the moment it shows.
	useEffect(() => {
		if (shown !== undefined && !whole.current?.contains(document.activeElement)) whole.current?.focus();
	}, [shown]);
	/** Closed by the person, the next tab shows; done with (`done`), the list. */
	const close = (panes: readonly PaneId[], done = false) => {
		if (narrow) return route.replace({ kind: "list" });
		const left = without(tree, panes, shown);
		keep({ tree: left.tree } as typeof kept);
		const next = done && panes.includes(shown) ? LIST : left.shown;
		if (next === shown) return;
		setLeaving(shown);
		route.replace(routeOf(next));
	};
	const contentOf = (pane: PaneId) => {
		const at = routeOf(pane);
		if (at.kind === "list")
			return (
				<List
					agents={parts === undefined ? undefined : <parts.Count look="count" workspace={workspace} />}
					onAgents={() => route.go({ kind: "agents" })}
					canAdd={connect !== undefined}
					filter={filter}
					held={held}
					onAccounts={(kind) => {
						setAdding(kind);
						route.go({ kind: "accounts" });
					}}
					onDone={setDone}
					onLetter={seeLetter}
					onWrite={compose}
					writing={action.pending}
					onFilter={setFilter}
					onOpen={({ account, thread, subject }) => {
						const id = threadId(account, thread);
						setNames((before) => ({ ...before, [id]: subject }));
						route.go({ kind: "thread", id });
					}}
				/>
			);
		if (at.kind === "accounts") {
			const again = route.value.kind === "accounts" ? route.value.again : undefined;
			return (
				<Accounts
					adding={adding}
					again={again}
					// Drawn again once the accounts are known: which one it is about is found among them.
					key={`${adding ?? ""} ${again ?? ""} ${held.data.mine.ready}`}
					connect={connect}
					held={held}
					isRoot={isRoot}
					onConnected={() => close([pane], true)}
					workspace={workspace}
				/>
			);
		}
		if (at.kind === "agents")
			return parts === undefined ? null : (
				<parts.Overview
					onOpen={(source, scope, name) => {
						const of = source === SOURCE ? parsed(scope) : undefined;
						if (of?.kind !== "thread") return;
						const id = threadId(of.account, of.id);
						setNames((before) => ({ ...before, [id]: name }));
						route.go({ kind: "thread", id });
					}}
					workspace={workspace}
				/>
			);
		if (at.kind === "letter")
			return (
				<div className={styles.form}>
					<Composer
						begun={begun[at.id]}
						focus={1}
						held={held}
						id={at.id}
						key={at.id}
						onGone={() => close([pane], true)}
					/>
				</div>
			);
		return (
			<ThreadView
				workspace={workspace}
				held={held}
				id={at.id}
				key={at.id}
				onClose={() => close([pane], true)}
				onDone={setDone}
				// Its tab is called by it also when it wasn't opened from the list: the page was loaded again, or it is another.
				onName={(subject) =>
					setNames((before) => (before[at.id] === subject ? before : { ...before, [at.id]: subject }))
				}
				place={filter.words.trim() === "" ? filter.place : ""}
				seen={shown === pane}
			/>
		);
	};
	const titleOf = (pane: PaneId) => {
		const at = routeOf(pane);
		if (at.kind === "list") return t("inbox");
		if (at.kind === "accounts") return t("accounts");
		if (at.kind === "agents") return t("agents");
		if (at.kind === "letter") return held.data.letters.find(({ id }) => id === at.id)?.subject || t("newMail");
		return names[at.id] || t("mail");
	};
	const undo = (of: NonNullable<Done["undo"]>) =>
		void action.run(async (ctx) => {
			const undone = await held.can.read!.undo(of, ctx);
			setDone(undone ? undefined : { says: "tooLate" });
		});
	const at = routeOf(shown);
	const noted =
		done === undefined ? null : (
			<output className={styles.note} data-mail-note={done.says}>
				<span>{t(done.says)}</span>
				{done.of === undefined ? null : (
					<>
						<SenderChoice {...done.of} held={held} />
						<Button
							data-mail-undo=""
							density="compact"
							hierarchy="tertiary"
							onClick={() =>
								void action.run(async (ctx) => {
									await held.can.read!.act({ ...done.of!, place: "inbox", act: "unread" }, ctx);
									await held.can.read!.settle({ ...done.of!, done: false }, ctx);
									setDone(undefined);
								})
							}
						>
							{t("undo")}
						</Button>
					</>
				)}
				{done.undo === undefined ? null : (
					<Button data-mail-undo="" density="compact" hierarchy="tertiary" onClick={() => undo(done.undo!)}>
						{t("undo")}
					</Button>
				)}
			</output>
		);
	const said = (
		<div className={styles.notes}>
			<Outbox
				held={held}
				onSee={seeLetter}
				open={({ id, home, thread }) =>
					(at.kind === "letter" && at.id === id) || (at.kind === "thread" && at.id === threadId(home, thread))
				}
			/>
			{noted}
		</div>
	);
	useEffect(() => {
		if (done === undefined) return;
		// A little less than the server waits (`UNDO_MS`): the button never comes late.
		const timer = setTimeout(() => setDone(undefined), 7_000);
		return () => clearTimeout(timer);
	}, [done]);
	if (narrow)
		return (
			// biome-ignore lint/a11y/noStaticElementInteractions: its keys are short ways to the buttons in it.
			<div className={styles.phone} data-mail-board="phone" onKeyDown={pressed} ref={whole} tabIndex={-1}>
				{shown === LIST ? null : (
					<div className={styles.back}>
						<IconButton
							aria-label={t("backToList")}
							data-mail-back=""
							hierarchy="tertiary"
							onClick={() => route.go({ kind: "list" })}
							title={t("backToList")}
						>
							<ArrowBackIcon />
						</IconButton>
						<span className={styles.muted}>{t("inbox")}</span>
					</div>
				)}
				<div data-mail-pane={shown}>{contentOf(shown)}</div>
				{said}
			</div>
		);
	const panes = panesOf(tree).map(
		(pane): Pane => ({
			pane,
			title: titleOf(pane),
			closable: pane !== LIST,
			content: (
				<div className={styles.pane} data-mail-pane={pane}>
					{contentOf(pane)}
				</div>
			),
			...(pane === LIST ? { icon: MailIcon } : {}),
		}),
	);
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: its keys are short ways to the buttons in it.
		<div className={styles.board} data-mail-board="desktop" onKeyDown={pressed} ref={whole} tabIndex={-1}>
			<header
				className={styles.head1}
				ref={bar}
				style={{ paddingInlineStart: room.start, paddingInlineEnd: room.end }}
			>
				<h2 className={styles.heading}>{t("mail")}</h2>
			</header>
			<div className={styles.panes}>
				<PaneLayout
					focused={shown}
					onChange={(edit) => keep((before) => ({ tree: arranged(before.tree, edit) }) as typeof kept)}
					onClose={close}
					onFocus={(pane, { by }) => (by === "tab" ? route.go(routeOf(pane)) : route.replace(routeOf(pane)))}
					panes={panes}
					tree={tree}
				/>
			</div>
			{said}
		</div>
	);
}
