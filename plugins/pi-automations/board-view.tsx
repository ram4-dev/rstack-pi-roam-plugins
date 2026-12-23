// The section: the list and what the person opened from it, each a tab of Pi's own pane layout, as a session's views
// are. The address says which shows. On a phone the list, or one automation over the whole screen with a way back.

import { Button, IconButton } from "@earendil-works/elanor-react";
import {
	type Context,
	type IdOf,
	MyMarks,
	mayMake,
	PI_WORKSPACE,
	type ThingId,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import {
	AddIcon,
	ArrowBackIcon,
	ConfirmSheet,
	ErrorLine,
	type ThingViewProps,
	useAction,
	useHeld,
	useMessages,
	useNarrowViewport,
	usePageSlot,
	useSelection,
	useTargetNames,
	useThing,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { type Pane, type PaneId, PaneLayout, panesOf } from "@earendil-works/pi-roam/v1/web/layout";
import { useEffect, useRef, useState } from "react";
import { AutomationDetail } from "./automation-detail.tsx";
import { AutomationForm } from "./automation-form.tsx";
import styles from "./automations.module.css";
import { BoardList } from "./board-list.tsx";
import type { BoardRoute } from "./board-route.ts";
import { type AutomationId, AutomationKind, Automations, DeskKind, SeenAt } from "./contract.ts";
import { type Draft, Drafts } from "./draft.ts";
import { AutomationIcon } from "./icon.tsx";
import { messages } from "./messages.ts";
import { useRowRoom } from "./row-room.ts";
import { useDesk } from "./rows.tsx";
import { ALL, arranged, NEW, OpenTabs, paneOf, routeOf, saved, type Tabs, without, withRoute } from "./tabs.ts";

const MAKES = ["makes"] as const;
const INFO = ["info"] as const;
const NOTHING = [] as const;
const CARD = ["card", "name"] as const;
type DeskId = IdOf<typeof DeskKind>;

/** An open automation's tab is named by its id. */
const paneFor = (thing: ThingId) => thing as string as PaneId;
const thingOf = (pane: PaneId) => pane as string as ThingId;

export function Board({ held, workspace, route }: ThingViewProps<typeof DeskKind, readonly ["desk"], BoardRoute>) {
	const { t } = useMessages(messages);
	const narrow = useNarrowViewport();
	const list = useSelection(Automations, { workspace });
	const place = useWorkspace(workspace, MAKES);
	const deskId = useDesk(workspace) as DeskId | undefined;
	const pi = useWorkspace(PI_WORKSPACE, INFO);
	const root = pi.kind === "ready" ? pi.held.data.info.workspace : undefined;
	// Its switches are for all of Pi: asked of the desk where it lives, as a place below gives at most a Participant's.
	const desk = useThing(DeskKind, root ?? workspace, root === undefined ? undefined : deskId, NOTHING);
	const [kept, keep] = usePageSlot(OpenTabs, workspace);
	const [drafts, setDrafts] = usePageSlot(Drafts, workspace);
	const [bar, room] = useRowRoom();
	const [closing, setClosing] = useState<readonly PaneId[]>();
	// Whether this page went from the list to what shows: then the way back is a step back.
	const stepped = useRef(false);

	const shown = paneOf(route.value);
	// Just closed, and the address still names it until it moves on: not opened again meanwhile.
	const [leaving, setLeaving] = useState<PaneId>();
	const tabs = leaving === shown ? kept : withRoute(kept, route.value);
	useEffect(() => {
		if (leaving !== undefined && leaving !== shown) setLeaving(undefined);
	}, [leaving, shown]);
	useEffect(() => {
		if (!narrow && tabs !== kept) keep(tabs as typeof kept);
	}, [narrow, tabs, kept, keep]);
	// Opened from the list or an address, its tab may be past the band's edge.
	const board = useRef<HTMLDivElement>(null);
	useEffect(() => {
		board.current
			?.querySelector(`[data-pane-tab="${CSS.escape(shown)}"]`)
			?.scrollIntoView({ block: "nearest", inline: "nearest" });
	}, [shown]);
	const opened = panesOf(tabs.tree)
		.filter((pane) => pane !== ALL && pane !== NEW)
		.map(thingOf);
	const names = useTargetNames({ things: opened, at: workspace });

	const draftOf = (pane: PaneId): Draft | null => drafts[pane] ?? null;
	const setDraft = (pane: PaneId, draft: Draft | null) =>
		setDrafts((before) => {
			const { [pane]: _before, ...others } = before;
			return draft === null ? others : { ...others, [pane]: draft };
		});
	const at = (pane: PaneId, of: Tabs = tabs) => routeOf(pane, of, draftOf(pane) !== null);
	const go = (to: BoardRoute) => {
		stepped.current = shown === ALL;
		route.go(to);
	};
	/** Closes tabs; the one shown gives its place to the next. */
	const drop = (panes: readonly PaneId[]) => {
		const left = without(tabs, panes, shown);
		for (const pane of panes) setDraft(pane, null);
		keep(left.tabs as typeof kept);
		if (left.shown === shown) return;
		setLeaving(shown);
		route.replace(at(left.shown, left.tabs));
	};
	/** On a phone, back to the list: a step back where it was the step before. */
	const leave = () => {
		if (stepped.current) history.back();
		else route.replace({ kind: "list" });
	};
	const close = (panes: readonly PaneId[]) => {
		if (panes.some((pane) => draftOf(pane) !== null)) setClosing(panes);
		else if (narrow) leave();
		else drop(panes);
	};
	const offers = place.kind === "ready" && mayMake(place.held.data.makes, AutomationKind);
	const nameOf = (pane: PaneId) => {
		if (pane === ALL) return t("all");
		return pane === NEW ? t("newAutomation") : (names.things.get(thingOf(pane))?.name ?? t("automation"));
	};
	const titleOf = (pane: PaneId) => (draftOf(pane) === null ? nameOf(pane) : t("unsaved", nameOf(pane)));
	const contentOf = (pane: PaneId) => {
		if (pane === ALL)
			return (
				<BoardList
					desk={held.data.desk}
					edit={desk.kind === "ready" ? desk.held.can.edit : undefined}
					list={list}
					onNew={offers ? () => go({ kind: "new" }) : undefined}
					onOpen={({ row, parent }) =>
						go({ kind: "one", place: parent, thing: row, edit: draftOf(paneFor(row)) !== null })
					}
					onRemoved={(things) => drop(things.map(paneFor))}
				/>
			);
		const form = { draft: draftOf(pane), onDraft: (draft: Draft | null) => setDraft(pane, draft) };
		const { minMinutes } = held.data.desk;
		if (pane === NEW)
			return (
				<AutomationForm
					{...form}
					minMinutes={minMinutes}
					onCancel={() => close([pane])}
					onDone={(thing) => {
						if (!narrow) keep(saved(tabs, thing, workspace) as typeof kept);
						route.replace({ kind: "one", place: workspace, thing, edit: false });
					}}
					workspace={workspace}
				/>
			);
		const thing = thingOf(pane);
		const own = shown === pane && route.value.kind === "one" ? route.value : undefined;
		// Where it lives now, moved or not since it was opened.
		const home = names.things.get(thing)?.workspace ?? own?.place ?? (tabs.places[pane] as WorkspaceId);
		return (
			<Opened
				edit={own?.edit ?? draftOf(pane) !== null}
				form={form}
				key={pane}
				minMinutes={minMinutes}
				onClose={() => (narrow ? leave() : drop([pane]))}
				onEdit={(edit) => route.replace({ kind: "one", place: home, thing, edit })}
				place={home}
				root={workspace}
				seen={shown === pane}
				thing={thing}
			/>
		);
	};
	const confirm =
		closing === undefined ? null : (
			<Question
				act={t("closeAnyway")}
				data={{ "data-automations-unsaved": "" }}
				onAgreed={() => {
					if (!narrow) return drop(closing);
					for (const pane of closing) setDraft(pane, null);
					leave();
				}}
				onClose={() => setClosing(undefined)}
				text={t("unsavedText")}
				title={t("unsavedTitle")}
			/>
		);
	if (narrow)
		return (
			<div className={styles.phone} data-automations-board="phone">
				{shown === ALL ? null : (
					<div className={styles.back}>
						<IconButton
							aria-label={t("backToAll")}
							data-automations-back=""
							hierarchy="tertiary"
							onClick={() => close([shown])}
							title={t("backToAll")}
						>
							<ArrowBackIcon />
						</IconButton>
						<span className={styles.backTitle}>{t("all")}</span>
					</div>
				)}
				{contentOf(shown)}
				{confirm}
			</div>
		);
	const panes = panesOf(tabs.tree).map(
		(pane): Pane => ({
			pane,
			title: titleOf(pane),
			closable: pane !== ALL,
			content: (
				<div className={styles.pane} data-automations-pane={pane}>
					{contentOf(pane)}
				</div>
			),
			...(pane === ALL ? { icon: AutomationIcon } : {}),
		}),
	);
	return (
		<div className={styles.board} data-automations-board="desktop" ref={board}>
			<header
				className={styles.title}
				ref={bar}
				style={{ paddingInlineStart: room.start, paddingInlineEnd: room.end }}
			>
				<h2 className={styles.heading}>{t("automations")}</h2>
			</header>
			<div className={styles.panes}>
				<PaneLayout
					focused={shown}
					groupEnd={() =>
						offers ? (
							<IconButton
								aria-label={t("newAutomation")}
								data-automations-tab-new=""
								density="compact"
								hierarchy="tertiary"
								onClick={() => go({ kind: "new" })}
								title={t("newAutomation")}
							>
								<AddIcon />
							</IconButton>
						) : null
					}
					onChange={(edit) => keep((before) => arranged(before, edit) as typeof kept)}
					onClose={close}
					onFocus={(pane, { by }) => (by === "tab" ? go(at(pane)) : route.replace(at(pane)))}
					panes={panes}
					tree={tabs.tree}
				/>
			</div>
			{confirm}
		</div>
	);
}

/** One automation, or its form. */
function Opened({
	root,
	place,
	thing,
	edit,
	form,
	minMinutes,
	seen,
	onEdit,
	onClose,
}: {
	readonly root: WorkspaceId;
	readonly place: WorkspaceId;
	readonly thing: ThingId;
	readonly edit: boolean;
	readonly form: { readonly draft: Draft | null; readonly onDraft: (draft: Draft | null) => void };
	readonly minMinutes: number;
	/** Whether it is the one the person looks at. */
	readonly seen: boolean;
	readonly onEdit: (on: boolean) => void;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const at = useWorkspace(place, NOTHING);
	const move = at.kind === "ready" ? at.held.can.move : undefined;
	const rename = at.kind === "ready" ? at.held.can.rename : undefined;
	const hold = useThing(AutomationKind, place, thing as AutomationId, CARD);
	const failed = hold.kind === "ready" ? hold.held.data.card.runs.find(({ state }) => state === "failed") : undefined;
	useSeen(place, thing, seen ? (failed?.ended ?? undefined) : undefined);
	const [removing, setRemoving] = useState<string>();
	const content = () => {
		if (hold.kind === "loading") return null;
		if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
		if (hold.kind === "unavailable")
			return (
				<div className={styles.detail} data-automation-gone="">
					<p className={styles.muted}>{t("gone")}</p>
					<Button hierarchy="secondary" onClick={onClose}>
						{t("close")}
					</Button>
				</div>
			);
		if (edit && hold.held.can.edit !== undefined)
			return (
				<AutomationForm
					{...form}
					held={hold.held}
					minMinutes={minMinutes}
					onCancel={() => {
						form.onDraft(null);
						onEdit(false);
					}}
					onDone={() => onEdit(false)}
					onRename={rename === undefined ? undefined : (name, ctx) => rename.renameThing({ thing, name }, ctx)}
					workspace={root}
				/>
			);
		const { name } = hold.held.data;
		return (
			<AutomationDetail
				held={hold.held}
				onEdit={() => onEdit(true)}
				onRemove={move === undefined ? undefined : () => setRemoving(name)}
			/>
		);
	};
	return (
		<>
			{content()}
			{/* Here, not in what it removes: that goes first. */}
			{removing === undefined || move === undefined ? null : (
				<Question
					act={t("remove")}
					onAgreed={onClose}
					onClose={() => setRemoving(undefined)}
					onConfirm={(ctx) => move.removeThing({ thing }, ctx)}
					text={t("removeText")}
					title={t("removeTitle", removing)}
				/>
			)}
		</>
	);
}

/**
 * Asks before something is lost. `onAgreed` runs once the question is off the page: it is a step of the history of its
 * own, so an address changed under it would be taken back as it closes.
 */
function Question({
	onConfirm,
	onAgreed,
	onClose,
	...asked
}: {
	readonly title: string;
	readonly text: string;
	readonly act: string;
	readonly data?: Readonly<Record<`data-${string}`, string>>;
	readonly onConfirm?: (ctx: Context) => Promise<unknown>;
	readonly onAgreed: () => void;
	readonly onClose: () => void;
}) {
	const agreed = useRef(false);
	return (
		<ConfirmSheet
			{...asked}
			danger
			onClose={() => {
				onClose();
				if (agreed.current) onAgreed();
			}}
			onConfirm={async (ctx) => {
				await onConfirm?.(ctx);
				agreed.current = true;
			}}
		/>
	);
}

/** Notes that the person saw `thing` fail at `failedAt`: the bar asks nothing more about that one. */
function useSeen(place: WorkspaceId, thing: ThingId, failedAt: number | undefined): void {
	const marks = useHeld(MyMarks, failedAt === undefined ? undefined : {}, NOTHING);
	const plain = marks.kind === "ready" ? marks.held.plain : undefined;
	const { overlap } = useAction(marks.kind === "ready" ? marks.held : undefined);
	useEffect(() => {
		if (plain === undefined || failedAt === undefined) return;
		void overlap((ctx) => plain.set({ workspace: place, row: thing, mark: SeenAt.name, value: failedAt }, ctx));
	}, [plain, overlap, place, thing, failedAt]);
}
