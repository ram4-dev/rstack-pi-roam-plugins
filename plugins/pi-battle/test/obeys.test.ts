// What a referee tells is compared with what the rules allow: the real one always passes, and one that lies doesn't.
import assert from "node:assert/strict";
import { it } from "node:test";
import { begin, type Choice, type Creature, canChange, dicer, movesOf, play, type Seat } from "../engine.ts";
import { begins, follows, type Known } from "../obeys.ts";
import { OWN_CHART, ownTeam } from "../own.ts";
import { EVEN_LEVEL, type FarMatch, type Pick } from "../wire.ts";
import { invented } from "./invented.ts";

type Battle = ReturnType<typeof begin>;
/** As the referee tells it, to `seat`. */
function told(battle: Battle, seat: Seat): FarMatch {
	const side = (which: Seat) => {
		const { active, team } = battle.sides[which];
		return { name: `P${which}`, active, hp: team.map(({ hp }) => hp), most: team.map(({ most }) => most) };
	};
	return {
		...{ id: "m", seat, set: "own", seeds: [1, 2], turn: battle.turn, sides: [side(0), side(1)] },
		happened: battle.happened.map((each) => {
			const event = { kind: each.kind, seat: each.seat, slot: 0, move: 0, hit: true, effect: 1, critical: false };
			if (each.kind === "late") return { ...event, hp: [0, 0] };
			if (each.kind !== "attack") return { ...event, slot: each.slot, hp: [0, 0] };
			const { at, hit, effect, critical, hp } = each;
			return { ...event, move: at, hit, effect, critical, hp };
		}),
		...{ at: 1, endsAt: 2, chose: false, goneAt: 0, end: battle.end as FarMatch["end"] },
		again: { you: false, rival: false, there: true },
	};
}
/** A whole battle at random, step by step: what was told before and after, and what `seat` had chosen. */
function* steps(seed: number, creatures: readonly [Creature[], Creature[]], chart: Known["chart"], seat: Seat) {
	const random = dicer(seed);
	const entry = (which: Seat) => ({ level: EVEN_LEVEL, team: creatures[which] });
	let battle = begin([entry(0), entry(1)], chart, seed);
	const known: Known = { creatures, chart };
	assert.ok(begins(told(battle, seat), known));
	while (battle.end === null) {
		const choice = (which: Seat): Choice => {
			const side = battle.sides[which];
			if (canChange(side) && random() < 0.25) return { kind: "change" };
			return { kind: "attack", move: Math.floor(random() * movesOf(side.team[side.active]!.creature).length) };
		};
		const choices: [Choice, Choice] = [choice(0), choice(1)];
		const isLate = random() < 0.1 && choices[seat].kind === "attack";
		const next = play(battle, choices, isLate ? [seat] : []);
		const chosen = choices[seat];
		const pick = (chosen.kind === "change" ? "change" : `${chosen.move}`) as Pick;
		yield { before: told(battle, seat), after: told(next, seat), pick: isLate ? undefined : pick, known, random };
		battle = next;
	}
}
const CALM = { goneFor: 0, wasCut: false, turnFor: 0 } as const;

it("thousands of battles by the rules, and not one is doubted", () => {
	let turns = 0;
	for (let seed = 1; seed <= 3000; seed++) {
		const isOwn = seed % 2 === 0;
		const team = isOwn ? ownTeam : invented.team;
		const chart = isOwn ? OWN_CHART : invented.chart;
		for (const { before, after, pick, known } of steps(
			seed,
			[team(seed), team(seed * 7)],
			chart,
			(seed % 3 === 0 ? 1 : 0) as Seat,
		)) {
			turns++;
			assert.equal(
				follows(before, after, known, { ...CALM, pick }),
				"ok",
				JSON.stringify({ seed, pick, before, after }),
			);
			assert.equal(follows(after, { ...after, goneAt: 5, chose: true }, known, { ...CALM, pick: undefined }), "ok");
		}
	}
	assert.ok(turns > 20_000);
});

it("one that lies is caught: more damage, another's attack, somebody who can't, a turn less, an end that isn't", () => {
	let [lies, caught] = [0, 0];
	const change: ((match: FarMatch, random: () => number) => void)[] = [
		(match, random) => {
			const seat = random() < 0.5 ? 0 : 1;
			match.sides[seat].hp[match.sides[seat].active]! = 0;
		},
		(match) => {
			match.sides[0].hp = [...match.sides[0].most];
			match.sides[1].hp = [...match.sides[1].most];
		},
		(match) => {
			match.turn += 1;
		},
		(match) => {
			match.end = match.end === null ? { winner: match.seat, why: "fainted" } : null;
		},
		(match) => {
			match.end = { winner: match.seat, why: "tired" };
		},
		(match) => {
			match.end = { winner: match.seat, why: "left" };
		},
		(match) => {
			if (match.end !== null) match.end = { ...match.end, winner: match.end.winner === 0 ? 1 : 0 };
			else match.happened = [];
		},
		(match) => {
			match.happened = [...match.happened, ...match.happened];
		},
		(match) => {
			match.sides[0].most = [9999, 9999];
		},
		(match) => {
			match.seeds = [8, 8];
		},
		(match) => {
			for (const each of match.happened) if (each.kind === "attack") each.effect = each.effect === 4 ? 2 : 4;
		},
	];
	for (let seed = 1; seed <= 400; seed++)
		for (const { before, after, pick, known, random } of steps(
			seed,
			[ownTeam(seed), ownTeam(seed * 7)],
			OWN_CHART,
			0,
		))
			for (const lie of change) {
				const said = structuredClone(after);
				lie(said, random);
				if (JSON.stringify(said) === JSON.stringify(after)) continue;
				lies++;
				if (follows(before, said, known, { ...CALM, pick }) === "wrong") caught++;
			}
	assert.equal(caught, lies);
	assert.ok(lies > 10_000, `${lies}`);
});

it("what wasn't seen isn't taken for true, nor for a lie", () => {
	const [step] = steps(5, [ownTeam(5), ownTeam(6)], OWN_CHART, 0);
	const { before, known } = step!;
	const later = { ...before, turn: 9, happened: [] };
	const cut = { pick: undefined, goneFor: 0, wasCut: true, turnFor: 0 };
	assert.equal(follows(before, later, known, cut), "unseen");
	assert.equal(follows(before, later, known, { ...cut, wasCut: false }), "wrong");
	const left: FarMatch = { ...before, end: { winner: 0, why: "left" } };
	assert.equal(follows(before, left, known, { ...CALM, pick: undefined }), "wrong");
	assert.equal(follows(before, left, known, { ...CALM, pick: undefined, goneFor: 59_000 }), "ok");
	assert.equal(follows(before, left, known, cut), "unseen");
	assert.equal(follows(before, left, known, { ...cut, turnFor: 61_000 }), "ok", "they went while the line was cut");
	assert.equal(follows(left, before, known, cut), "wrong", "ended is ended");
	assert.equal(
		follows(before, { ...before, end: { winner: 1, why: "gaveUp" } }, known, { ...CALM, pick: undefined }),
		"wrong",
	);
});

it("turns that went by with the line cut are believed if there was time for them, and only for what they may do", () => {
	let [seen, ok] = [0, 0];
	for (let seed = 1; seed <= 300; seed++) {
		const all = [...steps(seed, [ownTeam(seed), ownTeam(seed * 7)], OWN_CHART, 0)];
		for (const [at, { before, known }] of all.entries()) {
			const last = all[Math.min(all.length - 1, at + 1)]!.after;
			const cut = { pick: undefined, goneFor: 0, wasCut: true, turnFor: 61_000 };
			seen++;
			if (follows(before, last, known, cut) === "ok") ok++;
			assert.notEqual(follows(before, last, known, cut), "wrong");
			if (at < all.length - 1)
				assert.equal(follows(before, last, known, { ...cut, turnFor: 5_000 }), "unseen", "no time for it");
		}
	}
	assert.equal(ok, seen);
	const [step] = steps(5, [ownTeam(5), ownTeam(6)], OWN_CHART, 0);
	const { before, known } = step!;
	const [mine, theirs] = before.sides;
	const won: FarMatch = { ...before, sides: [mine, { ...theirs, hp: [0, 0] }], end: { winner: 0, why: "fainted" } };
	assert.equal(follows(before, won, known, { pick: undefined, goneFor: 0, wasCut: true, turnFor: 31_000 }), "unseen");
});
