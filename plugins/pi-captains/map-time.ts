// The map in time: what happened to a captain's issues, in batches the map plays one after another.

import { isBack, type Stage, type Trail } from "./map-contract.ts";

/** One issue going into its step `at`. */
export type Move = {
	readonly trail: Trail;
	readonly step: number;
	readonly from: Stage | undefined;
	readonly to: Stage;
	readonly at: number;
	readonly back: boolean;
};

/** Things this close happen together. */
const TOGETHER_MS = 10 * 60_000;
/** How far back all the issues' story goes; before it, all is where it was. One issue's own goes back to its start. */
export const SINCE_MS = 14 * 86_400_000;

/** The moves of `trails` as batches, oldest first and never none; the first holds all that was before `since`. */
export function batchesOf(trails: readonly Trail[], since: number): readonly (readonly Move[])[] {
	const moves = trails
		.flatMap((trail) =>
			trail.steps.map(({ stage, at }, step): Move => {
				const from = trail.steps[step - 1]?.stage;
				return { trail, step, from, to: stage, at, back: from !== undefined && isBack(from, stage) };
			}),
		)
		.sort((a, b) => a.at - b.at || a.step - b.step);
	const before = moves.filter(({ at }) => at < since);
	const batches: Move[][] = before.length === 0 ? [] : [before];
	let open = false;
	for (const move of moves) {
		if (move.at < since) continue;
		const last = batches.at(-1);
		// One issue goes a step at a time.
		if (
			open &&
			last !== undefined &&
			move.at - last[0]!.at < TOGETHER_MS &&
			last.every((each) => each.trail !== move.trail)
		)
			last.push(move);
		else batches.push([move]);
		open = true;
	}
	return batches.length === 0 ? [[]] : batches;
}

/** Which step each issue is in once the batches up to `at` happened, by ref; one not there yet has none. */
export function stepsAt(batches: readonly (readonly Move[])[], at: number): ReadonlyMap<string, number> {
	const steps = new Map<string, number>();
	for (const batch of batches.slice(0, at + 1)) for (const { trail, step } of batch) steps.set(trail.ref, step);
	return steps;
}

export const newestOf = (trails: readonly Trail[]): number =>
	Math.max(0, ...trails.map(({ steps }) => steps.at(-1)?.at ?? 0));
