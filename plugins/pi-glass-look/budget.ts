/*
 * Automatic: while a chat scrolls, the time between frames says whether the computer keeps up. Glass goes down a step
 * where it doesn't for a while, and comes back after a rest. It changes only while nothing moves, so nobody sees it.
 */

/** `lens`: glass bends what is behind it. `frost`: it only frosts it. `still`: what stays on the page is firm. */
export const STEPS = ["lens", "frost", "still"] as const;
export type Step = (typeof STEPS)[number];

/** The gap between frames (ms) that is too long. At 60 a second it is 16.7. Code is the heaviest to scroll: sooner. */
const SLOW = 24;
const SLOW_WITH_CODE = 19;
/** And how much longer than the browser's own pace: saving battery, Safari draws 30 a second whatever is on the page. */
const OVER_PACE = 1.3;
/** One look can be bad luck: this many of the last few. */
const SLOW_LOOKS = 3;
const LAST_LOOKS = 4;
/** A step down has to save this much, or the glass was not to blame. */
const HELPED = 0.88;
/** How long a step down lasts (ms). If it was soon needed again, twice as long, up to a limit. */
const REST = 20_000;
const LONGEST_REST = 600_000;
const SOON = 120_000;
/** Where the glass was not to blame, how long nobody asks again. */
const INNOCENT = 300_000;

/** The middle gap of a while of scrolling, and whether there was code in the chat. */
export type Look = { readonly gap: number; readonly code: boolean };

export const middle = (list: readonly number[]): number =>
	[...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;

const long = ({ gap, code }: Look): boolean => gap > (code ? SLOW_WITH_CODE : SLOW);

/** Decides the step, by what it is told. Times are in ms, from any start. `bends`: whether the browser has the lens. */
export function automatic(bends: boolean) {
	const steps: readonly Step[] = bends ? STEPS : ["lens", "still"];
	let at = 0;
	let looks: Look[] = [];
	/** Just gone down: from where, and how slow it was there. */
	let before: { readonly at: number; readonly gap: number } | undefined;
	let rest = REST;
	let back = Number.POSITIVE_INFINITY;
	let raised = Number.NEGATIVE_INFINITY;
	let innocent = Number.NEGATIVE_INFINITY;
	const step = () => steps[at] ?? "lens";
	return {
		step,
		/** When the next step up is due. */
		back: () => back,
		look: (each: Look) => {
			looks = [...looks, each].slice(-LAST_LOOKS);
		},
		/** Whether a pause has something to decide. */
		asks: () => before !== undefined || looks.filter(long).length >= SLOW_LOOKS,
		/** Nothing moves: `pace` is the gap between frames now, with nothing to draw. */
		pause: (pace: number, time: number): Step => {
			if (before !== undefined) {
				if (looks.length < 2) return step();
				if (middle(looks.map(({ gap }) => gap)) > before.gap * HELPED) {
					at = before.at;
					innocent = time + INNOCENT;
					back = at === 0 ? Number.POSITIVE_INFINITY : time + rest;
				}
				before = undefined;
				looks = [];
				return step();
			}
			const slow = looks.filter((each) => long(each) && each.gap > pace * OVER_PACE);
			if (slow.length < SLOW_LOOKS || time < innocent || at === steps.length - 1) return step();
			before = { at, gap: middle(slow.map(({ gap }) => gap)) };
			at = slow.some(({ code }) => code) ? steps.length - 1 : at + 1;
			looks = [];
			rest = time - raised < SOON ? Math.min(rest * 2, LONGEST_REST) : REST;
			back = time + rest;
			return step();
		},
		/** Nothing moves, and the rest is over: up a step. */
		raise: (time: number): Step => {
			if (at === 0 || time < back) return step();
			at -= 1;
			before = undefined;
			looks = [];
			raised = time;
			back = at === 0 ? Number.POSITIVE_INFINITY : time + rest;
			return step();
		},
	};
}

/** How much scrolling a look is (ms), and at least how many frames. Short flicks add up to one. */
const WINDOW = 400;
const ENOUGH = 5;
/** With no scroll for this long (ms), nothing moves. A frame counts if there was one this lately: the still ones
 * at the end of a gesture are quick, and would hide the slow. */
const QUIET = 250;
const MOVING = 100;
const PACE_FRAMES = 10;

/**
 * Gathers the gaps of frames that move into looks: told each frame's gap and how long ago the last scroll was, answers
 * the middle gap when there is enough for one. What a gesture leaves over goes to the next.
 */
export function gather() {
	const kept: number[] = [];
	return (gap: number, sinceScroll: number): number | undefined => {
		if (sinceScroll < MOVING) kept.push(gap);
		const whole = kept.length >= ENOUGH && kept.reduce((sum, each) => sum + each, 0) >= WINDOW;
		return whole ? middle(kept.splice(0)) : undefined;
	};
}

/** Watches every scroll of a chat, and puts the step that `automatic` says. Returns what stops it. */
export function watchFrames(bends: boolean, put: (step: Step) => void): () => void {
	const says = automatic(bends);
	const gathers = gather();
	let looking = false;
	let request = 0;
	let moved = Number.NEGATIVE_INFINITY;
	let rise: ReturnType<typeof setTimeout> | undefined;
	const quiet = () => performance.now() - moved >= QUIET;
	const change = (step: Step) => {
		put(step);
		clearTimeout(rise);
		const left = says.back() - performance.now();
		if (Number.isFinite(left)) rise = setTimeout(lift, Math.max(0, left));
	};
	const lift = () => {
		if (quiet()) change(says.raise(performance.now()));
		else rise = setTimeout(lift, 1000);
	};
	/** Frames, one after another, while `more` says so; then `done` with the gaps between them. */
	const frames = (more: (gaps: readonly number[]) => boolean, done: (gaps: readonly number[]) => void) => {
		const gaps: number[] = [];
		let last = performance.now();
		const frame = () => {
			const at = performance.now();
			gaps.push(at - last);
			last = at;
			if (more(gaps)) request = requestAnimationFrame(frame);
			else done(gaps);
		};
		request = requestAnimationFrame(frame);
	};
	const settle = () => {
		if (looking || !quiet() || !says.asks()) return;
		looking = true;
		frames(
			(gaps) => quiet() && gaps.length < PACE_FRAMES,
			(gaps) => {
				looking = false;
				if (gaps.length >= PACE_FRAMES) change(says.pause(middle(gaps), performance.now()));
			},
		);
	};
	const scrolled = ({ target }: Event) => {
		if (!(target instanceof Element) || !target.matches("[data-transcript-scroller]")) return;
		moved = performance.now();
		if (looking) return;
		looking = true;
		const code = target.querySelector("pre, [data-code-snippet]") !== null;
		frames(
			(gaps) => {
				// The first two bring what was there before.
				const gap = gaps.length > 2 ? gathers(gaps.at(-1) ?? 0, performance.now() - moved) : undefined;
				if (gap !== undefined) says.look({ gap, code });
				return !quiet();
			},
			() => {
				looking = false;
				settle();
			},
		);
	};
	document.addEventListener("scroll", scrolled, { capture: true, passive: true });
	return () => {
		cancelAnimationFrame(request);
		clearTimeout(rise);
		document.removeEventListener("scroll", scrolled, { capture: true });
	};
}
