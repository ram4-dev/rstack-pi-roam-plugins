// The rules of a battle, and nothing else: no clock, no network, no person. Same battle and same choices, same result,
// as the dice are in the battle. So the server can run it now, and another meeting point later.

export type Words = { es: string; en: string };
export type Move = {
	name: Words;
	type: string;
	power: number;
	/** Of 100. */
	accuracy: number;
	/** Hits with the special stats, and not with the physical ones. */
	special: boolean;
	/** The higher goes first, whoever is faster. */
	priority: number;
	/** Of 100, of the damage done: what the attacker heals, or what it costs, under 0. */
	drain: number;
};
export type Stats = { hp: number; atk: number; def: number; spa: number; spd: number; spe: number };
export type Creature = {
	id: string;
	name: Words;
	types: string[];
	stats: Stats;
	moves: Move[];
	/** Only told for now: it does nothing. `""`: none. */
	ability: Words;
	/** Where its picture is: `own:<name>`, or the number of one that the server keeps. */
	art: string;
};
/** How much an attack of one type does on another; what isn't here, 1. */
export type Chart = Record<string, Record<string, number>>;
export type Fighter = { creature: Creature; hp: number; most: number };
export type Seat = 0 | 1;
export type Side = { level: number; active: Seat; team: Fighter[]; seen: boolean[] };
export type Happened =
	| { kind: "late"; seat: Seat }
	| { kind: "in"; seat: Seat; slot: Seat }
	| {
			kind: "attack";
			seat: Seat;
			move: Words;
			/** Which of its attacks. */
			at: number;
			type: string;
			hit: boolean;
			/** What the type did: 0 none, under 1 little, over 1 a lot. */
			effect: number;
			critical: boolean;
			damage: number;
			/** What each side's active one has left. */
			hp: [number, number];
	  }
	| { kind: "faint"; seat: Seat; slot: Seat };
export type End = { winner: Seat; why: "fainted" | "tired" | "left" | "gaveUp" };
export type Battle = {
	dice: number;
	turn: number;
	chart: Chart;
	sides: [Side, Side];
	/** What the last turn did, in order. */
	happened: Happened[];
	end: End | null;
};
export type Choice = { kind: "attack"; move: number } | { kind: "change" };

export const TEAM = 2;
/** A battle always ends: from here, whoever has more health left wins. */
export const MOST_TURNS = 40;
const OWN_TYPE = 1.5;
const CRITICAL = 1.5;
const CRITICAL_ODDS = 1 / 20;

/** What an attack is when there is none: nobody is left without one. */
export const BUMP: Move = {
	...{ name: { es: "Empujón", en: "Shove" }, type: "", power: 50, accuracy: 100 },
	...{ special: false, priority: 0, drain: 0 },
};

/** Mulberry32: the next dice, and what these gave, from 0 to 1. */
export function roll(dice: number): [next: number, value: number] {
	const next = (dice + 0x6d2b79f5) | 0;
	let t = Math.imul(next ^ (next >>> 15), 1 | next);
	t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
	return [next, ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296];
}
/** The same, one after another. */
export function dicer(seed: number): () => number {
	let dice = seed | 0;
	return () => {
		const [next, value] = roll(dice);
		dice = next;
		return value;
	};
}

/** Level 60 isn't twice a 30: it is an edge. The level shown is whole; what it does in the rules is softened here. */
const soft = (level: number) => 30 + (level - 30) * 0.14;
/** So is what one creature has over another: the weakest one drawn can still win. */
const even = (stat: number) => 80 + (stat - 80) * 0.6;
export const healthOf = (stats: Stats, level: number): number =>
	Math.round(2.7 * ((2 * even(stats.hp) * soft(level)) / 100 + soft(level) + 10));
const statOf = (stat: number, level: number): number => (2 * even(stat) * soft(level)) / 100 + 5;

export const speedOf = ({ creature }: Fighter, level: number): number => statOf(creature.stats.spe, level);
export const effectOn = (chart: Chart, type: string, types: readonly string[]): number =>
	types.reduce((all, each) => all * (chart[type]?.[each] ?? 1), 1);

export const other = (seat: Seat): Seat => (seat === 0 ? 1 : 0);
export const activeOf = (side: Side): Fighter => side.team[side.active]!;
/** Whether the one on the bench can come in. */
export const canChange = (side: Side): boolean => (side.team[other(side.active)]?.hp ?? 0) > 0;
/** Its attacks; one that has none, a shove. */
export const movesOf = ({ moves }: Creature): readonly Move[] => (moves.length === 0 ? [BUMP] : moves);

export type Entry = { level: number; team: readonly Creature[] };
export function begin(entries: readonly [Entry, Entry], chart: Chart, dice: number): Battle {
	const sideOf = ({ level, team }: Entry): Side => ({
		...{ level, active: 0, seen: team.map((_each, at) => at === 0) },
		team: team.map((creature) => {
			const most = healthOf(creature.stats, level);
			return { creature, hp: most, most };
		}),
	});
	return {
		...{ dice, turn: 1, chart, happened: [], end: null },
		sides: [sideOf(entries[0]), sideOf(entries[1])],
	};
}

/** What `move` does without luck: no critical, the middle of the dice. */
export function expected(chart: Chart, from: Side, attacker: Fighter, to: Side, target: Fighter, move: Move): number {
	const [atk, def] = move.special ? (["spa", "spd"] as const) : (["atk", "def"] as const);
	const attack = statOf(attacker.creature.stats[atk], from.level);
	const guard = statOf(target.creature.stats[def], to.level);
	const base = (((2 * soft(from.level)) / 5 + 2) * move.power * (attack / guard)) / 50 + 2;
	const own = attacker.creature.types.includes(move.type) ? OWN_TYPE : 1;
	return base * own * effectOn(chart, move.type, target.creature.types) * 0.925;
}

/** Plays a turn. `late`: who didn't choose, and attacks by itself. */
export function play(before: Battle, choices: readonly [Choice, Choice], late: readonly Seat[] = []): Battle {
	if (before.end !== null) return before;
	const battle = structuredClone(before);
	const { sides, chart } = battle;
	const happened: Happened[] = late.map((seat) => ({ kind: "late", seat }));
	const next = () => {
		const [dice, value] = roll(battle.dice);
		battle.dice = dice;
		return value;
	};
	const enter = (seat: Seat) => {
		const side = sides[seat];
		side.active = other(side.active);
		side.seen[side.active] = true;
		happened.push({ kind: "in", seat, slot: side.active });
	};
	for (const seat of [0, 1] as const) if (choices[seat].kind === "change" && canChange(sides[seat])) enter(seat);
	const attacks = ([0, 1] as const).flatMap((seat) => {
		const choice = choices[seat];
		if (choice.kind !== "attack") return [];
		const fighter = activeOf(sides[seat]);
		const moves = movesOf(fighter.creature);
		const at = moves[choice.move] === undefined ? 0 : choice.move;
		const move = moves[at]!;
		const speed = speedOf(fighter, sides[seat].level);
		return [{ seat, fighter, move, at, speed, luck: next() }];
	});
	attacks.sort((a, b) => b.move.priority - a.move.priority || b.speed - a.speed || b.luck - a.luck);
	for (const { seat, fighter, move, at } of attacks) {
		if (fighter.hp <= 0) continue;
		const [side, rival] = [sides[seat], sides[other(seat)]];
		const target = activeOf(rival);
		// Whoever it was aimed at is gone: the attack is lost with them.
		if (target.hp <= 0) continue;
		const effect = effectOn(chart, move.type, target.creature.types);
		const hit = next() * 100 < move.accuracy;
		const critical = next() < CRITICAL_ODDS && hit && effect > 0;
		const spread = 0.85 + next() * 0.15;
		const whole = (expected(chart, side, fighter, rival, target, move) / 0.925) * spread * (critical ? CRITICAL : 1);
		const damage = !hit || effect === 0 ? 0 : Math.min(target.hp, Math.max(1, Math.round(whole)));
		target.hp -= damage;
		const back = Math.round((damage * move.drain) / 100);
		fighter.hp = Math.min(fighter.most, Math.max(0, fighter.hp + back));
		happened.push({
			...{ kind: "attack", seat, move: move.name, at, type: move.type, hit, effect, critical, damage },
			hp: [activeOf(sides[0]).hp, activeOf(sides[1]).hp],
		});
		for (const fallen of [other(seat), seat] as const) {
			const down = sides[fallen];
			if (activeOf(down).hp > 0) continue;
			happened.push({ kind: "faint", seat: fallen, slot: down.active });
			// Both at once: the one hit falls first, so whoever attacked wins.
			if (!canChange(down)) battle.end ??= { winner: other(fallen), why: "fainted" };
		}
		if (battle.end !== null) break;
	}
	if (battle.end === null) {
		for (const seat of [0, 1] as const) if (activeOf(sides[seat]).hp <= 0) enter(seat);
		if (battle.turn >= MOST_TURNS) {
			const left = sides.map(({ team }) => team.reduce((sum, { hp, most }) => sum + hp / most, 0));
			battle.end = { winner: left[0]! >= left[1]! ? 0 : 1, why: "tired" };
		} else battle.turn += 1;
	}
	battle.happened = happened;
	return battle;
}

/** Ends it for `loser`, who went or gave up. */
export const endFor = (battle: Battle, loser: Seat, why: "left" | "gaveUp"): Battle =>
	battle.end !== null ? battle : { ...battle, happened: [], end: { winner: other(loser), why } };

/** Any attack, for who didn't choose. */
export function anyAttack(battle: Battle, seat: Seat, random: () => number): Choice {
	return { kind: "attack", move: Math.floor(random() * movesOf(activeOf(battle.sides[seat]).creature).length) };
}

/** What the machine does: usually its best attack, at times another; and it takes out one that is badly matched. */
export function machine(battle: Battle, seat: Seat, random: () => number): Choice {
	const [side, rival] = [battle.sides[seat], battle.sides[other(seat)]];
	const target = activeOf(rival);
	const best = (from: Side, attacker: Fighter, to: Side, on: Fighter) =>
		movesOf(attacker.creature)
			.map((move, at) => ({
				at,
				worth: (Math.min(on.hp, expected(battle.chart, from, attacker, to, on, move)) * move.accuracy) / 100,
			}))
			.sort((a, b) => b.worth - a.worth);
	const mine = best(side, activeOf(side), rival, target);
	if (canChange(side) && random() < 0.5) {
		const bench = side.team[other(side.active)]!;
		const given = (one: Fighter) => best(side, one, rival, target)[0]!.worth / target.most;
		const taken = (one: Fighter) => best(rival, target, side, one)[0]!.worth / one.most;
		const now = given(activeOf(side)) - taken(activeOf(side));
		// Coming in costs a hit: it has to be worth a lot more. And one about to fall stays: a hit is all it has left.
		if (activeOf(side).hp > activeOf(side).most * 0.35 && given(bench) - taken(bench) > now + 0.3)
			return { kind: "change" };
	}
	const pick = random() < 0.75 ? 0 : Math.floor(random() * mine.length);
	return { kind: "attack", move: mine[pick]!.at };
}

/** What the page takes to show each thing that happened, in ms: the server waits it before counting the next turn. */
export const LASTS: Readonly<Record<Happened["kind"], number>> = { late: 900, in: 1000, attack: 1900, faint: 1100 };
export const lengthOf = (happened: readonly Happened[]): number =>
	happened.reduce((sum, { kind }) => sum + LASTS[kind], 0);
