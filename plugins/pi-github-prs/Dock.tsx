// The page's part, on every page: it opens the PR a press names in the session's area it is in, or in the dock where
// there is none (a captain's view, a sheet, Home). The dock stands at the window's side and the page makes room for it,
// so the chat and what is beside it stay in sight; on a narrow window it covers them, and Back uncovers them.

import { IconButton } from "@earendil-works/elanor-react";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import {
	CallSplitIcon,
	type Command,
	createPortal,
	plugin,
	useCommand,
	useMe,
	usePageSlot,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import {
	type ReactNode,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useState,
	useSyncExternalStore,
} from "react";
import { areaOf, type Beside, chatBox, isOwnScreen, placeNow } from "./areas.ts";
import { useT } from "./calls.ts";
import { OWN, openPrOnClick, underlinePrs } from "./links.ts";
import { messages } from "./messages.ts";
import styles from "./panel.module.css";
import { type PrRef, parsePr, prName } from "./pr-route.ts";
import { type Room, roomFor } from "./room.ts";
import { Viewer } from "./Viewer.tsx";

const web = plugin("ram4.github-prs");

export const OpenPr: Command = {
	id: web.id("open"),
	title: messages.message("openPr"),
	searchTerms: [messages.message("openPrTerm")],
	icon: CallSplitIcon,
};

/**
 * What the dock shows, over which page and beside which conversation: `pr` is `""` at its start, `session` where no chat
 * showed. Kept across a reload of the tab.
 */
type Docked = {
	readonly at: string;
	readonly pr: string;
	readonly session: string;
	readonly conversation: string;
};
const KEY = "ram4.github-prs.dock";
const Dock = web.pageSlot<Docked | null>("dock", { initial: stored() });

function stored(): Docked | null {
	try {
		const kept = (JSON.parse(sessionStorage.getItem(KEY) ?? "null") ?? {}) as Record<string, unknown>;
		const { at, pr, session, conversation } = kept;
		const texts = [at, pr, session, conversation].every((each) => typeof each === "string");
		return texts ? (kept as Docked) : null;
	} catch {
		return null;
	}
}

function followPlace(changed: () => void) {
	const { navigation } = window as { navigation?: EventTarget };
	navigation?.addEventListener("currententrychange", changed);
	window.addEventListener("popstate", changed);
	return () => {
		navigation?.removeEventListener("currententrychange", changed);
		window.removeEventListener("popstate", changed);
	};
}

/** Where the page lays `element` out from the window's left: not where a slide shows it meanwhile. */
function laidLeft(element: HTMLElement): number {
	let left = 0;
	for (let at: Element | null = element; at instanceof HTMLElement; at = at.offsetParent)
		left += at.offsetLeft + (at === element ? 0 : at.clientLeft);
	return left;
}

function roomNow(chat: HTMLElement | undefined): Room | null {
	const width = window.innerWidth;
	// The page as it is now, narrower already where the dock stands.
	const end = width - (Number.parseFloat(document.body.style.paddingInlineEnd) || 0);
	if (chat === undefined || chat.offsetWidth === 0) return roomFor(width, undefined);
	const left = laidLeft(chat);
	return roomFor(width, { left, after: Math.max(0, Math.round(end - left - chat.offsetWidth)) });
}

/** The room now (`null`: it has none and covers the page), followed as the window, the sidebar and what is beside the chat change. */
function useRoom(shown: boolean): Room | null | undefined {
	const [room, setRoom] = useState<Room | null>();
	useLayoutEffect(() => {
		if (!shown) return;
		const measure = () => {
			const chat = chatBox();
			const next = roomNow(chat);
			const start = chat === undefined ? 0 : laidLeft(chat);
			document.body.style.setProperty("--github-prs-page-start", `${start}px`);
			// In the same frame, ahead of the render: beside a panel that slides, the chat would shake one behind.
			const dock = document.querySelector<HTMLElement>('[data-pr-dock="beside"]');
			if (dock !== null && next !== null) {
				dock.style.inlineSize = `${next.dock}px`;
				document.body.style.paddingInlineEnd = `${next.page}px`;
			}
			setRoom((now) => (now !== undefined && now?.dock === next?.dock && now?.page === next?.page ? now : next));
		};
		measure();
		const sized = new ResizeObserver(measure);
		sized.observe(document.documentElement);
		let watched: Element | undefined;
		// The chat comes after the dock on a reload, and is another one after a move.
		const look = () => {
			const chat = chatBox();
			if (chat === watched) return;
			if (watched) sized.unobserve(watched);
			watched = chat;
			if (chat) sized.observe(chat);
			measure();
		};
		look();
		const timer = setInterval(look, 500);
		return () => {
			clearInterval(timer);
			sized.disconnect();
			document.body.style.removeProperty("--github-prs-page-start");
		};
	}, [shown]);
	return shown ? room : undefined;
}

export function PrHold() {
	const me = useMe();
	return me?.kind === "person" && me.owner ? <OwnerHold /> : null;
}

function OwnerHold() {
	const t = useT();
	const [docked, setDocked] = usePageSlot(Dock);
	const place = useSyncExternalStore(followPlace, placeNow);
	const shown = docked !== null && docked.at === place;
	const room = useRoom(shown);
	const open = useCallback(
		(pr: PrRef | undefined, from?: Element) => {
			const area = areaOf(from);
			if (area !== undefined && isOwnScreen(area, from)) {
				setDocked(null);
				return area.open(pr);
			}
			const { session, conversation } = area?.beside ?? { session: "", conversation: "" };
			setDocked({ at: placeNow(), pr: pr === undefined ? "" : prName(pr), session, conversation });
		},
		[setDocked],
	);
	useEffect(() => openPrOnClick(document, open), [open]);
	useEffect(() => underlinePrs(document), []);
	useEffect(() => {
		try {
			if (docked === null) sessionStorage.removeItem(KEY);
			else sessionStorage.setItem(KEY, JSON.stringify(docked));
		} catch {
			// Without storage a reload just closes it.
		}
	}, [docked]);
	useCommand(OpenPr, () => open(undefined));
	const close = useCallback(() => setDocked(null), [setDocked]);
	const onPr = useCallback(
		(pr: PrRef | undefined) => setDocked((now) => now && { ...now, pr: pr === undefined ? "" : prName(pr) }),
		[setDocked],
	);
	return (
		<>
			<TitleBarItem id={web.id("open")}>
				<IconButton
					density="default"
					aria-label={t("openTitle")}
					title={t("openTitle")}
					onClick={() => open(undefined)}
					data-open-pr=""
				>
					<CallSplitIcon />
				</IconButton>
			</TitleBarItem>
			{shown &&
				room !== undefined &&
				(room === null ? (
					<Cover onClose={close}>{(leave) => <Panel docked={docked} onPr={onPr} onClose={leave} whole />}</Cover>
				) : (
					<AtSide room={room}>
						<Panel docked={docked} onPr={onPr} onClose={close} />
					</AtSide>
				))}
		</>
	);
}

function Panel({
	docked,
	onPr,
	onClose,
	whole = false,
}: {
	docked: Docked;
	onPr: (pr: PrRef | undefined) => void;
	onClose: () => void;
	whole?: boolean;
}) {
	// One object while it names the same PR: the panel asks GitHub again for another.
	const [pr, setPr] = useState(() => parsePr(docked.pr));
	if ((pr === undefined ? "" : prName(pr)) !== docked.pr) setPr(parsePr(docked.pr));
	const { session, conversation } = docked;
	const beside = useMemo<Beside | undefined>(
		() =>
			session === "" ? undefined : { session: session as SessionId, conversation: conversation as ConversationKey },
		[session, conversation],
	);
	return <Viewer pr={pr} onPr={onPr} beside={beside} onClose={onClose} whole={whole} />;
}

/** At the window's end, the page narrower for it. */
function AtSide({ room, children }: { room: Room; children: ReactNode }) {
	const t = useT();
	useLayoutEffect(() => {
		document.body.style.paddingInlineEnd = `${room.page}px`;
		return () => {
			document.body.style.paddingInlineEnd = "";
		};
	}, [room.page]);
	return createPortal(
		<aside
			className={styles.dock}
			style={{ inlineSize: room.dock }}
			aria-label={t("pane")}
			data-pr-dock="beside"
			{...{ [OWN]: "" }}
		>
			{children}
		</aside>,
		document.body,
	);
}

/** Over the page, as one step of its history: Back closes it. */
function Cover({ onClose, children }: { onClose: () => void; children: (leave: () => void) => ReactNode }) {
	const t = useT();
	const sheet = useSheet();
	// biome-ignore lint/correctness/useExhaustiveDependencies: it opens once, as it mounts.
	useEffect(() => {
		// Gone because the window got wider is not closed: it goes on beside the page.
		let here = true;
		sheet.open("cover", { ended: () => here && onClose() });
		return () => {
			here = false;
		};
	}, []);
	return createPortal(
		<section className={styles.cover} aria-label={t("pane")} data-pr-dock="cover" {...{ [OWN]: "" }}>
			{children(sheet.close)}
		</section>,
		document.body,
	);
}
