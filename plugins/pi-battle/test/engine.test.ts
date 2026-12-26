import assert from "node:assert/strict";
import { it } from "node:test";
import {
	type Battle,
	begin,
	type Choice,
	type Creature,
	canChange,
	dicer,
	effectOn,
	endFor,
	lengthOf,
	MOST_TURNS,
	machine,
	movesOf,
	play,
	type Seat,
} from "../engine.ts";
import { levelFor, tokensFor } from "../level.ts";
import { OWN, OWN_CHART, ownTeam } from "../own.ts";
import { invented } from "./invented.ts";

type Teams = (seed: number) => readonly Creature[];
type Player = (battle: Battle, seat: Seat, random: () => number) => Choice;
const anything: Player = (battle, seat, random) => {
	const side = battle.sides[seat];
	const moves = movesOf(side.team[side.active]!.creature).length;
	return canChange(side) && random() < 0.2
		? { kind: "change" }
		: { kind: "attack", move: Math.floor(random() * moves) };
};

/** Plays `count` battles; seat 0 has `more` levels over 1. */
function many(
	count: number,
	level: number,
	more: number,
	teams: Teams,
	chart = OWN_CHART,
	players = [machine, machine],
) {
	let [won, turns, time, tired] = [0, 0, 0, 0];
	for (let seed = 1; seed <= count; seed++) {
		const random = dicer(seed * 7919);
		// Who sits first changes nothing, but is told apart.
		const up: Seat = seed % 2 === 0 ? 0 : 1;
		const entry = (seat: Seat) => ({
			level: level + (seat === up ? more : 0),
			team: teams(Math.floor(random() * 2 ** 31)),
		});
		let battle = begin([entry(0), entry(1)], chart, seed);
		let played = 0;
		while (battle.end === null) {
			battle = play(battle, [players[0]!(battle, 0, random), players[1]!(battle, 1, random)]);
			time += lengthOf(battle.happened);
			assert.ok(++played <= MOST_TURNS, `battle ${seed} goes on`);
			for (const { team } of battle.sides)
				for (const { hp, most } of team) assert.ok(Number.isInteger(hp) && hp >= 0 && hp <= most);
		}
		if (battle.end.winner === up) won++;
		if (battle.end.why === "tired") tired++;
		turns += played;
	}
	const percent = (some: number) => Math.round((some / count) * 1000) / 10;
	return { won: percent(won), turns: turns / count, seconds: time / count / 1000, tired: percent(tired) };
}

const SETS: readonly (readonly [string, Teams, typeof OWN_CHART])[] = [
	["ours", ownTeam, OWN_CHART],
	["151 invented ones", invented.team, invented.chart],
];
for (const [name, teams, chart] of SETS)
	it(`${name}: always ends, in minutes, and the level is an edge and not the battle`, () => {
		const same = many(4000, 25, 0, teams, chart);
		const ten = many(4000, 25, 10, teams, chart);
		const hundredfold = many(4000, 16, 22, teams, chart);
		const most = many(1000, 5, 55, teams, chart);
		console.log(name, { same, ten, hundredfold, most });
		assert.ok(same.won > 47 && same.won < 53, `even: ${same.won}`);
		assert.ok(ten.won > 56 && ten.won < 78, `ten more: ${ten.won}`);
		assert.ok(hundredfold.won > ten.won && hundredfold.won < 92, `a hundred times the tokens: ${hundredfold.won}`);
		assert.ok(same.turns > 6 && same.turns < 15, `turns: ${same.turns}`);
		assert.ok(same.tired < 1);
	});

it("ends too when both only do anything", () => {
	const { tired } = many(3000, 5, 0, ownTeam, OWN_CHART, [anything, anything]);
	assert.ok(tired < 2);
	const change: Player = (battle, seat) =>
		canChange(battle.sides[seat]) ? { kind: "change" } : { kind: "attack", move: 0 };
	assert.equal(many(20, 5, 0, ownTeam, OWN_CHART, [change, change]).tired, 100);
});

it("the machine plays better than chance", () => {
	const { won } = many(3000, 25, 0, ownTeam, OWN_CHART, [machine, machine]);
	let better = 0;
	for (let seed = 1; seed <= 3000; seed++) {
		const random = dicer(seed);
		let battle = begin(
			[
				{ level: 25, team: ownTeam(seed) },
				{ level: 25, team: ownTeam(seed * 31) },
			],
			OWN_CHART,
			seed,
		);
		while (battle.end === null) battle = play(battle, [machine(battle, 0, random), anything(battle, 1, random)]);
		if (battle.end.winner === 0) better++;
	}
	assert.ok(won < 55 && better / 3000 > 0.6, `${better / 30}%`);
});

it("same dice, same battle; the one before isn't touched", () => {
	const start = begin(
		[
			{ level: 20, team: [OWN[0]!, OWN[1]!] },
			{ level: 20, team: [OWN[2]!, OWN[3]!] },
		],
		OWN_CHART,
		42,
	);
	const kept = structuredClone(start);
	const choices = [{ kind: "attack", move: 0 }, { kind: "change" }] as const;
	assert.deepEqual(play(start, choices), play(start, choices));
	assert.deepEqual(start, kept);
	const after = play(start, choices);
	// Whoever changes comes in before being hit.
	assert.deepEqual(
		after.happened.map(({ kind }) => kind),
		["in", "attack"],
	);
	assert.deepEqual(after.sides[1].seen, [true, true]);
	assert.equal(play(start, [{ kind: "attack", move: 99 }, choices[1]]).happened.length, 2);
});

it("types: twice, half, none, and both of a creature's count", () => {
	const chart = { a: { b: 2, c: 0.5, d: 0 } };
	assert.deepEqual(
		[["b"], ["c"], ["d"], ["b", "b"], ["b", "c"], ["z"]].map((types) => effectOn(chart, "a", types)),
		[2, 0.5, 0, 4, 1, 1],
	);
	const immune = { ...OWN[0]!, types: ["d"] };
	const attacker = { ...OWN[1]!, moves: [{ ...OWN[1]!.moves[0]!, type: "a", accuracy: 100 }] };
	const entry = (creature: Creature) => ({ level: 20, team: [creature, creature] });
	const { happened } = play(begin([entry(attacker), entry(immune)], chart, 1), [
		{ kind: "attack", move: 0 },
		{ kind: "change" },
	]);
	assert.deepEqual(happened.at(-1)!.kind === "attack" && (happened.at(-1) as { damage: number }).damage, 0);
});

it("gone or given up: the other wins, once", () => {
	const battle = begin(
		[
			{ level: 5, team: ownTeam(1) },
			{ level: 5, team: ownTeam(2) },
		],
		OWN_CHART,
		1,
	);
	const end = endFor(battle, 0, "left");
	assert.deepEqual(end.end, { winner: 1, why: "left" });
	assert.equal(endFor(end, 1, "gaveUp"), end);
});

it("the level: 5 with nothing, up to 60, and a hundred times more is 22 levels", () => {
	assert.deepEqual([0, 1e6, 1e7, 1e8, 1e9, 1e10, 1e12].map(levelFor), [5, 8, 16, 27, 38, 49, 60]);
	assert.deepEqual([Number.NaN, Number.POSITIVE_INFINITY, -5].map(levelFor), [5, 5, 5]);
	for (let level = 6; level <= 60; level++) {
		assert.equal(levelFor(tokensFor(level)), level);
		assert.equal(levelFor(tokensFor(level) - 2), level - 1);
	}
});
