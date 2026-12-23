// The hidden panel looked at by the pointer, as the sidebar of the owner's Pi (`plugins/coding/app-frame.tsx`, which
// exports none of it): the mouse at the window's edge brings it over the chat, leaving it takes it away at once. The
// sidebar opens the very moment it is touched; here the pointer has to rest there a moment, as past this edge are the
// chat's scrollbar and the window's own.
import { type PointerEvent, useCallback, useEffect, useRef, useState } from "react";

/** How long the pointer rests on the edge before the panel comes: passing over it brings nothing. */
const REST_MS = 120;
/** How often a panel the pointer left, still in use, is asked whether it is over. */
const LOOK_MS = 150;

/** What opened over the page: a menu, a list or a dialog of the panel's, wherever it is drawn. */
const OVER = '[role="menu"], [role="listbox"], [role="dialog"], [role="alertdialog"]';
const somethingOver = () => [...document.querySelectorAll(OVER)].some((each) => each.checkVisibility());

/** Whether `place` ends where the window does: with a pull request docked there, say, this is no edge of it. */
function endsWindow(place: Element | null | undefined): boolean {
	if (!place) return true;
	const { left, right } = place.getBoundingClientRect();
	return Math.min(Math.abs(innerWidth - right), Math.abs(left)) <= 1;
}

export type Peek = {
	readonly peeking: boolean;
	readonly end: () => void;
	/** For the strip at the edge. */
	readonly edge: {
		readonly onPointerEnter: (event: PointerEvent) => void;
		readonly onPointerLeave: () => void;
		readonly onPointerDown: () => void;
	};
	/** For what holds the strip and the panel. */
	readonly area: {
		readonly onPointerEnter: () => void;
		readonly onPointerLeave: () => void;
		readonly onPointerDownCapture: () => void;
		readonly onKeyDownCapture: () => void;
	};
};

/**
 * Whether the hidden panel is looked at. The pointer gone, it stays while it is in use: the focus in `panel`, a menu or
 * a dialog open, a button of the mouse still down, or `reading`, an issue opened in it since it came.
 */
export function usePeek(panel: () => HTMLElement | null, reading: boolean): Peek {
	const [peeking, setPeeking] = useState(false);
	const rest = useRef<ReturnType<typeof setTimeout>>(undefined);
	const inside = useRef(false);
	const touched = useRef(false);
	const down = useRef(false);
	const latest = useRef({ panel, reading });
	latest.current = { panel, reading };

	const used = useCallback(() => {
		const { panel, reading } = latest.current;
		if (down.current || somethingOver()) return true;
		// What was opened from it took the window's edge: it is there that the person goes on.
		if (!endsWindow(panel()?.offsetParent)) return false;
		return (reading && touched.current) || panel()?.contains(document.activeElement) === true;
	}, []);
	const end = useCallback(() => {
		clearTimeout(rest.current);
		setPeeking(false);
	}, []);
	useEffect(() => () => clearTimeout(rest.current), []);
	useEffect(() => {
		if (!peeking) return;
		const follow = (event: globalThis.PointerEvent) => {
			down.current = event.buttons !== 0;
		};
		const kinds = ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const;
		for (const kind of kinds) window.addEventListener(kind, follow, true);
		const timer = setInterval(() => {
			if (!inside.current && !used()) end();
		}, LOOK_MS);
		return () => {
			for (const kind of kinds) window.removeEventListener(kind, follow, true);
			clearInterval(timer);
			down.current = false;
		};
	}, [peeking, used, end]);

	const [edge] = useState(() => ({
		onPointerEnter: (event: PointerEvent) => {
			if (event.pointerType !== "mouse" || event.buttons !== 0 || !endsWindow(event.currentTarget)) return;
			clearTimeout(rest.current);
			rest.current = setTimeout(() => {
				touched.current = false;
				setPeeking(true);
			}, REST_MS);
		},
		onPointerLeave: () => clearTimeout(rest.current),
		onPointerDown: () => clearTimeout(rest.current),
	}));
	const [area] = useState(() => ({
		onPointerEnter: () => {
			inside.current = true;
		},
		onPointerLeave: () => {
			inside.current = false;
			if (!used()) end();
		},
		onPointerDownCapture: () => {
			touched.current = true;
		},
		onKeyDownCapture: () => {
			touched.current = true;
		},
	}));
	return { peeking, end, edge, area };
}
