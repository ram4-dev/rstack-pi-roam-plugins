// The movement of the coding app's sidebar as it is hidden and shown, the one it has in the owner's Pi
// (`plugins/coding/app-frame.tsx`): its time, its curve, and drawn by hand frame by frame, because the Mac app in full
// screen draws only the last frame of a CSS transition or of `element.animate`. The app exports none of it.

const SLIDE_MS = 220;

const eased = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

/** 1 where the inline end is on the right, -1 where it is on the left. */
export const endSign = (element: Element) => (getComputedStyle(element).direction === "rtl" ? -1 : 1);

/** How far `element` is moved now, in pixels. */
export const movedBy = (element: HTMLElement) => new DOMMatrix(getComputedStyle(element).transform).m41;

/**
 * Moves `element` from `from` pixels to `to` (each read at every frame), then leaves it as its stylesheet has it,
 * or with `gone` stays there and calls it, for one that goes; answers how to stop it. Under reduced motion it is over at
 * once.
 */
export function slide(element: HTMLElement, from: () => number, to: () => number, gone?: () => void): () => void {
	const stop = () => {
		cancelAnimationFrame(frame);
		element.style.removeProperty("transform");
	};
	let frame = 0;
	if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
		gone?.();
		return stop;
	}
	const start = performance.now();
	const step = (now: number) => {
		const t = Math.min(1, Math.max(0, (now - start) / SLIDE_MS));
		if (t === 1 && gone === undefined) return stop();
		const [a, b] = [from(), to()];
		element.style.transform = `translateX(${a + (b - a) * eased(t)}px)`;
		if (t === 1) gone?.();
		else frame = requestAnimationFrame(step);
	};
	step(start);
	return stop;
}
