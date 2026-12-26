// A turn as it is shown: what stands where after each thing that happened. No drawing and no clock, so it can be tested.
import type { Event, Match, Who } from "./contract.ts";

export type Scene = {
	/** Which of each two is out, and how much each has left. */
	readonly active: Readonly<Record<Who, number>>;
	readonly hp: Readonly<Record<Who, readonly number[]>>;
	/** Being told now: first who does it, and then what came of it. */
	readonly event: Event | undefined;
	readonly landed: boolean;
};
export type Frame = { readonly scene: Scene; readonly ms: number };

/** Of an attack: until it lands. */
export const WINDUP_MS = 700;

const activeIn = (match: Match, who: Who) =>
	Math.max(
		0,
		match[who].team.findIndex((each) => each?.active === true),
	);
export const settled = (match: Match): Scene => ({
	active: { you: activeIn(match, "you"), rival: activeIn(match, "rival") },
	hp: {
		you: match.you.team.map((each) => each?.hp ?? 1),
		rival: match.rival.team.map((each) => each?.hp ?? 1),
	},
	...{ event: undefined, landed: false },
});

export function framesOf(before: Scene, match: Match, lasts: (kind: Event["kind"]) => number): Frame[] {
	const frames: Frame[] = [];
	let { active, hp } = before;
	for (const event of match.happened) {
		const ms = lasts(event.kind);
		if (event.kind === "in") active = { ...active, [event.who]: event.slot };
		if (event.kind !== "attack") {
			frames.push({ scene: { active, hp, event, landed: true }, ms });
			continue;
		}
		frames.push({ scene: { active, hp, event, landed: false }, ms: WINDUP_MS });
		const after = (who: Who) => hp[who].map((left, slot) => (slot === active[who] ? event[who] : left));
		hp = { you: after("you"), rival: after("rival") };
		frames.push({ scene: { active, hp, event, landed: true }, ms: ms - WINDUP_MS });
	}
	return frames;
}
