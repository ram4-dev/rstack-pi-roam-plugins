// The button at the end of every band of tabs beside a chat, and the ways back: the button, Escape and Back. The act is
// Pi's own "Zoom pane" (`panes.ts`), so nothing is drawn again: a widget keeps its document, a terminal its program, the
// chat its draft and its place, and a reload its mode.
import { IconButton } from "@earendil-works/elanor-react";
import { CompressIcon, createPortal, OpenInFullIcon, useMessages, useSheet } from "@earendil-works/pi-roam/v1/web";
import { commandsAt, runCommand } from "@earendil-works/pi-roam/v1/web/kit";
import type { SideCommandsProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { messages } from "./messages.ts";
import { focusedIn, groupsIn, type SideGroup, tabOf } from "./panes.ts";
import { sideFullscreenPlugin } from "./plugin.ts";
import styles from "./side-fullscreen.module.css";

/** Pi's command, the layout plugin's. */
const ZOOM = "pi.layout.zoom";
const FRAME_WAIT = 60;
/** What a frame that covers its neighbours is marked with, and what holds it and them. */
const OVER = "data-side-full";
const AROUND = "data-side-full-around";

type Place = SideGroup & { readonly slot: HTMLElement };

/** Mounted once in every session shown with an area, drawing nothing of its own there but its mark. */
export function FullScreen({ session }: Pick<SideCommandsProps<undefined>, "session">) {
	const mark = useRef<HTMLSpanElement>(null);
	const places = usePlaces(mark);
	const { t } = useMessages(messages);
	const full = places.some((place) => place.full);

	const toggle = useCallback(async (group: string) => {
		const frame = mark.current?.parentElement;
		const at = frame && groupsIn(frame).find(({ id }) => id === group);
		if (!at) return;
		// Pi zooms the pane that has the focus.
		if (focusedIn(frame) !== at.pane) tabOf(at)?.click();
		for (let wait = 0; focusedIn(frame) !== at.pane && wait < FRAME_WAIT; wait++)
			await new Promise(requestAnimationFrame);
		const zoom = commandsAt(at.body).find(({ command }) => command === ZOOM);
		if (zoom !== undefined) runCommand(ZOOM, () => zoom.handler.run(undefined), undefined);
	}, []);
	const leave = useCallback(() => {
		const frame = mark.current?.parentElement;
		const at = frame && groupsIn(frame).find((each) => each.full);
		if (at) void toggle(at.id);
	}, [toggle]);
	useWaysBack(full, leave);
	useKept(session, places, toggle);
	useCover(mark, full, session);

	return (
		<>
			<span hidden ref={mark} />
			{places.map(({ id, slot, full: isFull }) =>
				createPortal(
					<IconButton
						aria-label={t(isFull ? "exitFull" : "openFull")}
						data-side-full-button={isFull ? "on" : "off"}
						hierarchy="tertiary"
						onClick={() => void toggle(id)}
						title={t(isFull ? "exitFull" : "openFull")}
					>
						{isFull ? <CompressIcon /> : <OpenInFullIcon />}
					</IconButton>,
					slot,
					id,
				),
			)}
		</>
	);
}

/** The groups beside the chat, each with the element its button goes in, followed as the area changes. */
function usePlaces(mark: { readonly current: Element | null }): readonly Place[] {
	const [places, setPlaces] = useState<readonly Place[]>([]);
	useLayoutEffect(() => {
		const frame = mark.current?.parentElement;
		if (!frame) return;
		const slots = new Map<string, HTMLElement>();
		const look = () => {
			const groups = groupsIn(frame);
			for (const [id, slot] of slots)
				if (!groups.some((group) => group.id === id)) {
					slot.remove();
					slots.delete(id);
				}
			const next = groups.map((group) => {
				let slot = slots.get(group.id);
				if (slot === undefined) {
					slot = document.createElement("span");
					slot.className = styles.slot ?? "";
					slots.set(group.id, slot);
				}
				// After what Pi draws in the band, which stays as Pi put it.
				if (slot.parentElement !== group.band || slot.nextSibling !== null) group.band.append(slot);
				return { ...group, slot };
			});
			setPlaces((now) => (same(now, next) ? now : next));
		};
		let asked = 0;
		const observer = new MutationObserver(() => {
			asked ||= requestAnimationFrame(() => {
				asked = 0;
				look();
			});
		});
		observer.observe(frame, {
			attributeFilter: ["data-pane", "data-pane-group", "data-zoomed"],
			childList: true,
			subtree: true,
		});
		look();
		return () => {
			observer.disconnect();
			cancelAnimationFrame(asked);
			for (const slot of slots.values()) slot.remove();
		};
	}, [mark]);
	return places;
}

const same = (a: readonly Place[], b: readonly Place[]) =>
	a.length === b.length &&
	a.every(({ id, slot, full, pane }, at) => {
		const other = b[at]!;
		return id === other.id && slot === other.slot && full === other.full && pane === other.pane;
	});

/** Back and Escape leave full screen. It is a step of the history of its own, on the same address. */
function useWaysBack(full: boolean, leave: () => void): void {
	const sheet = useSheet();
	const now = useRef({ full, leave });
	useLayoutEffect(() => {
		now.current = { full, leave };
	});
	const { open, close, isOpen } = sheet;
	useEffect(() => {
		if (!full) return isOpen("full") ? close() : undefined;
		let here = true;
		const step = () => {
			const at = location.href;
			open("full", {
				ended: () => {
					if (!here || !now.current.full) return;
					// A view that moved in its own address (a folder, a file) took the step's place: it goes on in full.
					if (location.href !== at) step();
					else now.current.leave();
				},
			});
		};
		step();
		return () => {
			here = false;
		};
	}, [full, open, close, isOpen]);
	useEffect(() => {
		if (!full) return;
		const press = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
			// Escape is a dialog's or a menu's first, and a terminal's program's always.
			const at = event.target instanceof Element ? event.target : null;
			if (at?.closest('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-terminal]'))
				return;
			event.preventDefault();
			now.current.leave();
		};
		document.addEventListener("keydown", press);
		return () => document.removeEventListener("keydown", press);
	}, [full]);
}

/** Whether the page is that session's own screen, whose address says which view has the focus. */
const isOwnScreen = (session: string) => location.pathname.split("/-/")[0]!.replace(/\/+$/, "").endsWith(`/${session}`);

/**
 * Pi keeps the mode with the session's area, but one drawn by another view starts at its chat after a reload, and that
 * ends it: there this tab remembers which pane had it.
 */
function useKept(session: string, places: readonly Place[], toggle: (group: string) => void): void {
	const key = `${sideFullscreenPlugin.name}:${session}`;
	const pane = places.find(({ full }) => full)?.pane;
	const before = useRef<string>(undefined);
	const asked = useRef(false);
	useEffect(() => {
		if (isOwnScreen(session)) return;
		try {
			if (pane !== undefined) sessionStorage.setItem(key, pane);
			else if (before.current !== undefined) sessionStorage.removeItem(key);
			else if (!asked.current && places.length > 0) {
				asked.current = true;
				const kept = sessionStorage.getItem(key);
				const at = places.find((place) => place.pane === kept);
				if (at !== undefined) toggle(at.id);
			}
		} catch {
			// Without storage a reload only ends it.
		}
		before.current = pane;
	}, [session, key, pane, places, toggle]);
}

/**
 * In a session drawn by another view (a captain's, beside its logbook) the area is only a part of it: in full screen it
 * covers the rest of that view, which takes no focus meanwhile.
 */
function useCover(mark: { readonly current: Element | null }, full: boolean, session: string): void {
	useLayoutEffect(() => {
		const frame = mark.current?.parentElement;
		if (!full || !frame || isOwnScreen(session)) return;
		frame.setAttribute(OVER, "");
		// Up to the place it is laid over: what is beside it there is under it, also what comes meanwhile.
		const until = frame.offsetParent;
		const around: Element[] = [];
		for (let at: Element | null = frame; at !== null && at !== until; at = at.parentElement)
			if (at.parentElement !== null) around.push(at.parentElement);
		for (const each of around) each.setAttribute(AROUND, "");
		return () => {
			frame.removeAttribute(OVER);
			for (const each of around) each.removeAttribute(AROUND);
		};
	}, [mark, full, session]);
}
