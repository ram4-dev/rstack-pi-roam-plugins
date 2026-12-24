// A captain's place: its own session's chat, and its plan and crew beside it (on a phone, one or the other).

import { Button, IconButton, SegmentedControl, Text } from "@earendil-works/elanor-react";
import { nul, type SessionId, str, union } from "@earendil-works/pi-roam/v1";
import {
	DockToRightIcon,
	ErrorLine,
	NotAvailable,
	plugin,
	useMessages,
	useNarrowViewport,
	usePageSlot,
	useWorkspace,
	type WorkspaceViewProps,
} from "@earendil-works/pi-roam/v1/web";
import { useTitleRow, widestFree } from "@earendil-works/pi-roam/v1/web/chrome";
import { SessionFrame } from "@earendil-works/pi-roam/v1/web/coding";
import { markOf, reasonOf, SessionMark } from "@earendil-works/pi-roam/v1/web/sessions";
import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import styles from "./captains.module.css";
import { CaptainOwnIcon } from "./icon.tsx";
import { IconPicker } from "./icon-picker.tsx";
import { type CaptainRoute, LIST } from "./issue-route.ts";
import { LOGBOOK_READ, LogbookPanel, type OpenIssue } from "./logbook-panel.tsx";
import { CaptainMap } from "./map-view.tsx";
import { messages } from "./messages.ts";
import { type Peek, usePeek } from "./peek.ts";
import { captainsPlugin } from "./plugin.ts";
import { endSign, movedBy, slide } from "./slide.ts";
import { useLogbook } from "./use-logbook.ts";

const INFO = ["info"] as const;
const ACTIVITY = ["activity"] as const;
const NO_ROOM = { start: 0, end: 0 };

/**
 * Whether the person hid the panel beside a captain's chat, on this device, as the sidebar's own choice: `null` shown,
 * else the issue open in it then (`""` the list). So a reload keeps it hidden, and a link to another issue shows it.
 */
const Hidden = plugin(captainsPlugin.name).pageSlot<string | null>("panel-hidden", {
	initial: null,
	stored: { version: 1, schema: union([str(), nul()]) },
});

/**
 * The room to leave at the header's ends, in pixels: it stands in the window's title row, where the page has items of
 * its own (the account, a collapsed sidebar's button). None where the page draws no such row.
 */
function useRowRoom(): readonly [(element: HTMLElement | null) => void, typeof NO_ROOM] {
	const row = useTitleRow();
	const [bar, setBar] = useState<HTMLElement | null>(null);
	const [room, setRoom] = useState(NO_ROOM);
	useLayoutEffect(() => {
		if (row === null || bar === null) return setRoom(NO_ROOM);
		const measure = () => {
			const box = bar.getBoundingClientRect();
			const free = widestFree(row.free(), box.left, box.right);
			const next = free === undefined ? NO_ROOM : { start: free.left - box.left, end: box.right - free.right };
			setRoom((before) => (before.start === next.start && before.end === next.end ? before : next));
		};
		measure();
		const sized = new ResizeObserver(measure);
		sized.observe(bar);
		const stop = row.watch(measure);
		return () => {
			sized.disconnect();
			stop();
		};
	}, [row, bar]);
	return [setBar, room];
}

/** Escape, while `on`: not the one that closes a dialog or a menu over the page. */
function useEscape(on: boolean, leave: () => void): void {
	const latest = useRef(leave);
	latest.current = leave;
	useEffect(() => {
		if (!on) return;
		const press = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
			const at = event.target instanceof Element ? event.target : null;
			if (at?.closest('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]')) return;
			event.preventDefault();
			latest.current();
		};
		document.addEventListener("keydown", press);
		return () => document.removeEventListener("keydown", press);
	}, [on]);
}

/** What the captain's own session is doing. */
function Status({ session }: { readonly session: SessionId }) {
	const hold = useWorkspace(session, ACTIVITY);
	if (hold.kind !== "ready") return null;
	const { attention, summary } = hold.held.data.activity;
	const row = { attention, summary, marks: {} };
	const status = markOf(row);
	return status === "idle" ? null : <SessionMark reason={reasonOf(row)} status={status} />;
}

export function CaptainScreen({ workspace, route }: WorkspaceViewProps<readonly [], CaptainRoute>) {
	const { t } = useMessages(messages);
	const narrow = useNarrowViewport();
	const [picking, setPicking] = useState(false);
	const [hidden, setHidden] = usePageSlot(Hidden);
	// On a phone: the plan's tab in the place of the chat's.
	const [plan, setPlan] = useState(route.value.issue !== null);
	const thing = useLogbook(workspace, LOGBOOK_READ);
	const place = useWorkspace(workspace, INFO);
	const name = place.kind === "ready" ? place.held.data.info.name : "";
	const [bar, room] = useRowRoom();
	// Whether this page made the step to full screen: a link or a reload may start in it.
	const stepped = useRef(false);
	const isFull = route.value.full && route.value.issue !== null && !narrow;
	useEffect(() => {
		if (!isFull) stepped.current = false;
	}, [isFull]);
	const leave = useRef<() => void>(undefined);
	useEscape(isFull, () => leave.current?.());
	const side = useRef<HTMLElement>(null);
	const peek = usePeek(() => side.current, route.value.issue !== null);
	// The issues opened in a panel only looked at: none of them fixes it.
	const looked = useRef(new Set<string>());
	useEscape(peek.peeking && !isFull, () => {
		// The focus goes with what had it: it goes on in the page, not in what is away.
		if (side.current?.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
		peek.end();
	});
	if (thing.kind === "unavailable") return <NotAvailable />;
	if (thing.kind === "failed") return <ErrorLine text={thing.error} />;
	if (thing.kind === "loading") return null;
	const { captain } = thing.held.data.book;
	const { issue, full, map } = route.value;
	// On a phone the panel is as wide as the screen already.
	const whole = full && issue !== null && !narrow;
	// Full screen is a step of its own: Back, Escape and the button all return to where it was asked for.
	const setFull = (next: boolean) => {
		if (next) {
			stepped.current = true;
			route.go({ issue, full: true, map });
		} else if (stepped.current) history.back();
		else route.replace({ issue, full: false, map });
	};
	const setMap = (next: boolean) => {
		if (narrow) setPlan(false);
		if (next !== map) route.go({ issue: narrow ? null : issue, full: false, map: next });
	};
	const linked = issue !== null && issue !== hidden && !looked.current.has(issue);
	/**
	 * Whether the panel has its place beside the chat (on a phone, in the place of it). The map shows the issues itself, so
	 * beside it the panel is there for an open one alone.
	 */
	const fixed = narrow ? plan : map ? issue !== null : hidden === null || linked;
	const peeking = peek.peeking && !narrow && !fixed;
	const shown = fixed || whole;
	leave.current = () => setFull(false);
	const label = t(shown ? "hidePlan" : "showPlan");
	const togglePlan = () => {
		peek.end();
		looked.current.clear();
		if (map) return issue === null ? undefined : route.replace({ ...LIST, map });
		setHidden(shown ? (issue ?? "") : null);
		if (whole) route.replace({ issue, full: false, map });
	};
	const opened: OpenIssue = {
		issue,
		open: (next) => {
			if (peeking) {
				looked.current.add(next);
				setHidden(next);
			}
			if (narrow) setPlan(true);
			route.go({ issue: next, full: false, map });
		},
		frame: {
			full: whole,
			onBack: () => route.replace({ ...LIST, map }),
			onFull: narrow ? undefined : setFull,
		},
	};
	return (
		<div className={styles.screen} data-captain-screen={workspace}>
			<header
				className={styles.bar}
				ref={bar}
				style={{ paddingInlineStart: room.start, paddingInlineEnd: room.end }}
			>
				<IconButton
					aria-label={t("changeIcon")}
					data-captain-change-icon=""
					disabled={thing.held.can.edit === undefined}
					hierarchy="tertiary"
					onClick={() => setPicking(true)}
					title={t("changeIcon")}
				>
					<CaptainOwnIcon workspace={workspace} />
				</IconButton>
				{narrow ? null : <h2 className={styles.name}>{name}</h2>}
				{captain === null ? null : <Status session={captain} />}
				<div className={styles.end}>
					{narrow ? (
						<>
							<Button
								aria-pressed={!plan && !map}
								hierarchy={plan || map ? "tertiary" : "secondary"}
								onClick={() => setMap(false)}
							>
								{t("chat")}
							</Button>
							<Button
								aria-pressed={!plan && map}
								data-captain-view="map"
								hierarchy={plan || !map ? "tertiary" : "secondary"}
								onClick={() => setMap(true)}
							>
								{t("map")}
							</Button>
							<Button
								aria-pressed={plan}
								data-captain-panel="plan"
								hierarchy={plan ? "secondary" : "tertiary"}
								onClick={() => setPlan(true)}
							>
								{t("plan")}
							</Button>
						</>
					) : (
						<>
							<SegmentedControl.Root<"chat" | "map">
								aria-label={t("view")}
								density="compact"
								onValueChange={([next]) => {
									if (next !== undefined) setMap(next === "map");
								}}
								value={[map ? "map" : "chat"]}
							>
								<SegmentedControl.Item data-captain-view="chat" value="chat">
									{t("chat")}
								</SegmentedControl.Item>
								<SegmentedControl.Item data-captain-view="map" value="map">
									{t("map")}
								</SegmentedControl.Item>
							</SegmentedControl.Root>
							{map && issue === null ? null : (
								<IconButton
									aria-label={label}
									aria-pressed={shown}
									data-captain-plan=""
									hierarchy="tertiary"
									onClick={togglePlan}
									title={label}
								>
									<DockToRightIcon />
								</IconButton>
							)}
						</>
					)}
				</div>
			</header>
			{picking ? <IconPicker onClose={() => setPicking(false)} workspace={workspace} /> : null}
			<Columns
				beside={!narrow}
				chat={
					narrow && plan ? null : captain === null ? (
						<Text className={styles.waiting}>{t("startingUp")}</Text>
					) : (
						<>
							{/* Under the map the chat stays as it is: its scroll and what is being typed. */}
							<div className={styles.under} data-hidden={map ? "" : undefined} inert={map}>
								<SessionFrame session={captain} />
							</div>
							{map ? (
								<div className={styles.over}>
									<CaptainMap held={thing.held} open={opened.open} />
								</div>
							) : null}
						</>
					)
				}
				fixed={fixed}
				label={t("plan")}
				onFix={togglePlan}
				peek={peek}
				peeking={peeking}
				side={side}
				whole={whole}
			>
				<LogbookPanel held={thing.held} opened={opened} readOnly={false} />
			</Columns>
		</div>
	);
}

/** Where the chat's text starts, as it is seen: what the eye follows as its room changes. */
const textStart = (chat: HTMLElement) =>
	chat.querySelector("[data-composer], [data-transcript-markdown]")?.getBoundingClientRect().left;

/**
 * The chat and the panel beside it. Hidden and shown, the panel slides as the sidebar does (`slide.ts`), and as there
 * the room changes at once, so a long conversation is laid out once, and what is in it then slides from where it was.
 * The panel is drawn while it shows or leaves: once away nothing of it takes the focus or is read, and it asks GitHub
 * nothing. Nothing moves as the page opens. Looked at from the window's edge (`peek.ts`) it comes over the chat, which
 * keeps its room and stays still.
 */
function Columns(props: {
	readonly label: string;
	/** Whether the panel has its place, or only comes over the chat (`peeking`). */
	readonly fixed: boolean;
	readonly peeking: boolean;
	readonly peek: Peek;
	readonly onFix: () => void;
	readonly side: RefObject<HTMLElement | null>;
	readonly whole: boolean;
	/** Whether the panel stands beside the chat, and not in its place. */
	readonly beside: boolean;
	readonly chat: ReactNode;
	readonly children: ReactNode;
}) {
	const { label, fixed, peeking, peek, onFix, side, whole, beside, chat, children } = props;
	const shown = fixed || peeking || whole;
	const place = useRef<HTMLDivElement>(null);
	const [here, setHere] = useState(shown);
	if (shown && !here) setHere(true);
	// What showed at the last commit, and where things were seen: read as this one is prepared, the page still as before.
	const before = useRef<{ shown: boolean; fixed: boolean; text?: number | undefined; side?: number | undefined }>({
		shown,
		fixed,
	});
	if (before.current.fixed !== fixed) before.current.text = place.current ? textStart(place.current) : undefined;
	if (before.current.shown !== shown) before.current.side = side.current ? movedBy(side.current) : undefined;
	useLayoutEffect(() => {
		const element = side.current;
		if (before.current.shown === shown) return;
		before.current.shown = shown;
		if (element === null) return;
		if (!beside) return shown ? undefined : setHere(false);
		const away = element.offsetWidth * endSign(element);
		// Turned back half way it goes on from there.
		const { side: at = shown ? away : 0 } = before.current;
		return shown
			? slide(
					element,
					() => at,
					() => 0,
				)
			: slide(
					element,
					() => at,
					() => away,
					() => setHere(false),
				);
	}, [shown, beside, side]);
	useLayoutEffect(() => {
		const text = place.current;
		if (before.current.fixed === fixed) return;
		before.current.fixed = fixed;
		const { text: was } = before.current;
		// Not under a view that covers both: it is laid out from there.
		if (!beside || text === null || was === undefined || text.querySelector("[data-side-full]") !== null) return;
		return slide(
			text,
			() => was - ((textStart(text) ?? was) - movedBy(text)),
			() => 0,
		);
	}, [fixed, beside]);
	return (
		<div className={styles.columns} data-away={beside && !fixed && !whole ? "" : undefined}>
			{chat === null ? null : (
				// Kept under an issue as big as the screen: its scroll and what is being typed stay.
				<div className={styles.chat} inert={whole} ref={place}>
					{chat}
				</div>
			)}
			<div className={styles.area} {...peek.area}>
				{beside && !fixed && !whole ? (
					// For the mouse alone: the keyboard has the header's button, which says what it does.
					<button
						aria-hidden="true"
						className={styles.edge}
						data-captain-edge=""
						onClick={onFix}
						tabIndex={-1}
						type="button"
						{...peek.edge}
					/>
				) : null}
				{here ? (
					<aside
						aria-label={label}
						className={styles.panel}
						data-captain-side={fixed || whole ? "shown" : shown ? "peeking" : "leaving"}
						data-whole={whole ? "" : undefined}
						inert={!shown}
						ref={side}
					>
						{children}
					</aside>
				) : null}
			</div>
		</div>
	);
}
