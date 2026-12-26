// What each one does in the Lobby's field: the two tables of the README, in one place, as plain data. How a sheep looks
// isn't decided here: that is `seenAs`'s (`sheep.ts`), the same the sidebar and the Flock tab show.

import type { SessionStatus } from "@earendil-works/pi-roam/v1/web/sessions";
import type { Sheep } from "./sheep.ts";

/**
 * `herded`: it moves, its collie behind it; `front`: it comes to the front and stands there; `apart`: still, away from
 * the flock; `pen`: it goes in; `grazes` and `lies`: near its collie; `stands`: there, its state not known.
 */
export type SheepMove = "herded" | "front" | "apart" | "pen" | "grazes" | "lies" | "stands";

const SHEEP_MOVES = {
	campana: "front",
	negra: "apart",
	casco: "herded",
	lentes: "herded",
	soporte: "herded",
	minera: "herded",
	clasica: "herded",
	esquilada: "pen",
	dormida: "lies",
	pastando: "grazes",
} as const satisfies Record<Sheep, SheepMove>;

/** What it does, by its drawing; `undefined`: its state can't be read, and nothing is made up for it. */
export const sheepMove = (sheep: Sheep | undefined): SheepMove => (sheep === undefined ? "stands" : SHEEP_MOVES[sheep]);

/** The drawing of one whose state can't be read. */
export const UNKNOWN: Sheep = "clasica";

/** Those that may be left out of a crowded field: they do nothing now, and nobody has to look at them. */
const QUIET: ReadonlySet<SheepMove> = new Set(["grazes", "lies"]);
/** The most sheep drawn with the quiet ones among them. */
export const CROWD = 150;

/** Whether one that does `move` is left out of the drawing where there are `sheep` in all. */
export const leftOut = (move: SheepMove, sheep: number): boolean => sheep > CROWD && QUIET.has(move);

/** `front`: there, sitting; `herds`: behind its sheep at work; `alert`: on its feet; `sleeps`: beside the doghouse. */
export type CollieMove = "front" | "herds" | "alert" | "sits" | "sleeps";

export type CollieFacts = {
	/** It asked something, or for a permission, that whoever looks can answer. */
	readonly asks: boolean;
	/** Pi's mark of its own session; `undefined`: it can't be known. */
	readonly status: SessionStatus | undefined;
	/** Whether a sheep of its flock is at work. */
	readonly herds: boolean;
	/** When something of its flock last changed, in milliseconds. */
	readonly changedAt: number;
};

/** How long nothing changes in a flock until its collie goes to sleep. */
export const SLEEPS_AFTER = 60 * 60_000;

/** The first that holds. One that failed stays up: asleep, nobody would look at it. */
export function collieMove({ asks, status, herds, changedAt }: CollieFacts, now: number): CollieMove {
	if (asks) return "front";
	if (herds) return "herds";
	if (status === "working") return "alert";
	if (status === "failed" || status === undefined) return "sits";
	return now - changedAt >= SLEEPS_AFTER ? "sleeps" : "sits";
}
