// A finger that stays on a row, or drags it to the left, asks what can be done with it; so does a mouse's second button.
import { type MouseEvent, type PointerEvent, useRef } from "react";

const HOLD_MS = 450;
/** How far a finger may shake and still be holding; and how far it drags to mean it. To the right it is Pi's sidebar. */
const SHAKE = 10;
const DRAG = 48;

export function useHold(ask: () => void) {
	const at = useRef<{ x: number; y: number; timer: ReturnType<typeof setTimeout> }>(undefined);
	/** The press that asked isn't a click besides. */
	const asked = useRef(false);
	const stop = () => {
		clearTimeout(at.current?.timer);
		at.current = undefined;
	};
	const now = () => {
		stop();
		asked.current = true;
		ask();
	};
	return {
		onPointerDown: ({ pointerType, clientX: x, clientY: y }: PointerEvent) => {
			asked.current = false;
			stop();
			if (pointerType !== "mouse") at.current = { x, y, timer: setTimeout(now, HOLD_MS) };
		},
		onPointerMove: ({ clientX, clientY }: PointerEvent) => {
			if (at.current === undefined) return;
			const [left, y] = [at.current.x - clientX, Math.abs(clientY - at.current.y)];
			const x = Math.abs(left);
			if (left > DRAG && x > 2 * y) now();
			else if (y > SHAKE) stop();
			else if (x > SHAKE) clearTimeout(at.current.timer);
		},
		onPointerUp: stop,
		// The page scrolls: it wasn't for the row.
		onPointerCancel: stop,
		onContextMenu: (event: MouseEvent) => {
			event.preventDefault();
			if (!asked.current) now();
		},
		onClickCapture: (event: MouseEvent) => {
			// From the keys it is no finger's.
			if (!asked.current || event.detail === 0) return;
			asked.current = false;
			event.preventDefault();
			event.stopPropagation();
		},
	};
}
