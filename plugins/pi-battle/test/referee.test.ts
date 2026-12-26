// The referee, spoken to as any stranger may: by its protocol and against it. Its clock is the test's own.
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, it, mock } from "node:test";
import { ASK_MS, GONE_MS, TURN_MS } from "../arena.ts";
import { dicer, healthOf } from "../engine.ts";
import { sheetOf } from "../far.ts";
import { type Counted, type Day, type Kept, Referee, shuffled } from "../referee/referee.ts";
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
import { invented } from "./invented.ts";

const HOST = "referee.example";
/** Keys and prints are made in another thread: it is over when it is, and not after so many milliseconds. */
const settle = () => w.referee.settled();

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

let comers = 0;
function world(limits = {}, kept: Partial<Kept> = {}) {
	const stored = new Map<string, string>();
	const addresses = new Map<string, Counted>(kept.addresses?.map(({ print, ...counted }) => [print, counted]));
	const days: Day[] = [];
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
			putDay: (day, isNew) => {
				writes++;
				if (isNew) addresses.clear();
				days.push({ ...day });
			},
			putAddress: (print, counted) => {
				writes++;
				addresses.set(print, counted);
			},
			limits: { battles: 50, connections: 20, perAddress: 20, battlesPerAddress: 50, ...limits },
		},
		{ battles: [], day: undefined, addresses: [], ...kept },
	);
	const connect = (address = `somewhere-${++comers}`) => {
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
	const join = async (name: string, { as, host = HOST, from }: { as?: Keys; host?: string; from?: string } = {}) => {
		const who = as ?? (await keys());
		const line = connect(from);
		const proof = await who.sign(proofText(host, line.nonce(), who.key));
		await line.say({ t: "hello", v: PROTOCOL, key: who.key, proof, name });
		return { ...line, ...who };
	};
	return { referee, stored, addresses, days, connect, join, writes: () => writes };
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
type Joined = Awaited<ReturnType<typeof w.join>>;
/** What the Pis of all of them say of the creatures they are asked about. */
async function ready(...players: Joined[]) {
	for (const each of players) {
		const { prepare } = each.state();
		if (prepare?.sheet !== true) continue;
		const [a, b] = prepare.seeds;
		await each.say({ t: "sheet", id: prepare.id, sheet: sheetOf([invented.whole(a), invented.whole(b)]) });
	}
}
/** `isReady`: with their creatures, and so playing. */
async function paired(isReady = true) {
	const one = await w.join("Uno");
	const two = await w.join("Dos");
	await one.say({ t: "seek", on: true });
	await two.say({ t: "ask", to: one.key });
	await one.say({ t: "answer", to: two.key, yes: true });
	if (isReady) await ready(one, two);
	return { one, two };
}

it("who looks is seen by a name and a key, and nothing else; asked and accepted, they play at the same level", async () => {
	const one = await w.join("Uno");
	const two = await w.join("Dos");
	await one.say({ t: "seek", on: true });
	// Who comes and goes is told once a second.
	mock.timers.tick(1_000);
	await settle();
	assert.deepEqual(two.state().seekers, [{ key: one.key, name: "Uno" }]);
	await two.say({ t: "ask", to: one.key });
	assert.deepEqual(
		one.state().asked.map(({ name }) => name),
		["Dos"],
	);
	await one.say({ t: "answer", to: two.key, yes: true });
	await ready(one, two);
	const [mine, theirs] = [one.match(), two.match()];
	assert.equal(mine.id, theirs.id);
	assert.notEqual(mine.seat, theirs.seat);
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
		line.say({ t: "hello", v: PROTOCOL, key, proof, name: "Yo" });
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

it("the same creatures in both Pis, or no battle; the referee never knows more than numbers", async () => {
	const sheetFor = ([a, b]: readonly [number, number]) => sheetOf([invented.whole(a), invented.whole(b)]);
	const same = await paired(false);
	const { prepare } = same.one.state();
	assert.ok(prepare?.sheet && same.two.state().prepare?.id === prepare.id);
	const sheet = sheetFor(prepare.seeds);
	assert.deepEqual(readSheet(JSON.parse(JSON.stringify(sheet))), sheet);
	assert.ok(JSON.stringify({ t: "sheet", id: prepare.id, sheet }).length < MOST_TO_REFEREE);
	assert.doesNotMatch(JSON.stringify(sheet), /[a-z]{6}/i, "no words");
	await same.one.say({ t: "sheet", id: prepare.id, sheet });
	assert.equal(same.one.state().match, null, "it waits for the other");
	assert.equal(same.one.state().prepare?.sheet, false);
	await same.two.say({ t: "sheet", id: prepare.id, sheet });
	assert.deepEqual([...same.one.match().seeds].sort(), [...prepare.seeds].sort());

	const spent = () => [...w.addresses.values()].map(({ spent }) => spent);
	/** Nobody plays, nobody lost, it is told to both, and these two don't get others drawn at once. */
	const isOff = async ({ one, two }: typeof same) => {
		for (const each of [one, two]) {
			const { match, prepare, refused } = each.state();
			assert.deepEqual([match, prepare, refused], [null, null, "unready"]);
		}
		for (const each of [one, two]) await each.say({ t: "seek", on: true });
		for (const each of [one, two]) assert.deepEqual([each.state().match, each.state().prepare], [null, null]);
		one.cut();
		two.cut();
		await settle();
	};
	// One makes theirs stronger: nobody knows which, and it costs neither.
	const unlike = await paired(false);
	const asked = unlike.one.state().prepare!;
	const better: Sheet = structuredClone(sheetFor(asked.seeds));
	better.teams[0][0]!.stats = [255, 255, 255, 255, 255, 255];
	const before = spent();
	await unlike.one.say({ t: "sheet", id: asked.id, sheet: better });
	await unlike.two.say({ t: "sheet", id: asked.id, sheet: sheetFor(asked.seeds) });
	assert.equal(unlike.one.state().seeking > 0, true, "who was looking still is");
	assert.deepEqual(spent(), [...before.slice(0, -2), 0, 0]);
	await isOff(unlike);
	// One can't have them: it stops looking, and the other one goes on.
	const without = await paired(false);
	await without.one.say({ t: "sheet", id: without.one.state().prepare!.id, sheet: null });
	assert.equal(without.one.state().seeking, 0);
	assert.deepEqual(spent().slice(-2).sort(), [0, 1], "and one of their battles of the day goes with it");
	await isOff(without);
	// One doesn't answer in time.
	const quiet = await paired(false);
	const { id, seeds } = quiet.one.state().prepare!;
	await quiet.one.say({ t: "sheet", id, sheet: sheetFor(seeds) });
	mock.timers.tick(31_000);
	await settle();
	assert.ok(quiet.one.state().seeking > 0 && quiet.two.state().seeking === 0);
	await isOff(quiet);
});

it("called off while it is got ready: who was looking still is", async () => {
	const { one, two } = await paired(false);
	await two.say({ t: "quit", id: two.state().prepare!.id });
	assert.deepEqual([one.state().prepare, one.state().match], [null, null]);
	assert.ok(one.state().seeking > 0);
	assert.equal(two.state().seeking, 0);
	// Not the same two again at once, to have others drawn: nor by asking, nor by both looking, nor with another key.
	await two.say({ t: "ask", to: one.key });
	assert.deepEqual([two.state().refused, one.state().asked], ["gone", []]);
	await two.say({ t: "seek", on: true });
	assert.deepEqual([one.state().prepare, one.state().match], [null, null]);
	const third = await w.join("Tres");
	await third.say({ t: "ask", to: one.key });
	await one.say({ t: "answer", to: third.key, yes: true });
	assert.ok(one.state().prepare !== null, "with anybody else, yes");
	third.cut();
	await settle();
	assert.equal(one.state().prepare, null);
	assert.ok(one.state().seeking > 0);
	mock.timers.tick(121_000);
	await two.say({ t: "ask", to: one.key });
	assert.equal(one.state().asked.length, 1);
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
	w = world({}, { battles: kept });
	const back = await w.join("Uno", { as: { key: one.key, sign: one.sign } });
	assert.deepEqual([back.match().id, back.match().turn], [id, 2]);
	const other = await w.join("Dos", { as: { key: two.key, sign: two.sign } });
	assert.equal(other.match().id, id);
	// What was left for an hour is dropped.
	mock.timers.tick(1);
	const old = JSON.parse(kept[0]!) as { at: number };
	w.referee.close();
	w = world({}, { battles: [JSON.stringify({ ...old, at: Date.now() - 2 * 3_600_000 })] });
	assert.equal((await w.join("Uno", { as: { key: one.key, sign: one.sign } })).state().match, null);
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
	await old.say({ t: "hello", v: 2, key: who.key, proof, name: "Uno" });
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

it("one address alone can't take everybody's battles; of it only a print is kept, with a salt of the day", async () => {
	w.referee.close();
	w = world({ battles: 100, battlesPerAddress: 3 });
	const [a, b] = [await w.join("Uno", { from: "9.9.9.9" }), await w.join("Dos", { from: "8.8.8.8" })];
	await a.say({ t: "seek", on: true });
	await b.say({ t: "ask", to: a.key });
	await a.say({ t: "answer", to: b.key, yes: true });
	await ready(a, b);
	for (let times = 0; times < 2; times++) {
		await a.say({ t: "quit", id: a.match().id });
		mock.timers.tick(121_000);
		await a.say({ t: "again", id: a.match().id });
		await b.say({ t: "again", id: a.match().id });
		await ready(a, b);
	}
	await a.say({ t: "quit", id: a.match().id });
	mock.timers.tick(121_000);
	await a.say({ t: "again", id: a.match().id });
	assert.equal(a.closed(), CLOSED.full);
	// Another connection of the same, with another key: the same.
	const same = await w.join("Tres", { from: "9.9.9.9" });
	await same.say({ t: "seek", on: true });
	assert.equal(same.closed(), CLOSED.full);
	const other = await w.join("Cuatro", { from: "7.7.7.7" });
	await other.say({ t: "seek", on: true });
	assert.equal(other.closed(), 0);
	const kept = JSON.stringify([[...w.addresses], w.days, [...w.stored]]);
	assert.doesNotMatch(kept, /9\.9\.9\.9|8\.8\.8\.8/);
	assert.equal(w.addresses.size, 2);
	const [print] = [...w.addresses.keys()];
	assert.equal(w.days.at(-1)?.battles, 3);
	// A restart forgets nothing of it.
	const day = w.days.at(-1);
	const addresses = [...w.addresses].map(([print, counted]) => ({ print, ...counted }));
	w.referee.close();
	w = world({ battles: 100, battlesPerAddress: 3 }, { day, addresses });
	const again = await w.join("Uno", { from: "9.9.9.9" });
	await again.say({ t: "seek", on: true });
	assert.equal(again.closed(), CLOSED.full);
	// The next day, all of it is new.
	mock.timers.tick(13 * 3_600_000);
	const next = await w.join("Uno", { from: "9.9.9.9" });
	await next.say({ t: "seek", on: true });
	assert.equal(next.closed(), 0);
	assert.notEqual(w.days.at(-1)?.salt, day?.salt);
	assert.ok(!w.addresses.has(print!));
});

it("a day's last battle is taken before it is got ready; called off, it is given back but to whoever did", async () => {
	w.referee.close();
	w = world({ battles: 1 });
	const { one, two } = await paired(false);
	assert.equal(w.days.at(-1)?.battles, 1);
	const more = await w.join("Tres");
	await more.say({ t: "seek", on: true });
	assert.equal(more.closed(), CLOSED.full);
	await two.say({ t: "quit", id: two.state().prepare!.id });
	assert.equal(w.days.at(-1)?.battles, 0);
	assert.deepEqual([...w.addresses.values()].map(({ spent }) => spent).sort(), [0, 1]);
	assert.ok(one.state().seeking > 0);
});

it("seeing the creatures before gives nothing: whose they are is thrown once both have answered", async () => {
	w.referee.close();
	w = world({ battles: 500, battlesPerAddress: 500 });
	let first = 0;
	const times = 120;
	for (let time = 0; time < times; time++) {
		const cheat = await w.join("Vivo");
		const other = await w.join("Otro");
		await other.say({ t: "seek", on: true });
		await cheat.say({ t: "ask", to: other.key });
		await other.say({ t: "answer", to: cheat.key, yes: true });
		const { seeds } = cheat.state().prepare!;
		await ready(cheat, other);
		const { seat, seeds: given, sides } = cheat.match();
		if (given[seat] === seeds[0]) first++;
		const most = invented.team(given[seat]).map(({ stats }) => healthOf(stats, 30));
		assert.deepEqual(sides[seat].most, most, "and each one's are those of their seed");
		cheat.cut();
		other.cut();
	}
	assert.ok(first > times * 0.3 && first < times * 0.7, `${first} of ${times}`);
});

it("whoever goes as soon as it begins doesn't get another with the same rival", async () => {
	const { one, two } = await paired();
	await two.say({ t: "quit", id: two.match().id });
	assert.equal(two.match().again.there, false);
	await two.say({ t: "again", id: two.match().id });
	await one.say({ t: "again", id: one.match().id });
	assert.notEqual(one.match().end, null);
	for (const each of [one, two]) await each.say({ t: "leave", id: each.match().id });
	await one.say({ t: "seek", on: true });
	await two.say({ t: "seek", on: true });
	assert.deepEqual([one.state().match, two.state().match], [null, null]);
});

it("breaking a rule is paid by that line and its key; by the address, when several of it do", async () => {
	const who = await keys();
	const bad = await w.join("Malo", { from: "casa", as: who });
	const near = await w.join("Vecino", { from: "casa" });
	bad.raw("{");
	assert.deepEqual([bad.closed(), near.closed()], [CLOSED.bad, 0]);
	assert.equal((await w.join("Malo", { from: "otra", as: who })).closed(), CLOSED.fast);
	assert.equal((await w.join("Otro", { from: "casa" })).closed(), 0);
	for (let times = 0; times < 2; times++) w.connect("casa").raw("{");
	assert.equal(w.connect("casa").closed(), CLOSED.fast);
	assert.equal(near.closed(), 0);
});

it("challenged without end, one is left in peace, and goes on looking", async () => {
	const one = await w.join("Uno");
	await one.say({ t: "seek", on: true });
	const bad = await Promise.all(Array.from({ length: 8 }, (_each, at) => w.join(`M${at}`, { from: "malo" })));
	const before = one.got.length;
	for (let times = 0; times < 18; times++) for (const each of bad) await each.say({ t: "ask", to: one.key });
	mock.timers.tick(1_000);
	await settle();
	assert.ok(one.got.length - before < 30, `${one.got.length - before} words to whoever was challenged`);
	assert.ok(one.closed() === 0 && one.state().seeking > 0);
});

it("one challenge a second isn't out of order: those too many aren't passed on, and it is said", async () => {
	const one = await w.join("Uno");
	const two = await w.join("Dos");
	const answers: string[] = [];
	await one.say({ t: "seek", on: true });
	for (let times = 0; times < 30; times++) {
		await two.say({ t: "ask", to: one.key });
		answers.push(two.state().refused);
		mock.timers.tick(1_000);
	}
	await settle();
	assert.deepEqual([one.closed(), two.closed()], [0, 0]);
	assert.ok(answers.includes("wait") && answers[0] === "");
	mock.timers.tick(ASK_MS);
	await two.say({ t: "ask", to: one.key });
	mock.timers.tick(1_000);
	await settle();
	assert.equal(one.state().asked.length, 1);
});

it("the wait is of whoever went, and of their next key; not of somebody else in the same place", async () => {
	const rival = await w.join("Rival");
	const cheat = await w.join("Vivo", { from: "casa" });
	const near = await w.join("Vecino", { from: "casa" });
	const asks = async (each: Joined) => {
		await each.say({ t: "ask", to: rival.key });
		return each.state().refused;
	};
	await rival.say({ t: "seek", on: true });
	await asks(cheat);
	await rival.say({ t: "answer", to: cheat.key, yes: true });
	await cheat.say({ t: "quit", id: cheat.state().prepare!.id });
	assert.equal(await asks(cheat), "gone");
	cheat.cut();
	const again = await w.join("Otro nombre", { from: "casa" });
	assert.equal(await asks(again), "gone", "another key, the same one");
	assert.equal(await asks(near), "", "who was there already may");
	// The same trick with a line that was open from before: once.
	await rival.say({ t: "answer", to: near.key, yes: true });
	await near.say({ t: "quit", id: near.state().prepare!.id });
	mock.timers.tick(30_000);
	for (const each of [again, near]) assert.equal(await asks(each), "gone");
	const else_ = await w.join("De otro lado");
	assert.equal(await asks(else_), "");
	mock.timers.tick(121_000);
	assert.equal(await asks(near), "");
});

it("who answered and is kept waiting may go: it costs them nothing, but the wait", async () => {
	const { one, two } = await paired(false);
	await ready(two);
	await two.say({ t: "quit", id: two.state().prepare!.id });
	assert.deepEqual(
		[...w.addresses.values()].map(({ spent }) => spent),
		[0, 0],
	);
	assert.ok(one.state().seeking > 0 && two.state().seeking === 0);
	assert.equal(one.state().refused, "gone");
	await two.say({ t: "ask", to: one.key });
	assert.equal(two.state().refused, "gone");
});

it("nobody plays against their own line from before", async () => {
	const old = await w.join("Yo", { from: "casa" });
	await old.say({ t: "seek", on: true });
	const now = await w.join("Yo", { from: "casa" });
	await now.say({ t: "seek", on: true });
	assert.deepEqual([now.state().match, now.state().prepare], [null, null]);
});

it("everybody sees others first, so nobody is under all the rest", () => {
	const names = Array.from({ length: 16 }, (_each, at) => `N${at}`);
	const firsts = new Set<string>();
	for (let viewer = 0; viewer < 200; viewer++) {
		const [first] = names.sort((a, b) => shuffled(`v${viewer}`, a) - shuffled(`v${viewer}`, b));
		firsts.add(first!);
	}
	assert.ok(firsts.size > 10, `${firsts.size}`);
});

it("a full house: whoever says nothing gives their place; whoever breaks the rules isn't let in for a while", async () => {
	w.referee.close();
	w = world({ connections: 2 });
	const quiet = await w.join("Uno");
	mock.timers.tick(3 * 60_000);
	const two = await w.join("Dos");
	const three = await w.join("Tres");
	assert.deepEqual([quiet.closed(), two.closed(), three.closed()], [CLOSED.idle, 0, 0]);
	assert.equal(w.connect().closed(), CLOSED.crowded, "nobody has been quiet for long");
	const rude = await w.join("Malo", { from: "5.5.5.5" }).catch(() => undefined);
	assert.equal(rude, undefined);
	two.cut();
	const now = w.connect("5.5.5.5");
	now.raw("{");
	assert.equal(now.closed(), CLOSED.bad);
	for (let times = 0; times < 2; times++) w.connect("5.5.5.5").raw("{");
	assert.equal(w.connect("5.5.5.5").closed(), CLOSED.fast);
	assert.equal(w.connect("5.5.5.6").closed(), 0);
	mock.timers.tick(11 * 60_000);
	assert.equal(w.connect("5.5.5.5").closed(), 0);
});

it("looking for a battle doesn't keep a place for ever", async () => {
	const one = await w.join("Uno");
	await one.say({ t: "seek", on: true });
	mock.timers.tick(16 * 60_000);
	assert.equal(one.closed(), CLOSED.idle);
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
	await ready(one, two);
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
		["https://malo.example/x", "https malo.example x"],
		["a\u202eb\u200b\u0000c", "a b c"],
		["\u3164\uffa0\u115f\u17b4", ""],
		["𒐫𒈙".repeat(9), ""],
		["\uff21\ufb00ncho", "ncho"],
		["\ufdfa ابجد Ñu", "Ñu"],
		["n\u0303andu", "ñandu"],
		["La máquina", ""],
		["the MACHINE", ""],
		["...", ""],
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

it("three rivals in a row who spoil it: the fourth, that this one can't answer, costs nothing and they look on", async () => {
	const one = await w.join("Uno", { from: "casa" });
	await one.say({ t: "seek", on: true });
	const comes = async (times: number) => {
		const rival = await w.join(`Rival ${times}`);
		await rival.say({ t: "seek", on: true });
		assert.ok(one.state().prepare !== null);
		return rival;
	};
	const spent = () => [...w.addresses.values()][0]?.spent;
	for (let times = 0; times < 3; times++) {
		const rival = await comes(times);
		await ready(one);
		rival.cut();
		await settle();
		assert.ok(one.state().seeking > 0);
	}
	const print = [...w.addresses.entries()];
	assert.ok(print.length >= 4 && spent() !== undefined);
	const before = JSON.stringify([...w.addresses.values()].map((each) => each.spent));
	await comes(3);
	await one.say({ t: "sheet", id: one.state().prepare!.id, sheet: null });
	assert.deepEqual([one.state().refused, one.state().seeking > 0], ["unready", true]);
	const after = [...w.addresses.values()].map((each) => each.spent);
	assert.equal(JSON.stringify(after), JSON.stringify([...JSON.parse(before), 0]), "nobody paid");
	// Once: from here on it is theirs again.
	await comes(4);
	await one.say({ t: "sheet", id: one.state().prepare!.id, sheet: null });
	assert.equal(one.state().seeking, 0);
});

it("battles that both left aren't kept, nor gone through: as fast with hundreds of them behind", async () => {
	w.referee.close();
	w = world({ battles: 1_000, battlesPerAddress: 1_000 });
	const live = await paired();
	const cost = async () => {
		const from = performance.now();
		for (let times = 0; times < 60; times++) {
			await live.one.say({ t: "pick", id: "none", turn: 1, pick: "0" });
			mock.timers.tick(600);
		}
		return performance.now() - from;
	};
	const { id } = live.one.match();
	await cost();
	const before = await cost();
	for (let times = 0; times < 300; times++) {
		const { one, two } = await paired();
		await one.say({ t: "quit", id: one.match().id });
		one.cut();
		two.cut();
	}
	await settle();
	assert.equal(w.stored.size <= 1, true);
	const after = await cost();
	console.log({ before, after });
	assert.ok(after < before * 4 + 50, `${before} ms before, ${after} after`);
	assert.ok(live.one.match().id === id || live.one.state().match === null);
});
