/*
 * Automatic: while something scrolls, the time between frames says whether the computer keeps up. Glass goes down a step
 * where it doesn't, and never up again by itself: nobody wants to watch it change.
 */

/** `lens`: glass bends what is behind it. `frost`: it only frosts it. `still`: what stays on the page is firm. */
export const STEPS = ["lens", "frost", "still"] as const;
export type Step = (typeof STEPS)[number];

/** The gap between frames (ms) that is too long. At 60 a second it is 16.7. Code is the heaviest to scroll: sooner. */
const SLOW = 24;
const SLOW_WITH_CODE = 19;
/** A step down has to save this much, or the glass was not to blame. */
const HELPED = 0.88;

export type Look = { readonly step: Step; readonly gap: number; readonly code: boolean };

/** The step after a look at the frames, or `undefined`: stay. Over code it goes straight to `still`. */
export function lower({ step, gap, code }: Look): Step | undefined {
	if (step === "still" || gap <= (code ? SLOW_WITH_CODE : SLOW)) return undefined;
	return code ? "still" : STEPS[STEPS.indexOf(step) + 1];
}

/** Whether going down from `before` was of any use. */
export const helped = (before: number, after: number): boolean => after <= before * HELPED;

export const middle = (list: readonly number[]): number =>
	[...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;

/** How long a look is (ms), and with how many frames it ends sooner or later. */
const WINDOW = 500;
const ENOUGH = 7;
const LONGEST = 2000;

/** Watches every scroll over a piece of glass that stays. Returns what stops it. */
export function watchFrames(now: () => Step, put: (step: Step) => void): () => void {
	let looking = false;
	let settled = false;
	let before: { readonly step: Step; readonly gap: number } | undefined;
	let request = 0;
	let moved = 0;
	const judge = (gap: number, code: boolean) => {
		if (before !== undefined && !helped(before.gap, gap)) {
			settled = true;
			put(before.step);
			return;
		}
		before = undefined;
		const step = lower({ step: now(), gap, code });
		if (step === undefined) return;
		before = { step: now(), gap };
		put(step);
	};
	const scrolled = ({ target }: Event) => {
		moved = performance.now();
		if (looking || settled || !(target instanceof Element) || !target.matches("[data-transcript-scroller]")) return;
		looking = true;
		const code = target.querySelector("pre, [data-code-snippet]") !== null;
		const start = moved;
		const gaps: number[] = [];
		let last = start;
		const frame = () => {
			const at = performance.now();
			gaps.push(at - last);
			last = at;
			const short = at - start < WINDOW || gaps.length < ENOUGH;
			if (short && at - start < LONGEST && at - moved < 400) {
				request = requestAnimationFrame(frame);
				return;
			}
			looking = false;
			// The first two bring what was there before.
			if (gaps.length >= ENOUGH) judge(middle(gaps.slice(2)), code);
		};
		request = requestAnimationFrame(frame);
	};
	document.addEventListener("scroll", scrolled, { capture: true, passive: true });
	return () => {
		cancelAnimationFrame(request);
		document.removeEventListener("scroll", scrolled, { capture: true });
	};
}
