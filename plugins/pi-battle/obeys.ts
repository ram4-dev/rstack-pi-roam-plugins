// Whether a referee follows the rules. It throws the dice, so they can't be thrown again here; but everything it tells
// has to be something that the rules allow: who may act, in which order, what each attack may take, and who wins.
import type { Chart, Creature, Fighter, Side } from "./engine.ts";
import { effectOn, expected, healthOf, MOST_TURNS, movesOf, other, speedOf } from "./engine.ts";
import { EVEN_LEVEL, type FarMatch, type Pick, type Seat } from "./wire.ts";

export type Known = { readonly creatures: readonly [readonly Creature[], readonly Creature[]]; readonly chart: Chart };
/** What this Pi knows by itself of the battle, whatever it is told. */
export type Mine = {
	/** What was chosen this turn, if anything was. */
	readonly pick: Pick | undefined;
	/** For how long the rival has been said to be gone, by this Pi's clock. */
	readonly goneFor: number;
	/** The line was cut since `before`: turns may have gone by unseen. */
	readonly wasCut: boolean;
	/** How long ago the turn of `before` began, by this Pi's clock. */
	readonly turnFor: number;
};
/** `ok`: as it should be. `unseen`: it may be, but nobody here can tell. `wrong`: it can't. */
export type Verdict = "ok" | "unseen" | "wrong";

const SEATS = [0, 1] as const;
/** A minute, and what a clock and a line may be late. */
const GONE_AT_LEAST_MS = 50_000;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A battle just begun: whole, and as these creatures are. */
export function begins(match: FarMatch, { creatures }: Known): boolean {
	return (
		match.turn === 1 &&
		match.end === null &&
		!match.chose &&
		match.happened.length === 0 &&
		SEATS.every((seat) => {
			const most = creatures[seat].map(({ stats }) => healthOf(stats, EVEN_LEVEL));
			const { active, hp } = match.sides[seat];
			return active === 0 && same(match.sides[seat].most, most) && same(hp, most);
		})
	);
}

export function follows(before: FarMatch, after: FarMatch, known: Known, mine: Mine): Verdict {
	const fixed = ({ id, seat, set, seeds, sides }: FarMatch) => [
		id,
		seat,
		set,
		seeds,
		sides.map(({ name, most }) => [name, most]),
	];
	if (!same(fixed(before), fixed(after))) return "wrong";
	const state = ({ turn, sides, happened, end }: FarMatch) => [turn, sides, happened, end];
	if (same(state(before), state(after))) return "ok";
	// Ended is ended.
	if (before.end !== null) return "wrong";
	const { end } = after;
	if (end !== null && (end.why === "left" || end.why === "gaveUp")) {
		const still = after.turn === before.turn && same(after.sides, before.sides);
		const doubt = mine.wasCut ? "unseen" : "wrong";
		if (end.winner !== after.seat || (!still && !mine.wasCut)) return doubt;
		if (!still && (after.turn < before.turn || after.turn > MOST_TURNS)) return "wrong";
		if (!still && !couldBe(before, after, known, mine)) return "unseen";
		const goneFor = mine.wasCut ? Math.max(mine.goneFor, mine.turnFor) : mine.goneFor;
		return end.why === "gaveUp" || goneFor >= GONE_AT_LEAST_MS ? "ok" : doubt;
	}
	if (after.turn - before.turn + (end === null ? 0 : 1) === 1 && played(before, after, known, mine)) return "ok";
	if (!mine.wasCut || after.turn < before.turn || after.turn > MOST_TURNS) return "wrong";
	return couldBe(before, after, known, mine) ? "ok" : "unseen";
}

/** The shortest that a turn takes when one of the two doesn't choose, less what a clock may be off. */
const TURN_AT_LEAST_MS = 28_000;
/**
 * Whether `after` may have come of `before` while the line was cut: no more turns than there was time for, as nobody
 * chose here, and nobody hurt more than those turns allow.
 */
function couldBe(before: FarMatch, after: FarMatch, { creatures, chart }: Known, { pick, turnFor }: Mine): boolean {
	const { end } = after;
	const isGone = end !== null && (end.why === "left" || end.why === "gaveUp");
	const turns = after.turn - before.turn + (end === null || isGone ? 0 : 1);
	// One may have been chosen already.
	if (turns > Math.floor(turnFor / TURN_AT_LEAST_MS) + (pick === undefined ? 0 : 1)) return false;
	const side = (seat: Seat): Side => ({
		...{ level: EVEN_LEVEL, active: 0, seen: [true, true] },
		team: creatures[seat].map((creature): Fighter => {
			const most = healthOf(creature.stats, EVEN_LEVEL);
			return { creature, hp: most, most };
		}),
	});
	const isOut = (seat: Seat) => after.sides[seat].hp.every((hp) => hp === 0);
	if (end === null || isGone ? isOut(0) || isOut(1) : end.why !== "fainted" || !isOut(other(end.winner))) return false;
	return SEATS.every((seat) => {
		const [mine, theirs] = [side(seat), side(other(seat))];
		const hits = theirs.team.flatMap((from) =>
			movesOf(from.creature).flatMap((move) =>
				mine.team.map((to) => (expected(chart, theirs, from, mine, to, move) / 0.925) * 1.5),
			),
		);
		const [was, is] = [before.sides[seat].hp, after.sides[seat].hp];
		const lost = was.reduce((sum, hp, slot) => sum + Math.max(0, hp - is[slot]!), 0);
		const isBack = was.some((hp, slot) => hp === 0 && is[slot]! > 0);
		return (
			!isBack &&
			lost <= Math.ceil(Math.max(...hits)) * turns &&
			is.every((hp, slot) => hp <= after.sides[seat].most[slot]!)
		);
	});
}

/** Whether `after` is `before` and one turn more. */
function played(before: FarMatch, after: FarMatch, { creatures, chart }: Known, { pick }: Mine): boolean {
	const sides = SEATS.map(
		(seat): Side => ({
			level: EVEN_LEVEL,
			active: before.sides[seat].active as Seat,
			seen: [true, true],
			team: creatures[seat].map(
				(creature, slot): Fighter => ({
					...{ creature, hp: before.sides[seat].hp[slot]!, most: before.sides[seat].most[slot]! },
				}),
			),
		}),
	) as [Side, Side];
	const active = (seat: Seat) => sides[seat].team[sides[seat].active]!;
	const bench = (seat: Seat) => sides[seat].team[other(sides[seat].active)]!;
	const late = new Set<Seat>();
	const changed = new Set<Seat>();
	const attacked: Seat[] = [];
	const fell = new Set<Seat>();
	let first: { speed: number; priority: number } | undefined;
	let last: Seat | undefined;
	/** One that is down is told so before anything else happens. */
	let due: Seat[] = [];
	for (const event of after.happened) {
		const { kind, seat } = event;
		if (due.length > 0 && !(kind === "faint" && due.includes(seat))) return false;
		if (kind === "late") {
			if (late.has(seat) || changed.size + attacked.length > 0) return false;
			late.add(seat);
		} else if (kind === "in") {
			const isForced = active(seat).hp === 0;
			if (event.slot !== other(sides[seat].active) || bench(seat).hp === 0) return false;
			if (!isForced && (attacked.length > 0 || changed.has(seat) || late.has(seat))) return false;
			if (!isForced) changed.add(seat);
			sides[seat].active = event.slot as Seat;
		} else if (kind === "faint") {
			if (!due.includes(seat) || event.slot !== sides[seat].active) return false;
			due = due.filter((each) => each !== seat);
			fell.add(seat);
		} else {
			const [from, to] = [active(seat), active(other(seat))];
			const move = movesOf(from.creature)[event.move];
			if (move === undefined || attacked.includes(seat) || changed.has(seat)) return false;
			if (from.hp === 0 || to.hp === 0 || fell.has(seat)) return false;
			if (seat === after.seat && pick !== undefined && !late.has(seat) && pick !== `${event.move}`) return false;
			const speed = speedOf(from, EVEN_LEVEL);
			if (
				first !== undefined &&
				(move.priority > first.priority || (move.priority === first.priority && speed > first.speed))
			)
				return false;
			first ??= { speed, priority: move.priority };
			const effect = effectOn(chart, move.type, to.creature.types);
			if (event.effect !== effect || (event.critical && (!event.hit || effect === 0))) return false;
			if (!event.hit && move.accuracy === 100) return false;
			const damage = to.hp - event.hp[other(seat)];
			if (!event.hit || effect === 0) {
				if (damage !== 0) return false;
			} else {
				const whole =
					(expected(chart, sides[seat], from, sides[other(seat)], to, move) / 0.925) * (event.critical ? 1.5 : 1);
				const [least, most] = [Math.max(1, Math.round(whole * 0.85)), Math.max(1, Math.round(whole))];
				if (damage < Math.min(to.hp, least) || damage > Math.min(to.hp, most)) return false;
			}
			to.hp -= damage;
			from.hp = Math.min(from.most, Math.max(0, from.hp + Math.round((damage * move.drain) / 100)));
			if (from.hp !== event.hp[seat]) return false;
			attacked.push(seat);
			last = seat;
			due = [other(seat), seat].filter((each): each is Seat => active(each as Seat).hp === 0);
		}
	}
	if (due.length > 0) return false;
	const mineChanged = changed.has(after.seat);
	if (pick !== undefined && !late.has(after.seat) && mineChanged !== (pick === "change")) return false;
	const isOut = (seat: Seat) => sides[seat].team.every(({ hp }) => hp === 0);
	const out = SEATS.filter(isOut);
	// Who could act did, unless it was over first, or whoever they aimed at was gone.
	for (const seat of SEATS)
		if (
			!changed.has(seat) &&
			!attacked.includes(seat) &&
			!fell.has(seat) &&
			!fell.has(other(seat)) &&
			out.length === 0
		)
			return false;
	const { end } = after;
	if (out.length > 0) {
		// Both at once: whoever attacked wins.
		const winner = out.length === 2 ? last : other(out[0]!);
		if (end?.why !== "fainted" || end.winner !== winner) return false;
	} else if (after.happened.length === 0 || SEATS.some((seat) => active(seat).hp === 0)) return false;
	else if (before.turn >= MOST_TURNS) {
		const left = SEATS.map((seat) => sides[seat].team.reduce((sum, { hp, most }) => sum + hp / most, 0)) as [
			number,
			number,
		];
		if (end?.why !== "tired" || end.winner !== (left[0] >= left[1] ? 0 : 1)) return false;
	} else if (end !== null) return false;
	return SEATS.every(
		(seat) =>
			(sides[seat].active === after.sides[seat].active || isOut(seat)) &&
			same(
				sides[seat].team.map(({ hp }) => hp),
				after.sides[seat].hp,
			),
	);
}
