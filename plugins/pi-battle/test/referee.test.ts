// The referee, spoken to as any stranger may: by its protocol and against it. Its clock is the test's own.
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, it, mock } from "node:test";
import { GONE_MS, TURN_MS } from "../arena.ts";
import { dicer } from "../engine.ts";
import { sheetOf } from "../far.ts";
import { OWN_CHART, OWN_TYPES, ownTeam } from "../own.ts";
import { Referee } from "../referee/referee.ts";
import {
	CLOSED,
	cleanName,
	EVEN_LEVEL,
	type FarState,
	MOST_TO_REFEREE,
	PROTOCOL,
	proofText,
	readSheet,
	readToPi,
	readToReferee,
	type Sheet,
	type ToReferee,
} from "../wire.ts";

const HOST = "referee.example";
/** Node's own, before the test's clock takes its place: keys are checked in another thread. */
const wait = setTimeout;
const settle = () => new Promise<void>((done) => void wait(done, 12));

async function keys() {
	const { publicKey, privateKey } = (await webcrypto.subtle.generateKey("Ed25519", true, [
		"sign",
		"verify",
	])) as webcrypto.CryptoKeyPair;
	const key = Buffer.from(await webcrypto.subtle.exportKey("raw", publicKey)).toString("base64url");
	const sign = async (text: string) =>
		Buffer.from(await webcrypto.subtle.sign("Ed25519", privateKey, Buffer.from(text))).toString("base64url");
	return { key, sign };
}
type Keys = Awaited<ReturnType<typeof keys>>;

function world(limits = {}, kept: readonly string[] = []) {
	const stored = new Map<string, string>();
	const days = new Map<string, number>();
	let writes = 0;
	const referee = new Referee(
		{
			...{ now: Date.now, random: dicer(11) },
			put: (id, body) => {
				writes++;
				stored.set(id, body);
			},
			drop: (id) => {
				if (stored.delete(id)) writes++;
			},
			battles: (day) => days.get(day) ?? 0,
			begun: (day) => {
				writes++;
				days.set(day, (days.get(day) ?? 0) + 1);
			},
			limits: { battles: 50, connections: 20, perAddress: 20, ...limits },
		},
		kept,
	);
	const connect = (address = "somewhere") => {
		const got: string[] = [];
		let closed = 0;
		const line = referee.connect(
			{
				send: (text) => void got.push(text),
				close: (code) => {
					closed = code;
				},
			},
			address,
			HOST,
		);
		const nonce = () => (readToPi(got[0]) as { nonce: string }).nonce;
		return {
			got,
			line,
			nonce,
			closed: () => closed,
			raw: (text: unknown) => line?.message(text),
			say: async (said: ToReferee) => {
				line?.message(JSON.stringify(said));
				await settle();
			},
			cut: () => line?.closed(),
			state: () => {
				const state = readToPi(got.at(-1));
				assert.equal(state?.t, "state", got.at(-1));
				return state as FarState;
			},
			match: () => {
				const { match } = readToPi(got.at(-1)) as FarState;
				assert.ok(match !== null);
				return match;
			},
		};
	};
	const join = async (
		name: string,
		{ api = false, as, host = HOST }: { api?: boolean; as?: Keys; host?: string } = {},
	) => {
		const who = as ?? (await keys());
		const line = connect();
		const proof = await who.sign(proofText(host, line.nonce(), who.key));
		await line.say({ t: "hello", v: PROTOCOL, key: who.key, proof, name, api });
		return { ...line, ...who };
	};
	return { referee, stored, connect, join, writes: () => writes };
}
let w: ReturnType<typeof world>;
beforeEach(() => {
	mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.UTC(2026, 0, 1, 12) });
	w = world();
});
afterEach(() => {
	w.referee.close();
	mock.timers.reset();
});
async function paired(api: [boolean, boolean] = [false, false]) {
	const one = await w.join("Uno", { api: api[0] });
	const two = await w.join("Dos", { api: api[1] });
	await one.say({ t: "seek", on: true });
	await two.say({ t: "ask", to: one.key });
	await one.say({ t: "answer", to: two.key, yes: true });
	return { one, two };
}

it("who looks is seen by a name and a key, and nothing else; asked and accepted, they play at the same level", async () => {
	const one = await w.join("Uno");
	const two = await w.join("Dos");
	await one.say({ t: "seek", on: true });
	assert.deepEqual(two.state().seekers, [{ key: one.key, name: "Uno" }]);
	await two.say({ t: "ask", to: one.key });
	assert.deepEqual(
		one.state().asked.map(({ name }) => name),
		["Dos"],
	);
	await one.say({ t: "answer", to: two.key, yes: true });
	const [mine, theirs] = [one.match(), two.match()];
	assert.equal(mine.id, theirs.id);
	assert.notEqual(mine.seat, theirs.seat);
	assert.equal(mine.set, "own");
	for (const text of [...one.got, ...two.got]) assert.doesNotMatch(text, /somewhere|level|tokens/);
	assert.equal([...w.stored.values()].length, 1);
	const [body] = [...w.stored.values()];
	assert.deepEqual(
		(JSON.parse(body!) as { seats: { level: number }[] }).seats.map(({ level }) => level),
		[EVEN_LEVEL, EVEN_LEVEL],
	);
	assert.doesNotMatch(body!, /somewhere/);
});

it("nobody plays as another: a key has to be proven, here and for this connection", async () => {
	const [mine, theirs] = [await keys(), await keys()];
	const hello = (line: ReturnType<typeof w.connect>, key: string, proof: string) =>
		line.say({ t: "hello", v: PROTOCOL, key, proof, name: "Yo", api: false });
	// Another's key, signed with mine.
	const forged = w.connect();
	await hello(forged, theirs.key, await mine.sign(proofText(HOST, forged.nonce(), theirs.key)));
	assert.equal(forged.closed(), CLOSED.unproven);
	// What was said on another connection, again.
	const first = w.connect();
	const proof = await mine.sign(proofText(HOST, first.nonce(), mine.key));
	await hello(first, mine.key, proof);
	assert.equal(first.closed(), 0);
	const again = w.connect();
	await hello(again, mine.key, proof);
	assert.equal(again.closed(), CLOSED.unproven);
	assert.equal(first.closed(), 0, "and the good one stays");
	// What was signed for another referee, which passes it on.
	const passed = await w.join("Yo", { host: "other.example" });
	assert.equal(passed.closed(), CLOSED.unproven);
	// Without saying who, nothing.
	const silent = w.connect();
	await silent.say({ t: "seek", on: true });
	assert.equal(silent.closed(), CLOSED.bad);
	const late = w.connect();
	mock.timers.tick(9_000);
	assert.equal(late.closed(), CLOSED.bad);
});

it("a turn is each one's own, once; and the other's isn't told until it is played", async () => {
	const { one, two } = await paired();
	const other = await w.join("Otro");
	const { id } = one.match();
	await other.say({ t: "pick", id, turn: 1, pick: "0" });
	await other.say({ t: "quit", id });
	assert.equal(one.match().end, null);
	const before = two.got.length;
	await one.say({ t: "pick", id, turn: 1, pick: "2" });
	assert.equal(one.match().chose, true);
	assert.equal(two.got.length, before, "not a word to the rival");
	// Another choice, the same again, one of a turn to come.
	await one.say({ t: "pick", id, turn: 1, pick: "0" });
	await one.say({ t: "pick", id, turn: 2, pick: "0" });
	assert.equal(two.got.length, before);
	await two.say({ t: "pick", id, turn: 1, pick: "1" });
	assert.equal(one.match().turn, 2);
	const mine = one.match().happened.find(({ kind, seat }) => kind === "attack" && seat === one.match().seat);
	assert.equal(mine?.move ?? 2, 2, "the first one chosen");
	// The same message again, once the turn went by.
	await one.say({ t: "pick", id, turn: 1, pick: "2" });
	assert.equal(one.match().chose, false);
	assert.deepEqual(one.match().happened, two.match().happened);
	assert.doesNotMatch(two.got.join(""), /dice|choices/);
});

it("PokéAPI's only if both play with them and say the same; the referee never knows more than numbers", async () => {
	const teamsOf = (seeds: readonly number[]) =>
		seeds.map((seed) => ({
			creatures: ownTeam(seed + 1),
			types: { ...OWN_TYPES },
			chart: OWN_CHART,
		})) as unknown as Parameters<typeof sheetOf>[0];
	const same = await paired([true, true]);
	const { prepare } = same.one.state();
	assert.ok(prepare?.sheet && same.two.state().prepare?.id === prepare.id);
	const sheet = sheetOf(teamsOf(prepare.seeds));
	assert.deepEqual(readSheet(JSON.parse(JSON.stringify(sheet))), sheet);
	assert.ok(JSON.stringify({ t: "sheet", id: prepare.id, sheet }).length < MOST_TO_REFEREE);
	assert.doesNotMatch(JSON.stringify(sheet), /[a-z]{6}/i, "no words");
	await same.one.say({ t: "sheet", id: prepare.id, sheet });
	assert.equal(same.one.state().match, null, "it waits for the other");
	assert.equal(same.one.state().prepare?.sheet, false);
	await same.two.say({ t: "sheet", id: prepare.id, sheet });
	assert.deepEqual([same.one.match().set, same.one.match().seeds], ["api", prepare.seeds]);

	// One makes theirs stronger.
	const unlike = await paired([true, true]);
	const asked = unlike.one.state().prepare!;
	const better: Sheet = structuredClone(sheet);
	better.teams[0][0]!.stats = [255, 255, 255, 255, 255, 255];
	await unlike.one.say({ t: "sheet", id: asked.id, sheet: better });
	await unlike.two.say({ t: "sheet", id: asked.id, sheet });
	assert.equal(unlike.one.match().set, "own");
	// One can't have them; one doesn't answer; one doesn't use them.
	const without = await paired([true, true]);
	await without.one.say({ t: "sheet", id: without.one.state().prepare!.id, sheet: null });
	assert.equal(without.two.match().set, "own");
	const quiet = await paired([true, true]);
	mock.timers.tick(46_000);
	await settle();
	assert.equal(quiet.one.match().set, "own");
	assert.equal((await paired([true, false])).one.match().set, "own");
});

it("called off while it is got ready: who was looking still is", async () => {
	const { one, two } = await paired([true, true]);
	await two.say({ t: "quit", id: two.state().prepare!.id });
	assert.deepEqual([one.state().prepare, one.state().match], [null, null]);
	assert.ok(one.state().seeking > 0);
	assert.equal(two.state().seeking, 0);
	await two.say({ t: "ask", to: one.key });
	await one.say({ t: "answer", to: two.key, yes: true });
	two.cut();
	await settle();
	assert.equal(one.state().prepare, null);
	assert.ok(one.state().seeking > 0);
});

it("a line that is cut has a minute to come back, with its own key", async () => {
	const { one, two } = await paired();
	const { id } = one.match();
	two.cut();
	await settle();
	assert.ok(one.match().goneAt > 0);
	mock.timers.tick(20_000);
	const back = await w.join("Dos", { as: { key: two.key, sign: two.sign } });
	assert.equal(back.match().id, id);
	assert.equal(one.match().goneAt, 0);
	// Two at once with the same key: the last one.
	const twice = await w.join("Dos", { as: { key: two.key, sign: two.sign } });
	assert.equal(back.closed(), CLOSED.replaced);
	assert.equal(twice.match().id, id);
	twice.cut();
	await settle();
	mock.timers.tick(GONE_MS + 50);
	await settle();
	assert.deepEqual(one.match().end, { winner: one.match().seat, why: "left" });
	assert.equal(w.stored.size, 0, "nothing is kept once it ended");
});

it("who doesn't choose attacks anyway, and a battle outlives the referee's restart", async () => {
	const { one, two } = await paired();
	mock.timers.tick(TURN_MS + 50);
	await settle();
	assert.equal(one.match().turn, 2);
	const { id } = one.match();
	const kept = [...w.stored.values()];
	w.referee.close();
	w = world({}, kept);
	const back = await w.join("Uno", { as: { key: one.key, sign: one.sign } });
	assert.deepEqual([back.match().id, back.match().turn], [id, 2]);
	const other = await w.join("Dos", { as: { key: two.key, sign: two.sign } });
	assert.equal(other.match().id, id);
	// What was left for an hour is dropped.
	mock.timers.tick(1);
	const old = JSON.parse(kept[0]!) as { at: number };
	const later = world({}, [JSON.stringify({ ...old, at: Date.now() - 2 * 3_600_000 })]);
	assert.equal((await later.join("Uno", { as: { key: one.key, sign: one.sign } })).state().match, null);
	later.referee.close();
});

it("a no stands: whoever got it can't ask again and again", async () => {
	const one = await w.join("Uno");
	const two = await w.join("Dos");
	await one.say({ t: "seek", on: true });
	await two.say({ t: "ask", to: one.key });
	await one.say({ t: "answer", to: two.key, yes: false });
	const before = one.got.length;
	await two.say({ t: "ask", to: one.key });
	assert.equal(two.state().refused, "no");
	assert.equal(one.got.length, before, "nobody is bothered");
});

it("limits: too long, too many, not understood, crowded, another version, and the day's battles", async () => {
	const long = await w.join("Uno");
	long.raw(JSON.stringify({ t: "seek", on: true, more: "x".repeat(MOST_TO_REFEREE) }));
	assert.equal(long.closed(), CLOSED.bad);
	const fast = await w.join("Uno");
	for (let times = 0; times < 40; times++) fast.raw(JSON.stringify({ t: "seek", on: times % 2 === 0 }));
	assert.equal(fast.closed(), CLOSED.fast);
	const binary = await w.join("Uno");
	binary.raw(new Uint8Array(8));
	assert.equal(binary.closed(), CLOSED.bad);
	const who = await keys();
	const old = w.connect();
	const proof = await who.sign(proofText(HOST, old.nonce(), who.key));
	await old.say({ t: "hello", v: 2, key: who.key, proof, name: "Uno", api: false });
	assert.equal(old.closed(), CLOSED.old);

	w.referee.close();
	w = world({ connections: 3, perAddress: 2, battles: 1 });
	assert.deepEqual(
		["a", "a", "a", "b", "c"].map((address) => w.connect(address).closed()),
		[0, 0, CLOSED.crowded, 0, CLOSED.crowded],
	);
	w.referee.close();
	w = world({ battles: 1 });
	const { one, two } = await paired();
	const more = await w.join("Tres");
	await more.say({ t: "seek", on: true });
	assert.equal(more.closed(), CLOSED.full);
	// The one going on goes on.
	await one.say({ t: "pick", id: one.match().id, turn: 1, pick: "0" });
	await two.say({ t: "pick", id: one.match().id, turn: 1, pick: "0" });
	assert.equal(one.match().turn, 2);
	mock.timers.tick(13 * 3_600_000);
	const tomorrow = await w.join("Tres");
	await tomorrow.say({ t: "seek", on: true });
	assert.equal(tomorrow.closed(), 0);
});

it("a whole battle, a rematch, and how much of the free plan it takes", async () => {
	const { one, two } = await paired();
	const { id } = one.match();
	let said = 0;
	while (one.match().end === null) {
		const { turn } = one.match();
		for (const each of [one, two]) await each.say({ t: "pick", id, turn, pick: "0" });
		said += 2;
		mock.timers.tick(4_000);
	}
	assert.notEqual(one.match().end, null);
	console.log({ messages: said, writes: w.writes() });
	assert.ok(w.writes() < 50);
	await one.say({ t: "again", id });
	assert.equal(two.match().again.rival, true);
	await two.say({ t: "again", id });
	assert.notEqual(one.match().id, id);
	assert.equal(one.match().end, null);
});

it("who does nothing is let go", async () => {
	const one = await w.join("Uno");
	mock.timers.tick(16 * 60_000);
	assert.equal(one.closed(), CLOSED.idle);
});

it("a name is only a name", () => {
	for (const [text, clean] of [
		["  Ana   Paz ", "Ana Paz"],
		["<b>hola</b>", "b hola b"],
		["https://malo.example/x", "https malo example x".slice(0, 20)],
		["a\u202eb\u200b\u0000c", "a b c"],
		["Z\u0351\u0352\u0353algo", "Z algo"],
		["Ñandú_7", "Ñandú_7"],
		["🐑", ""],
		["x".repeat(500), "x".repeat(20)],
		[7, ""],
	] as const)
		assert.equal(cleanName(text), clean, `${text}`);
});

it("whatever comes is understood or dropped, never thrown", () => {
	const random = dicer(3);
	const pieces: unknown[] = [
		null,
		true,
		-1,
		1.5,
		1e300,
		"",
		"x",
		[],
		{},
		[[]],
		"0",
		"change",
		"state",
		"hello",
		"pick",
	];
	const any = (depth: number): unknown => {
		const kind = random();
		if (depth > 3 || kind < 0.5) return pieces[Math.floor(random() * pieces.length)];
		if (kind < 0.7) return Array.from({ length: Math.floor(random() * 4) }, () => any(depth + 1));
		const names = [
			"t",
			"id",
			"to",
			"on",
			"sheet",
			"teams",
			"chart",
			"match",
			"sides",
			"prepare",
			"seeds",
			"now",
			"__proto__",
		];
		return Object.fromEntries(
			Array.from({ length: 5 }, () => [names[Math.floor(random() * names.length)]!, any(depth + 1)]),
		);
	};
	for (let times = 0; times < 20_000; times++) {
		const text = JSON.stringify(any(0));
		readToReferee(text);
		readToPi(text);
	}
	for (const text of [undefined, "", "{", "[]", "null", new Uint8Array(3)]) {
		assert.equal(readToReferee(text), undefined);
		assert.equal(readToPi(text), undefined);
	}
});
