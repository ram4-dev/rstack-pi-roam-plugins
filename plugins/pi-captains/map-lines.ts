// Where the map's arrows go, from where its boxes stand. In a wide map the way turns at the work and comes back below;
// in a narrow one it goes down, and what goes back does it along the side.

import { isBack, type Stage } from "./map-contract.ts";

export const ARROWS = [
	{ from: "idea", to: "ready" },
	{ from: "ready", to: "work" },
	{ from: "work", to: "design", says: "ifNeeded" },
	{ from: "design", to: "work", says: "signed" },
	{ from: "work", to: "verify", says: "opensPull" },
	{ from: "verify", to: "work", says: "rejects" },
	{ from: "verify", to: "merge", says: "passes" },
	{ from: "merge", to: "work", says: "goesBack" },
	{ from: "merge", to: "done" },
] as const satisfies readonly { from: Stage; to: Stage; says?: string }[];
export type Says = Extract<(typeof ARROWS)[number], { says: string }>["says"];

export type Box = {
	readonly left: number;
	readonly right: number;
	readonly top: number;
	readonly bottom: number;
};
type Point = readonly [x: number, y: number];

export type Line = {
	readonly key: string;
	readonly points: readonly Point[];
	/** Where its head points, in degrees from the right, clockwise. */
	readonly angle: number;
	readonly back: boolean;
	readonly says?: Says;
	readonly word?: { readonly at: Point; readonly anchor: "start" | "middle" | "end" };
};

export const keyOf = (from: Stage, to: Stage) => `${from}>${to}`;
/** From a box's top to the line of its title, where what comes from the side goes in. */
const TITLE = 24;
/** Room of the head, so the line ends under it. */
const HEAD = 8;

/** The line between two boxes; `undefined` where either isn't drawn. */
function lineOf(
	{ from, to, says }: { readonly from: Stage; readonly to: Stage; readonly says?: Says },
	boxes: Partial<Record<Stage, Box>>,
	narrow: boolean,
): Line | undefined {
	const [a, b] = [boxes[from], boxes[to]];
	if (a === undefined || b === undefined) return undefined;
	const key = keyOf(from, to);
	const back = isBack(from, to);
	const made = (points: readonly Point[], angle: number, word?: Line["word"]): Line => ({
		key,
		points,
		angle,
		back,
		...(says === undefined ? {} : { says }),
		...(word === undefined ? {} : { word }),
	});
	const across = (box: Box, part: number) => box.left + (box.right - box.left) * part;
	const down = (x: number, end = false, lift = 22) =>
		made(
			[
				[x, a.bottom],
				[x, b.top - HEAD],
			],
			90,
			{ at: [x + (end ? -9 : 9), b.top - lift], anchor: end ? "end" : "start" },
		);
	const up = (x: number, end = false, lift = 24) =>
		made(
			[
				[x, a.top],
				[x, b.bottom + HEAD],
			],
			-90,
			{ at: [x + (end ? -9 : 9), a.top - lift], anchor: end ? "end" : "start" },
		);
	if (narrow) {
		if (key === "work>design") return down(across(b, 0.3), true, 14);
		if (key === "design>work") return up(across(a, 0.62), false, 14);
		if (back) {
			const [side, y] = from === "merge" ? [30, b.top + 20] : [15, b.top + 40];
			const x = a.right + side;
			const start = a.top + TITLE;
			return made(
				[
					[a.right, start],
					[x, start],
					[x, y],
					[b.right + HEAD, y],
				],
				180,
				{ at: [x - 6, a.top - 14], anchor: "end" },
			);
		}
		return down(across(a, 0.14), false, 14);
	}
	switch (key) {
		case "idea>ready":
		case "ready>work":
			return made(
				[
					[a.right, a.top + TITLE],
					[b.left - HEAD, a.top + TITLE],
				],
				0,
			);
		case "work>design":
			return up(across(a, 0.3), true);
		case "design>work":
			return down(across(a, 0.62));
		case "work>verify":
			return down(across(a, 0.3));
		case "verify>work":
			return up(across(a, 0.84));
		case "merge>work": {
			const [x, end, y] = [across(a, 0.7), across(b, 0.1), a.top - 28];
			return made(
				[
					[x, a.top],
					[x, y],
					[end, y],
					[end, b.bottom + HEAD],
				],
				-90,
				{ at: [x - 9, y + 4], anchor: "end" },
			);
		}
		default: {
			const y = a.top + TITLE;
			return made(
				[
					[a.left, y],
					[b.right + HEAD, y],
				],
				180,
				{ at: [(a.left + b.right) / 2, a.top + 14], anchor: "middle" },
			);
		}
	}
}

export const linesOf = (boxes: Partial<Record<Stage, Box>>, narrow: boolean): readonly Line[] =>
	ARROWS.flatMap((arrow) => lineOf(arrow, boxes, narrow) ?? []);

/** The point `part` (0 to 1) of the way along `points`. */
export function along(points: readonly Point[], part: number): Point {
	const lengths = points.slice(1).map(([x, y], at) => Math.hypot(x - points[at]![0], y - points[at]![1]));
	let left = lengths.reduce((sum, each) => sum + each, 0) * Math.min(1, Math.max(0, part));
	for (const [at, length] of lengths.entries()) {
		if (left > length && at < lengths.length - 1) {
			left -= length;
			continue;
		}
		const [[x, y], [nextX, nextY]] = [points[at]!, points[at + 1]!];
		const of = length === 0 ? 0 : left / length;
		return [x + (nextX - x) * of, y + (nextY - y) * of];
	}
	return points[0]!;
}
export const lengthOf = (points: readonly Point[]): number =>
	points.slice(1).reduce((sum, [x, y], at) => sum + Math.hypot(x - points[at]![0], y - points[at]![1]), 0);
