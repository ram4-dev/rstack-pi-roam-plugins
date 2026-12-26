// The arena with a clock of the test's own: who finds whom, what time decides, and what each one is told.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it, mock } from "node:test";
import { Arena, ASK_MS, GONE_MS, type Outside, TURN_MS } from "../arena.ts";
import { dicer } from "../engine.ts";
import { levelFor } from "../level.ts";
import { type Person, type Playing, personOf, playingOf } from "../store.ts";
import { invented } from "./invented.ts";

type World = Awaited<ReturnType<typeof world>>;
let w: World;
const settle = async () => {
	for (let times = 0; times < 20; times++) await Promise.resolve();
};

async function world(before?: { people: Person[]; battles: Playing[] }) {
	const random = dicer(5);
	const kept = new Map<string, string>();
	const people = new Map<string, string>();
	const failed: unknown[] = [];
	const state = {
		day: "2026-01-01",
		reachable: true,
		draws: 0,
		breaks: false,
		holds: undefined as Promise<void> | undefined,
	};
	const out: Outside = {
		now: Date.now,
		random,
		draw: async (wanted) => {
			state.draws++;
			await state.holds;
			if (state.breaks) throw new SyntaxError("Unexpected end of JSON input");
			if (!wanted()) return undefined;
			if (!state.reachable) return "unreachable";
			return { creatures: invented.team(state.draws), types: {}, chart: invented.chart };
		},
		put: (rows) => {
			for (const { kind, id, body } of rows) kept.set(`${kind}/${id}`, body);
		},
		drop: (kind, id) => void kept.delete(`${kind}/${id}`),
		today: () => state.day,
		changed: () => undefined,
		failed: (error) => void failed.push(error),
	};
	const arena = new Arena(out);
	arena.restore(before?.people ?? [], before?.battles ?? []);
	const come = async (person: string, tokens = 0) => {
		people.set(person, person.toUpperCase());
		arena.enter(person, person.toUpperCase());
		arena.here(people);
		await settle();
		arena.levels(new Map([[person, { tokens, sessions: 1 }]]), levelFor);
	};
	const go = (person: string) => {
		people.delete(person);
		arena.here(people);
	};
	const view = (person: string) => arena.viewOf(person);
	const match = (person: string) => {
		const { match } = view(person);
		assert.ok(match !== null, `${person} plays`);
		return match;
	};
	const attack = (person: string) => {
		const { id, turn } = match(person);
		arena.choose(person, id, turn, "0");
	};
	return { arena, state, kept, come, go, view, match, attack, failed };
}

beforeEach(async () => {
	mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
	w = await world();
	await w.come("ana", 1e8);
	await w.come("beto");
});
afterEach(() => {
	w.arena.close();
	mock.timers.reset();
});

it("two who look for a battle find each other; one is seen by who doesn't", async () => {
	w.arena.seek("ana", true);
	assert.deepEqual(w.view("beto").seekers, [{ person: "ana", name: "ANA", level: 5 }]);
	assert.deepEqual(w.view("ana").seekers, []);
	w.arena.seek("beto", true);
	assert.equal(w.match("ana").rival.name, "BETO");
	assert.equal(w.match("beto").rival.name, "ANA");
	assert.deepEqual([w.view("ana").seeking, w.view("ana").seekers.length], [0, 0]);
	// Playing, neither can look for another.
	w.arena.seek("ana", true);
	assert.equal(w.view("ana").seeking, 0);
});

it("asked: yes, no, or no answer; and a no isn't a battle a moment later", () => {
	w.arena.ask("beto", "ana");
	assert.equal(w.view("beto").refused, "gone", "ana wasn't looking");
	w.arena.seek("ana", true);
	w.arena.ask("beto", "ana");
	assert.deepEqual(
		w.view("ana").asked.map(({ name }) => name),
		["BETO"],
	);
	w.arena.answer("ana", "beto", false);
	assert.deepEqual([w.view("beto").refused, w.view("beto").asking, w.view("ana").asked.length], ["no", null, 0]);
	w.arena.seek("beto", true);
	assert.equal(w.view("beto").match, null);
	w.arena.seek("beto", false);
	w.arena.seek("ana", false);
	w.arena.seek("ana", true);
	w.arena.ask("beto", "ana");
	mock.timers.tick(ASK_MS + 50);
	assert.deepEqual([w.view("beto").refused, w.view("ana").asked.length], ["silent", 0]);
	w.arena.ask("beto", "ana");
	w.arena.answer("ana", "beto", true);
	assert.equal(w.match("ana").rival.name, "BETO");
	// Nobody answers for another, nor what wasn't asked.
	w.arena.answer("beto", "ana", true);
});

it("a turn is played once both chose, and only once", () => {
	w.arena.seek("ana", true);
	w.arena.seek("beto", true);
	const { id } = w.match("ana");
	w.attack("ana");
	assert.deepEqual([w.match("ana").turn, w.match("ana").chose, w.match("beto").chose], [1, true, false]);
	// What the other chose isn't told.
	assert.ok(!JSON.stringify(w.match("beto")).includes('"chose":true'));
	w.arena.choose("ana", id, 1, "1");
	w.attack("beto");
	assert.equal(w.match("ana").turn, 2);
	w.arena.choose("beto", id, 1, "0");
	assert.equal(w.match("beto").chose, false, "that turn was over");
	w.arena.choose("carla", id, 2, "0");
	w.arena.giveUp("carla", id);
	assert.equal(w.match("ana").end, null);
	const [mine, theirs] = [w.match("ana"), w.match("beto")];
	assert.deepEqual(
		mine.happened.map(({ who, you, rival }) => [who, you, rival]),
		theirs.happened.map(({ who, you, rival }) => [who === "you" ? "rival" : "you", rival, you]),
	);
});

it("of the rival, only what is in sight: not its bench, nor its attacks, nor their tokens", () => {
	w.arena.levels(new Map([["ana", { tokens: 123_456_789, sessions: 3 }]]), levelFor);
	w.arena.seek("ana", true);
	assert.ok(!JSON.stringify(w.view("beto")).includes("123456789"));
	w.arena.seek("beto", true);
	const { rival, you } = w.match("beto");
	assert.equal(rival.level, 28);
	assert.deepEqual([rival.team[0]!.moves, rival.team[1]], [[], null]);
	assert.equal(you.team[0]!.moves.length, 4);
	const text = JSON.stringify(w.view("beto"));
	assert.ok(!text.includes("123456789") && !text.includes("dice"));
});

it("who doesn't choose attacks anyway once the time is up", () => {
	w.arena.seek("ana", true);
	w.arena.seek("beto", true);
	w.attack("ana");
	mock.timers.tick(TURN_MS + 50);
	const { turn, happened } = w.match("beto");
	assert.equal(turn, 2);
	assert.deepEqual([happened[0]!.kind, happened[0]!.who], ["late", "you"]);
	// What happened is seen before the next turn's time begins.
	assert.ok(w.match("beto").endsAt > Date.now() + TURN_MS);
});

it("who goes for a minute loses; for less, nothing happens", () => {
	w.arena.seek("ana", true);
	w.arena.seek("beto", true);
	w.go("ana");
	assert.ok(w.match("beto").goneAt > 0);
	mock.timers.tick(GONE_MS - 5_000);
	w.arena.here(
		new Map([
			["ana", "ANA"],
			["beto", "BETO"],
		]),
	);
	assert.equal(w.match("beto").goneAt, 0);
	mock.timers.tick(10_000);
	assert.equal(w.match("beto").end, null);
	w.go("beto");
	mock.timers.tick(GONE_MS + 50);
	assert.deepEqual(w.match("ana").end, { won: true, why: "left" });
	assert.deepEqual([w.view("ana").won, w.view("beto").lost, w.view("beto").past[0]!.why], [1, 1, "left"]);
});

it("against the machine, to the end; and another", async () => {
	await w.arena.machine("ana");
	await settle();
	assert.ok(w.match("ana").rival.machine && Math.abs(w.match("ana").rival.level - w.match("ana").you.level) <= 2);
	for (let turns = 0; w.match("ana").end === null; turns++) {
		w.attack("ana");
		assert.ok(turns < 60);
	}
	const { won, lost, past } = w.view("ana");
	assert.deepEqual([won + lost, past.length, past[0]!.machine], [1, 1, true]);
	const { id } = w.match("ana");
	w.arena.again("ana", id);
	await settle();
	assert.ok(w.match("ana").id !== id && w.match("ana").end === null);
});

it("a rematch is of two; and it can be left", () => {
	w.arena.seek("ana", true);
	w.arena.seek("beto", true);
	const { id } = w.match("ana");
	w.arena.giveUp("ana", id);
	assert.deepEqual(w.match("beto").end, { won: true, why: "gaveUp" });
	w.arena.giveUp("beto", id);
	assert.equal(w.view("ana").lost, 1, "counted once");
	w.arena.again("ana", id);
	assert.deepEqual(w.match("beto").again, { you: false, rival: true, there: true });
	w.arena.again("beto", id);
	assert.notEqual(w.match("ana").id, id);
	const second = w.match("ana").id;
	w.arena.giveUp("beto", second);
	w.arena.leave("beto", second);
	assert.equal(w.view("beto").match, null);
	assert.equal(w.match("ana").again.there, false);
	w.arena.again("ana", second);
	assert.equal(w.match("ana").again.you, false);
	w.arena.leave("ana", second);
	assert.deepEqual(
		[...w.kept.keys()].filter((key) => key.startsWith("battle")),
		[],
	);
});

it("a battle outlives Pi's stop, and each has a minute to come back", async () => {
	w.arena.seek("ana", true);
	w.arena.seek("beto", true);
	w.attack("ana");
	w.attack("beto");
	const of = (kind: string) =>
		[...w.kept].flatMap(([key, body]) => (key.startsWith(kind) ? [JSON.parse(body) as unknown] : []));
	const before = w.match("ana");
	w.arena.close();
	const after = await world({ people: of("person") as Person[], battles: of("battle") as Playing[] });
	mock.timers.tick(20_000);
	await after.come("ana");
	assert.deepEqual([after.match("ana").turn, after.match("ana").you], [before.turn, before.you]);
	assert.equal(after.match("ana").end, null);
	mock.timers.tick(GONE_MS);
	assert.deepEqual(after.match("ana").end, { won: true, why: "left" });
	after.arena.close();
});

it("another draw, once a day; one that can't be had says so, and the day isn't spent", async () => {
	const names = (person: string) => w.view(person).team.map(({ creature }) => creature.id);
	const draws = w.state.draws;
	await w.arena.redraw("ana");
	assert.equal(w.state.draws, draws + 1);
	assert.equal(w.view("ana").canDraw, false);
	await w.arena.redraw("ana");
	assert.equal(w.state.draws, draws + 1);
	w.state.day = "2026-01-02";
	assert.equal(w.view("ana").canDraw, true);
	const before = names("ana");
	w.state.reachable = false;
	await w.arena.redraw("ana");
	const view = w.view("ana");
	assert.deepEqual([view.unreachable, names("ana"), view.ready, view.canDraw], [true, before, true, true]);
	w.state.reachable = true;
	await w.arena.redraw("ana");
	assert.deepEqual([w.view("ana").unreachable, w.view("ana").canDraw], [false, false]);
	assert.notDeepEqual(names("ana"), before);
});

it("nothing to play with: it says so, is asked for again by whoever wants, and never invents them", async () => {
	w.state.reachable = false;
	await w.come("carla");
	const none = w.view("carla");
	assert.deepEqual([none.ready, none.unreachable, none.drawing, none.team], [false, true, false, []]);
	w.arena.seek("carla", true);
	await w.arena.machine("carla");
	assert.deepEqual([w.view("carla").seeking, w.view("carla").match], [0, null]);
	await w.arena.retry("carla");
	assert.deepEqual([w.view("carla").ready, w.view("carla").unreachable], [false, true]);
	const go = hold();
	const waiting = w.arena.retry("carla");
	assert.deepEqual([w.view("carla").unreachable, w.view("carla").drawing], [false, true], "it is being tried");
	w.state.reachable = true;
	go();
	await waiting;
	assert.deepEqual([w.view("carla").ready, w.view("carla").team.length], [true, 2]);
	// With a team, against the machine: whose can't be had.
	await w.arena.machine("ana");
	w.arena.giveUp("ana", w.match("ana").id);
	w.arena.leave("ana", w.match("ana").id);
	await settle();
	await w.arena.machine("beto");
	w.arena.giveUp("beto", w.match("beto").id);
	w.arena.leave("beto", w.match("beto").id);
	w.state.reachable = false;
	for (let times = 0; times < 3 && !w.view("ana").unreachable; times++) {
		await w.arena.machine("ana");
		const { match } = w.view("ana");
		if (match === null) continue;
		w.arena.giveUp("ana", match.id);
		w.arena.leave("ana", match.id);
	}
	assert.deepEqual([w.view("ana").match, w.view("ana").unreachable, w.view("ana").ready], [null, true, true]);
	w.state.reachable = true;
	await w.arena.retry("ana");
	assert.equal(w.view("ana").unreachable, false);
});

it("what 0.1 kept: battles won stay, a pair of the plugin's own goes, and so does a battle with them", async () => {
	const past = [{ at: 5, rival: "Beto", machine: false, won: true, why: "fainted" as const }];
	const theirs = { drawnOn: "", won: 3, lost: 1, past };
	const team = { creatures: invented.team(3), types: {}, chart: invented.chart };
	const own = { ...team, creatures: team.creatures.map((each) => ({ ...each, id: "own-x", art: "own:x" })) };
	const people = [
		{ person: "ana", own, api: null, ...theirs },
		{ person: "beto", own, api: team, ...theirs },
	].map(personOf);
	assert.ok(people.every((each) => !("own" in each) && !("api" in each)));
	assert.deepEqual(personOf(people[1]!), people[1]);
	w.arena.seek("ana", true);
	w.arena.seek("beto", true);
	const [playing] = [...w.kept].flatMap(([key, body]) =>
		key.startsWith("battle") ? [JSON.parse(body) as Playing] : [],
	);
	assert.equal(playingOf(playing!), playing);
	const old = structuredClone(playing!);
	old.battle.sides[0].team[1]!.creature.art = "own:x";
	assert.equal(playingOf(old), undefined);
	const after = await world({ people, battles: [] });
	const draws = after.state.draws;
	await after.come("ana");
	await after.come("beto");
	assert.ok(after.state.draws > draws);
	for (const person of ["ana", "beto"]) {
		const { ready, won, lost, past: kept, team } = after.view(person);
		assert.deepEqual([ready, won, lost, kept, team.length], [true, 3, 1, past, 2]);
	}
	assert.deepEqual(
		after.view("beto").team.map(({ creature }) => creature.id),
		team.creatures.map(({ id }) => id),
	);
	after.arena.close();
});

it("what an ability or an attack is, is told of one's own only", () => {
	const [mine] = w.view("ana").team;
	const id = Number(mine!.creature.art);
	assert.equal(w.arena.calledOf("ana", id, -1), "");
	assert.equal(w.arena.calledOf("ana", id, 2), mine!.creature.moves[2]!.name.en);
	const his = w.view("beto").team.map(({ creature }) => Number(creature.art));
	const other = his.find((each) => !w.view("ana").team.some(({ creature }) => creature.art === `${each}`))!;
	assert.equal(w.arena.calledOf("ana", other, -1), undefined);
	assert.equal(w.arena.calledOf("nadie", id, -1), undefined);
});

it("who closes the page stops looking, and a reload doesn't", async () => {
	w.arena.seek("ana", true);
	w.go("ana");
	assert.deepEqual(w.view("beto").seekers, []);
	mock.timers.tick(1000);
	await w.come("ana");
	assert.equal(w.view("beto").seekers.length, 1);
	w.go("ana");
	mock.timers.tick(5000);
	await w.come("ana");
	assert.equal(w.view("ana").seeking, 0);
});

/** Every draw waits until it is let go. */
function hold(): () => void {
	let go = () => {};
	w.state.holds = new Promise((done) => {
		go = done;
	});
	return () => {
		w.state.holds = undefined;
		go();
	};
}

it("a draw that breaks is told, and nobody is left without an answer", async () => {
	const unhandled: unknown[] = [];
	const note = (error: unknown) => void unhandled.push(error);
	process.on("unhandledRejection", note);
	w.state.breaks = true;
	await w.come("carla");
	await w.arena.machine("ana");
	await w.arena.redraw("ana");
	await new Promise((done) => setImmediate(done));
	process.off("unhandledRejection", note);
	assert.deepEqual(unhandled, []);
	assert.ok(w.failed.length > 0);
	assert.equal(w.view("carla").unreachable, true);
	w.state.breaks = false;
	await w.arena.retry("carla");
	assert.equal(w.view("carla").ready, true);
});

it("who goes and comes back while their team is on its way gets one", async () => {
	const go = hold();
	await w.come("carla");
	w.go("carla");
	await w.come("carla");
	assert.equal(w.view("carla").ready, false);
	go();
	await settle();
	assert.deepEqual([w.view("carla").ready, w.view("carla").team.length], [true, 2]);
});

it("a no stands while they look, however many times they are asked", () => {
	w.arena.seek("ana", true);
	let shown = 0;
	for (let times = 0; times < 20; times++) {
		w.arena.ask("beto", "ana");
		shown += w.view("ana").asked.length;
		w.arena.answer("ana", "beto", false);
	}
	assert.deepEqual([shown, w.view("beto").refused], [1, "no"]);
	w.arena.seek("ana", false);
	w.arena.seek("ana", true);
	w.arena.ask("beto", "ana");
	assert.equal(w.view("ana").asked.length, 1);
});

it("nobody plays who isn't there: neither on the list, nor asked, nor against the machine", async () => {
	w.go("ana");
	w.arena.seek("ana", true);
	assert.deepEqual([w.view("beto").seekers, w.view("ana").seeking], [[], 0]);
	w.arena.seek("beto", true);
	w.arena.ask("ana", "beto");
	assert.deepEqual([w.view("beto").match, w.view("beto").asked], [null, []]);
	await w.come("ana");
	w.arena.ask("ana", "beto");
	assert.equal(w.view("beto").asked.length, 1);
	w.go("ana");
	assert.equal(w.view("beto").asked.length, 0, "who asked and went");
	await w.come("ana");
	await w.arena.machine("beto");
	await settle();
	w.arena.giveUp("beto", w.match("beto").id);
	const go = hold();
	const waiting = w.arena.machine("ana");
	w.go("ana");
	go();
	await waiting;
	assert.equal(w.view("ana").match, null);
});

it("an ended battle that both went from is there to see when they come back, here", async () => {
	w.arena.seek("ana", true);
	w.arena.seek("beto", true);
	const { id } = w.match("ana");
	w.arena.giveUp("ana", id);
	w.go("ana");
	w.go("beto");
	mock.timers.tick(5_000);
	await w.come("ana");
	assert.deepEqual([w.match("ana").id, w.match("ana").end?.won], [id, false]);
	mock.timers.tick(11 * 60_000);
	assert.equal(w.view("ana").match, null);
	assert.ok(![...w.kept.keys()].some((key) => key.startsWith("battle")));
});
