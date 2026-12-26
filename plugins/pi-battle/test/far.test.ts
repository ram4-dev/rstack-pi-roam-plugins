// A referee is somebody else's: whatever it says, or doesn't, Pi goes on, is out when it wants to, and believes only
// what the rules allow.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it, mock } from "node:test";
import type { FarView } from "../contract.ts";
import { Unreachable } from "../dex.ts";
import { dicer, healthOf } from "../engine.ts";
import { Far, isOutside, refereeAddress } from "../far.ts";
import { EVEN_LEVEL, type FarMatch, type FarState, MOST_TO_PI } from "../wire.ts";
import { invented } from "./invented.ts";
import { type End, otherEnd, realReferee } from "./line.ts";

process.env.PI_BATTLE_LOCAL_REFEREE = "1";
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
const until = async (is: () => boolean, what: string, ms = 5_000) => {
	for (const from = Date.now(); !is(); await pause(3)) assert.ok(Date.now() - from < ms, `waited for ${what}`);
};

type Ended = { rival: string; won: boolean; why: string };
/** What the server of a Pi gives to its lines, with all of it noted. */
/** `isReachable`: whether it can have the creatures it is asked about. */
function pi(address: string, isReachable = true, name = "Ana") {
	const notes = {
		drawn: [] as number[],
		saved: 0,
		ended: [] as Ended[],
		failed: [] as unknown[],
		isReachable,
		address,
		holds: undefined as Promise<void> | undefined,
	};
	const far = new Far({
		draw: async (seed) => {
			notes.drawn.push(seed);
			await notes.holds;
			if (!notes.isReachable) throw new Unreachable("no network");
			return invented.whole(seed);
		},
		referee: () => notes.address,
		save: () => void notes.saved++,
		paired: () => undefined,
		ended: (_person, how) => void notes.ended.push(how),
		changed: () => undefined,
		failed: (error) => void notes.failed.push(error),
	});
	const come = () => far.here(new Map([["ana", { on: true, name }]]));
	const go = () => far.here(new Map());
	const link = () => far.of("ana")!;
	return { ...{ far, notes, come, go, link }, view: (): FarView => link().view() };
}
type Pi = ReturnType<typeof pi>;

const uncaught: unknown[] = [];
const note = (error: unknown) => void uncaught.push(error);
const open: { stop(): void }[] = [];
beforeEach(() => {
	process.on("unhandledRejection", note);
	process.on("uncaughtException", note);
	uncaught.length = 0;
});
afterEach(async () => {
	for (const each of open.splice(0)) each.stop();
	await pause(40);
	process.off("unhandledRejection", note);
	process.off("uncaughtException", note);
	assert.deepEqual(uncaught, []);
});

const NONCE = JSON.stringify({ t: "nonce", v: 1, nonce: "abc" });
const state = (more: Partial<FarState> = {}): string =>
	JSON.stringify({
		...{ t: "state", now: Date.now(), seeking: 0, seekers: [], asked: [], asking: null, refused: "" },
		...{ prepare: null, match: null, ...more },
	});
/** One that begins as it should. */
const match = (id = "m", more: Partial<FarMatch> = {}): FarMatch => {
	const side = (name: string, seed: number) => {
		const most = invented.team(seed).map((creature) => healthOf(creature.stats, EVEN_LEVEL));
		return { name, active: 0, hp: most, most };
	};
	return {
		...{ id, seat: 0, seeds: [1, 2], turn: 1, sides: [side("Ana", 1), side("Otro", 2)], happened: [] },
		...{ at: 1, endsAt: Date.now() + 30_000, chose: false, goneAt: 0, end: null },
		...{ again: { you: false, rival: false, there: true }, ...more },
	};
};
/** Somebody who lets this Pi in, and then says what a test wants. */
async function stranger(isReachable = true): Promise<Pi & { end: () => End; ends: End[] }> {
	const line = await otherEnd((end) => end.say(NONCE));
	const mine = pi(line.address, isReachable);
	open.push(mine.far, line);
	mine.come();
	await until(() => mine.view().line === "on", "being let in");
	return { ...mine, ends: line.ends, end: () => line.ends.at(-1)! };
}
const PREPARE = { id: "p0", name: "Otro", seeds: [1, 2] as [number, number], sheet: true };
/** It begins as the rules say: with creatures that this Pi was asked about. */
async function begin(each: Awaited<ReturnType<typeof stranger>>, first: FarMatch = match()): Promise<void> {
	each.end().say(state({ prepare: PREPARE }));
	await until(() => each.end().said.some((text) => text.includes('"sheet"')), "an answer");
	each.end().say(state({ match: first }));
	await until(() => each.view().match !== null, "a battle");
}
/** Out, not for a moment but until somebody asks. */
async function isCut({ view, ends }: Awaited<ReturnType<typeof stranger>>, what: string): Promise<void> {
	await until(() => view().line === "rude", what);
	await until(() => ends.every(({ isOpen }) => !isOpen), "the line to be closed");
	const count = ends.length;
	await pause(1_500);
	assert.equal(ends.length, count, `${what}: it isn't called again by itself`);
}

it("a word out of turn ends the line, and nothing else: before the greeting, or a second greeting", async () => {
	for (const words of [
		[state({ match: match() })],
		[state()],
		[NONCE, state({ match: match() })],
		[NONCE, NONCE],
		["{"],
		[JSON.stringify({ t: "nonce", v: 1 })],
	]) {
		const line = await otherEnd((end) => {
			for (const word of words) end.say(word);
		});
		const mine = pi(line.address);
		open.push(mine.far, line);
		mine.come();
		await until(() => mine.view().line === "rude", words.join().slice(0, 60));
		await until(() => line.ends.every(({ isOpen }) => !isOpen), "the line to be closed");
		assert.equal(mine.view().match, null);
		assert.deepEqual([mine.notes.ended, mine.notes.saved], [[], 0]);
	}
});

it("whatever else it says: noise, a battle nobody asked for, two at once, one that doesn't begin", async () => {
	const big = match("m", { sides: [match().sides[0], { ...match().sides[1], hp: [1, 1] }] });
	const asks = state({ prepare: PREPARE });
	for (const [what, isAsked, words] of [
		["noise", true, ["noise"]],
		["bytes", true, [Buffer.from([1, 2, 3])]],
		["a battle nobody asked for", false, [state({ match: match() })]],
		[
			"one got ready that nobody asked for",
			false,
			[state({ prepare: { id: "p", name: "X", seeds: [1, 2], sheet: true } })],
		],
		["one that doesn't begin", true, [asks, state({ match: big })]],
		["one that is over", true, [asks, state({ match: match("m", { end: { winner: 0, why: "gaveUp" } }) })]],
		["creatures never told", true, [state({ match: match("m") })]],
		["two at once", true, [asks, state({ match: match("m") }), state({ match: match("n") })]],
	] as const) {
		const each = await stranger();
		if (isAsked) each.link().seek(true);
		for (const word of words) {
			each.end().say(word, typeof word === "string" ? 1 : 2);
			// What it asks about takes a moment.
			if (word === asks) await pause(50);
		}
		await isCut(each, what);
		assert.deepEqual(each.notes.ended, []);
	}
});

it("too much of it: words, or one too long", async () => {
	const each = await stranger();
	let said = 0;
	while (each.view().line === "on" && said < 5_000) {
		each.end().say(state({ refused: said % 2 === 0 ? "no" : "" }));
		if (said++ % 20 === 0) await pause(1);
	}
	await isCut(each, "a flood");
	assert.ok(said < 1_000, `${said}`);
	assert.equal(each.notes.saved, 0);
	const long = await stranger();
	long.end().say(Buffer.alloc(MOST_TO_PI + 1, 97));
	await isCut(long, "one too long");
	const pings = await stranger();
	for (let times = 0; times < 200; times++) pings.end().say("", 9);
	await isCut(pings, "a flood of pings");
});

it("victories that were never won aren't counted, however many it tells", async () => {
	const each = await stranger();
	each.link().seek(true);
	const first = match("m");
	await begin(each, first);
	each.end().say(state({ match: { ...first, end: { winner: 0, why: "gaveUp" } } }));
	await until(() => each.view().match?.end !== null, "its end");
	assert.deepEqual(each.view().match?.end, { won: true, why: "gaveUp" });
	// Nothing was played: it says nothing of anybody.
	assert.deepEqual([each.notes.ended, each.notes.saved], [[], 0]);
	each.end().say(state({ match: match("n") }));
	await isCut(each, "another, that nobody asked for");
	const liar = await stranger();
	liar.link().seek(true);
	await begin(liar, first);
	const [mine, theirs] = first.sides;
	liar
		.end()
		.say(
			state({ match: { ...first, sides: [mine, { ...theirs, hp: [0, 0] }], end: { winner: 0, why: "fainted" } } }),
		);
	await isCut(liar, "a victory out of nothing");
	assert.deepEqual(liar.notes.ended, []);
});

it("off is off, in the middle of a battle: the setting, the address and the page, at once", async () => {
	for (const [what, act] of [
		["the setting", (each: Pi) => void each.far.set("ana", false, "")],
		[
			"the address",
			(each: Pi) => {
				each.notes.address = "";
				each.far.refereeChanged();
			},
		],
		["the page", (each: Pi) => each.go()],
		["Pi", (each: Pi) => each.far.stop()],
	] as const) {
		const each = await stranger();
		each.link().seek(true);
		await begin(each);
		act(each);
		const from = Date.now();
		await until(() => !each.end().isOpen, `${what} to cut it`, 500);
		assert.ok(Date.now() - from < 500);
		await pause(1_500);
		assert.equal(each.ends.length, 1, `${what}: nobody is called again`);
		if (what !== "the page") assert.equal(each.view().match, null);
	}
});

it("whoever gives up is out, though the referee never answers; and what it says of it later is nothing", async () => {
	const each = await stranger();
	each.link().seek(true);
	await begin(each);
	each.far.act("ana", "m", "quit");
	assert.deepEqual(each.view().match?.end, { won: false, why: "gaveUp" });
	assert.equal(each.link().busy, false);
	each.end().say(state({ match: match() }));
	await pause(50);
	assert.equal(each.view().match?.end?.won, false);
	each.far.act("ana", "m", "leave");
	assert.equal(each.view().match, null);
	each.end().say(state({ match: match() }));
	await pause(50);
	assert.equal(each.view().match, null);
	assert.equal(each.view().line, "on");
});

it("only what a battle asked for needs is looked up, and not without end; what can't be had is said", async () => {
	const off = await stranger(false);
	off.link().seek(true);
	off.end().say(state({ prepare: { id: "p", name: "Otro", seeds: [5, 6], sheet: true } }));
	await until(() => off.end().said.some((text) => text.includes('"sheet"')), "an answer");
	assert.match(off.end().said.at(-1)!, /"sheet":null/);
	off.end().say(state({ refused: "unready" }));
	await until(() => off.view().refused === "unready", "to be told");
	assert.deepEqual([off.view().line, off.view().preparing, off.notes.ended], ["on", null, []]);
	const on = await stranger();
	on.link().seek(true);
	const prepare = { id: "p", name: "Otro", seeds: [5, 6] as [number, number], sheet: true };
	for (let times = 0; times < 5; times++) on.end().say(state({ prepare }));
	await until(() => on.end().said.some((text) => text.includes('"sheet"')), "an answer");
	assert.deepEqual(on.notes.drawn, [5, 6]);
	// The rival went, and there is another at once: it goes on, but nobody makes it look for creatures without end.
	for (let times = 0; times < 9; times++) {
		on.end().say(state({ prepare: { ...prepare, id: `q${times}`, seeds: [7, 8] } }));
		await pause(20);
	}
	assert.deepEqual([on.view().line, on.notes.drawn.length], ["on", 6]);
	// The last one isn't refused: it has to wait a little.
	await until(() => on.end().said.some((text) => text.includes('"q8"')), "an answer", 12_000);
	assert.doesNotMatch(on.end().said.at(-1)!, /"sheet":null/);
	assert.equal(on.notes.drawn.length, 8);
});

it("one that lets in and hangs up is called less and less, and then not at all until somebody asks", async () => {
	const line = await otherEnd((end) => end.drop());
	const mine = pi(line.address);
	open.push(mine.far, line);
	mine.come();
	await pause(6_000);
	assert.ok(line.ends.length <= 4, `${line.ends.length} in six seconds`);
	assert.ok(["down", "stopped"].includes(mine.view().line));
});

it("two Pis and the real referee: whole battles by the rules, cut and gone on with, each counted once", async () => {
	const line = await realReferee();
	const [one, two] = [pi(line.address), pi(line.address, true, "Beto")];
	open.push(one.far, two.far, line);
	const random = dicer(4);
	for (const each of [one, two]) {
		each.come();
		await until(() => each.view().line === "on", "being let in");
	}
	for (let battles = 1; battles <= 4; battles++) {
		if (battles === 1) {
			one.link().seek(true);
			await until(() => two.view().seekers.length === 1, "somebody to play with");
			two.link().ask(two.view().seekers[0]!.person.slice(4));
			await until(() => one.view().asked.length === 1, "being asked");
			one.link().answer(one.view().asked[0]!.person.slice(4), true);
		} else for (const each of [one, two]) each.far.act("ana", each.view().match!.id, "again");
		for (const each of [one, two])
			await until(() => each.view().match?.end === null && each.view().match?.turn === 1, "a battle");
		const { id } = one.view().match!;
		while (one.view().match!.end === null) {
			const { turn } = one.view().match!;
			for (const each of [one, two]) {
				const view = each.view().match!;
				const mine = view.you.team;
				const canChange = mine.some((shown) => shown !== null && !shown.active && shown.hp > 0);
				const moves = mine.find((shown) => shown?.active)!.moves.length;
				const pick = canChange && random() < 0.2 ? "change" : (`${Math.floor(random() * moves)}` as "0");
				each.far.act("ana", id, { turn, pick });
			}
			const isOver = () => one.view().match!.end !== null || one.view().match!.turn > turn;
			await until(isOver, `turn ${turn} to be played`);
			await until(() => two.view().match!.turn === one.view().match!.turn, "both to know");
			// In the third, the line is cut between turns.
			if (battles === 3 && turn === 2) {
				for (const end of line.ends) end.drop();
				await until(() => [one, two].every((each) => each.view().line !== "on"), "the line to be missed");
				await until(
					() => [one, two].every((each) => each.view().line === "on" && each.view().match?.again.there),
					"both back",
					9_000,
				);
			}
			// As fast as a line may be, and no more.
			await pause(250);
		}
		await until(() => two.view().match!.end !== null, "both to know the end");
		assert.deepEqual([one.notes.ended.length, two.notes.ended.length], [battles, battles]);
		const [a, b] = [one.notes.ended.at(-1)!, two.notes.ended.at(-1)!];
		assert.notEqual(a.won, b.won);
	}
	for (const each of [one, two]) {
		assert.deepEqual([each.notes.failed, each.notes.saved, each.notes.drawn.length], [[], 0, 8]);
		assert.equal(each.view().line, "on");
	}
});

it("a referee's address: a name on the internet and a lock; what is in here, only when it is said", () => {
	const inside = [
		...["https://10.0.0.5", "wss://169.254.169.254", "https://8.8.8.8", "https://[::1]", "https://[2606:4700::1]"],
		...[
			"https://intranet",
			"https://nas.local",
			"https://pi.tail1234.ts.net",
			"https://x.internal",
			"https://a.home.arpa",
		],
		...["http://a.example.com", "https://u:p@a.example.com", "https://a.example.com/x", "https://a.example.com/?x"],
		...["file:///etc", "ftp://a.example.com", "x", "", "https://127.1", "https://localhost.", "http://0.0.0.0"],
	];
	delete process.env.PI_BATTLE_LOCAL_REFEREE;
	for (const address of [...inside, "http://localhost:8787", "http://127.0.0.1:22", "https://localhost"])
		assert.equal(refereeAddress(address), undefined, address);
	assert.equal(refereeAddress(" https://a.example.com/ "), "wss://a.example.com");
	assert.equal(refereeAddress("https://a-b.workers.dev:8443"), "wss://a-b.workers.dev:8443");
	process.env.PI_BATTLE_LOCAL_REFEREE = "1";
	assert.equal(refereeAddress("http://localhost:8787"), "ws://localhost:8787");
	// And a name that leads in here isn't followed.
	for (const address of [
		"10.1.2.3",
		"127.0.0.1",
		"172.20.0.1",
		"100.100.1.1",
		"::1",
		"fd00::1",
		"fe80::1",
		"::ffff:10.0.0.1",
		"2002:a00::1",
		"0.0.0.0",
		"x",
	])
		assert.equal(isOutside(address), false, address);
	for (const address of ["1.1.1.1", "104.16.0.1", "2606:4700::6810:1", "::ffff:1.1.1.1"])
		assert.equal(isOutside(address), true, address);
});

it("going out of one being got ready is a defeat; if it began meanwhile, it is gone out of, and the line goes on", async () => {
	const each = await stranger();
	each.link().seek(true);
	each.notes.holds = new Promise(() => undefined);
	each.end().say(state({ prepare: { id: "p", name: "Otro", seeds: [5, 6], sheet: true } }));
	await until(() => each.view().preparing !== null, "a battle");
	assert.equal(each.view().preparing?.answered, false);
	each.far.act("ana", "p", "quit");
	assert.deepEqual(each.notes.ended, [{ rival: "Otro", won: false, why: "gaveUp" }]);
	// What it said last before hearing of it may be of between one thing and the other.
	each.end().say(state());
	each.end().say(state({ match: match("m") }));
	await until(() => each.end().said.some((text) => text.includes('"leave"')), "to go out of it");
	assert.deepEqual([each.view().line, each.view().match, each.notes.ended.length], ["on", null, 1]);
	// Once, and only then.
	each.end().say(state({ match: match("n") }));
	await isCut(each, "another, that nobody asked for");
});

it("leaving as a rematch begins doesn't end the line either", async () => {
	const each = await stranger();
	each.link().seek(true);
	await begin(each);
	for (const act of ["quit", "again", "leave"] as const) each.far.act("ana", "m", act);
	each.end().say(state({ match: match("n") }));
	await until(() => each.end().said.filter((text) => text.includes('"leave"')).length === 2, "to go out of it");
	assert.deepEqual([each.view().line, each.view().match], ["on", null]);
});

it("turning it off in the middle of a battle is giving it up", async () => {
	const each = await stranger();
	each.link().seek(true);
	await begin(each);
	each.far.set("ana", false, "Ana");
	assert.deepEqual(each.notes.ended, [{ rival: "Otro", won: false, why: "gaveUp" }]);
});

it("a victory counts though the rival went while this Pi's line was cut", async () => {
	const each = await stranger();
	each.link().seek(true);
	const first = match("m");
	await begin(each, first);
	each.end().drop();
	await until(() => each.view().line === "down", "the line to be missed");
	await until(() => each.view().line === "on", "it to be back");
	const [mine, theirs] = first.sides;
	const later = { ...first, turn: 2, sides: [mine, theirs] as FarMatch["sides"], happened: [], goneAt: Date.now() };
	mock.timers.enable({ apis: ["Date"], now: Date.now() + 31_000 });
	try {
		each.end().say(state({ match: later }));
		await pause(50);
		assert.equal(each.view().match?.turn, 2);
		mock.timers.setTime(Date.now() + 25_000);
		each.end().say(state({ match: { ...later, end: { winner: 0, why: "left" } } }));
		await pause(50);
	} finally {
		mock.timers.reset();
	}
	assert.equal(each.view().line, "on");
	assert.deepEqual(each.notes.ended, [{ rival: "Otro", won: true, why: "left" }]);
});

it("it begins whoever each two creatures turn out to be of", async () => {
	const line = await realReferee();
	open.push(line);
	const orders = new Set<boolean>();
	for (let times = 0; times < 24 && orders.size < 2; times++) {
		const [one, two] = [pi(line.address, true, `Uno ${times}`), pi(line.address, true, `Dos ${times}`)];
		open.push(one.far, two.far);
		for (const each of [one, two]) {
			each.come();
			await until(() => each.view().line === "on", "being let in");
		}
		one.link().seek(true);
		await pause(20);
		two.link().seek(true);
		for (const each of [one, two]) {
			await until(() => each.view().match !== null || each.view().line === "rude", "a battle");
			assert.deepEqual([each.view().line, each.notes.failed], ["on", []]);
		}
		// They looked for the two of the first seat first.
		const first = invented.team(two.notes.drawn[0]!).map(({ name }) => name);
		orders.add(JSON.stringify(one.view().theirs) === JSON.stringify(first));
		for (const each of [one, two]) each.far.stop();
	}
	assert.equal(orders.size, 2, "both ways were seen");
});

it("what an attack is, is asked of one's own in this battle, by its name here", async () => {
	const each = await stranger();
	each.link().seek(true);
	await begin(each);
	const [mine, theirs] = [invented.team(1), invented.team(2)];
	const link = each.link();
	assert.equal(link.calledOf(Number(mine[0]!.art), -1), "");
	assert.equal(link.calledOf(Number(mine[0]!.art), 1), mine[0]!.moves[1]!.name.en);
	const other = theirs.find(({ art }) => mine.every((one) => one.art !== art))!;
	assert.equal(link.calledOf(Number(other.art), -1), undefined);
});

it("a rival who doesn't answer costs nothing to who did: they may go", async () => {
	const each = await stranger();
	each.link().seek(true);
	each.end().say(state({ prepare: PREPARE }));
	await until(() => each.view().preparing?.answered === true, "this Pi's answer");
	each.far.act("ana", PREPARE.id, "quit");
	assert.deepEqual([each.view().preparing, each.notes.ended, each.view().line], [null, [], "on"]);
	await until(() => each.end().said.at(-1)!.includes('"quit"'), "it to be told");
});

it("the rival goes while it is got ready: they look on, also if the referee says so a moment later", async () => {
	/** As if over a minute had gone by. */
	const later = async (act: () => Promise<void>) => {
		mock.timers.enable({ apis: ["Date"], now: Date.now() + 70_000 });
		try {
			await act();
		} finally {
			mock.timers.reset();
		}
	};
	const each = await stranger();
	each.link().seek(true);
	each.end().say(state({ prepare: PREPARE }));
	await until(() => each.view().preparing?.answered === true, "an answer");
	each.end().say(state({ refused: "gone" }));
	await until(() => each.view().preparing === null, "it to be called off");
	each.end().say(state({ seeking: Date.now(), refused: "gone" }));
	await until(() => each.view().seeking !== 0, "to be looking");
	await later(async () => {
		each.end().say(state({ prepare: { ...PREPARE, id: "p1" } }));
		await pause(50);
		each.end().say(state({ match: match("m") }));
		await pause(50);
	});
	assert.deepEqual([each.view().line, each.view().match?.id], ["on", "m"]);
	// Who wasn't looking, but had asked somebody, isn't looking now either.
	const other = await stranger();
	other.link().ask("x".repeat(43));
	other.end().say(state({ prepare: PREPARE }));
	await until(() => other.view().preparing?.answered === true, "an answer");
	other.end().say(state());
	await until(() => other.view().preparing === null, "it to be called off");
	await later(async () => {
		other.end().say(state({ prepare: { ...PREPARE, id: "p1" } }));
		await pause(50);
	});
	assert.equal(other.view().line, "rude");
});
