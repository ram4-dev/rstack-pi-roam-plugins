// The server's own stops: a slow disk may freeze Pi for a while, and what falls then falls together, on a server that is
// slow itself. That time is no session's silence, and nothing is started until it is over.

import { epochNow } from "@earendil-works/pi-roam/v1";
import { MINUTE } from "./minute.ts";

/** The clock looks at the time this often while it has something to wait for; so much later than it should be is a stop. */
export const BEAT_MS = MINUTE / 6;
const LATE_MS = MINUTE / 12;
/** Of all the collies' sessions, one is started in so long: many at once would take the server down again. */
const APART_MS = MINUTE;
/** After a stop the server is left alone for so long. */
const CALM_MS = MINUTE;
const KEPT = 200;

/** Since when it runs: what came before is not known. */
let began = Number.NEGATIVE_INFINITY;
let stops: { readonly from: number; readonly to: number }[] = [];
let startedLast = Number.NEGATIVE_INFINITY;

/** The clock began. */
export function clockBegan(at: number): void {
	began = at;
	stops = [];
}
/** The clock should have come at `due` and came at `now`. */
export function clockCame(due: number, now: number): void {
	if (now - due > LATE_MS) stops = [...stops, { from: due, to: now }].slice(-KEPT);
}

/** How much of the time from `from` to `now` this server ran and could have seen something. */
export function ranSince(from: number, now: number): number {
	const first = Math.max(from, began);
	const stopped = stops.reduce(
		(sum, stop) => sum + Math.max(0, Math.min(stop.to, now) - Math.max(stop.from, first)),
		0,
	);
	return Math.max(0, now - first - stopped);
}

/** Takes the turn to start a fallen process: 0, or how long until it may be asked for again. */
export function turnToStart(now: number): number {
	const calm = Math.max(0, ...stops.map(({ to }) => CALM_MS - (now - to)).filter((left) => left <= CALM_MS));
	const wait = Math.max(calm, APART_MS - Math.abs(now - startedLast));
	if (wait > 0) return wait;
	startedLast = now;
	return 0;
}

/** Until `ms` went by (none: for good), `poked`, or the end of `signal`; no timer outlives it. */
export async function rest(
	ms: number | undefined,
	poked: Promise<void>,
	signal: AbortSignal | undefined,
): Promise<void> {
	await new Promise<void>((resolve) => {
		const until = ms === undefined ? Number.POSITIVE_INFINITY : epochNow() + ms;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const done = () => {
			clearTimeout(timer);
			signal?.removeEventListener("abort", done);
			resolve();
		};
		const beat = () => {
			const next = Math.min(epochNow() + BEAT_MS, until);
			timer = setTimeout(
				() => {
					clockCame(next, epochNow());
					if (epochNow() >= until) done();
					else beat();
				},
				Math.max(0, next - epochNow()),
			);
		};
		if (ms !== undefined) beat();
		void poked.then(done);
		if (signal?.aborted === true) done();
		else signal?.addEventListener("abort", done, { once: true });
	});
}
