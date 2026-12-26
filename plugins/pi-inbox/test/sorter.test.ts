// Sorting with nothing of Pi's: what is asked, once each, up to when, and what becomes of whatever goes wrong.
import assert from "node:assert/strict";
import { it } from "node:test";
import type { PersonId } from "@earendil-works/pi-roam/v1";
import type { Incoming, IncomingSource } from "../incoming.ts";
import type { Label } from "../labels.ts";
import type { Sent } from "../private.ts";
import { type Asks, DAILY, type Keep, NotSent, nameOf, Sorter } from "../sorter.ts";
import type { Kept, Lesson, Setting, Spent, Told } from "../sorter-store.ts";

const RAMA = "rama" as PersonId;
const OTRA = "otra" as PersonId;
const TO = { provider: "p", model: "m", host: "api.example" };
const HOUR = 3_600_000;

function start(answer: (sent: Sent) => Label | undefined | Promise<Label | undefined> = () => "chatter") {
	const time = { now: Date.parse("2026-12-26T12:00:00Z") };
	const disk = {
		settings: new Map<PersonId, Setting>(),
		kept: new Map<string, Kept>(),
		told: new Map<string, Told>(),
		lessons: new Map<string, Lesson>(),
		spent: new Map<string, Spent>(),
	};
	const keep: Keep = {
		settings: async () => [...disk.settings.values()],
		set: async (row) => void disk.settings.set(row.person, row),
		all: async () => ({
			kept: [...disk.kept.values()],
			told: [...disk.told.values()],
			lessons: [...disk.lessons.values()],
		}),
		keep: async (_person, row) => void disk.kept.set(row.message, row),
		tell: async (_person, row, lessons) => {
			disk.told.set(row.conversation, row);
			for (const lesson of lessons) disk.lessons.set(lesson.lesson, lesson);
		},
		spent: async (_person, day) => disk.spent.get(day) ?? { count: 0, micros: 0 },
		spend: async (_person, day, spent) => void disk.spent.set(day, spent),
		prune: async () => undefined,
	};
	const inbox: Incoming[] = [];
	const asked: { person: PersonId; since: number }[] = [];
	const source: IncomingSource = {
		id: "whatsapp",
		incoming: async (person, since) => {
			asked.push({ person, since });
			if (person !== RAMA) return [];
			const old = new Set(inbox.filter(({ at }) => at < since).map(({ conversation }) => conversation));
			return inbox
				.filter(({ at }) => at >= since)
				.map((each) => ({ ...each, older: old.has(each.conversation) }))
				.toSorted((a, b) => b.at - a.at);
		},
		known: async (_person, who) => who === "banco",
	};
	const sent: Sent[] = [];
	const price = { most: 300, real: 60 };
	const ask: Asks = async (_setting, one, _signal, may) => {
		await may(price.most);
		sent.push(one);
		return { label: await answer(one), micros: price.real };
	};
	let changes = 0;
	const parts = { sources: () => [source], keep, ask, changed: () => void changes++, now: () => time.now };
	let ids = 0;
	const arrive = (text: string, more: Partial<Incoming> = {}) =>
		void inbox.push({
			...{ conversation: "ana", message: `m${++ids}`, at: ++time.now, from: "Ana", who: "ana", subject: "", text },
			...{ mail: false, group: false, said: "", older: false, ...more },
		});
	const open = async () => {
		const sorter = new Sorter(parts);
		await sorter.start();
		return sorter;
	};
	return { time, disk, inbox, asked, sent, price, arrive, open, changes: () => changes, ask, parts };
}
const texts = (sent: readonly Sent[]) => sent.map(({ text }) => text);
const brief = async (sorter: Sorter) =>
	(await sorter.verdicts(RAMA)).map(({ conversation, important, said }) => [conversation, important, said]);

it("off, as it comes, nothing is read and nothing goes; on, only what comes from then on, once each", async () => {
	const w = start(() => "question");
	w.arrive("de antes, ¿venís?");
	const sorter = await w.open();
	await sorter.look();
	assert.deepEqual([w.asked, w.sent, sorter.busy, await sorter.verdicts(RAMA)], [[], [], false, []]);
	await sorter.turn(RAMA, TO);
	await sorter.look();
	assert.deepEqual(w.sent, []);
	w.arrive("¿y mañana?", { conversation: "bruno" });
	await sorter.look();
	await sorter.look();
	assert.deepEqual(w.sent, [{ from: "Ana", text: "¿y mañana?" }]);
	assert.deepEqual(await brief(sorter), [["bruno", true, "question"]]);
	// Started again, it isn't sent again.
	const again = await w.open();
	await again.look();
	assert.equal(w.sent.length, 1);
	assert.deepEqual(await brief(again), [["bruno", true, "question"]]);
	// Another person's: nothing is theirs.
	assert.deepEqual(await again.verdicts(OTRA), []);
	// Off with what is still to be looked at: it stays. On again, what came meanwhile isn't looked at either.
	w.arrive("esto no sale");
	await again.turn(RAMA, undefined);
	w.arrive("ni esto");
	await again.look();
	assert.deepEqual([again.busy, await again.verdicts(RAMA)], [false, []]);
	await again.turn(RAMA, TO);
	await again.look();
	assert.equal(w.sent.length, 1);
});

it("turned off while one is out, the answer is let go of and no other goes", async () => {
	const out = Promise.withResolvers<Label>();
	const w = start(() => out.promise);
	const sorter = await w.open();
	await sorter.turn(RAMA, TO);
	w.arrive("¿uno?");
	w.arrive("¿dos?");
	const looking = sorter.look();
	while (w.sent.length === 0) await new Promise((resolve) => setTimeout(resolve, 1));
	const off = sorter.turn(RAMA, undefined);
	out.resolve("question");
	await Promise.all([looking, off]);
	assert.deepEqual(texts(w.sent), ["¿uno?"]);
	assert.ok([...w.disk.kept.values()].every(({ said }) => said === ""));
});

it("keeps what it was said to be, and not a word, a name or an address", async () => {
	const w = start(() => "request");
	const sorter = await w.open();
	await sorter.turn(RAMA, TO);
	w.arrive("mandame el plano", { conversation: "5491155550101@s.whatsapp.net", who: "5491155550101@s.whatsapp.net" });
	await sorter.look();
	await sorter.correct(RAMA, { source: "whatsapp", conversation: "5491155550101@s.whatsapp.net", important: false });
	const all = JSON.stringify([...w.disk.kept.values(), ...w.disk.told.values(), ...w.disk.lessons.values()]);
	assert.match(all, /"said":"request"/);
	assert.doesNotMatch(all, /plano|Ana|5491155550101/);
});

it("one that matters is enough; one not known, or older, leaves the rule of always", async () => {
	const w = start(({ text }) => (text.includes("?") ? "question" : text.includes("raro") ? undefined : "chatter"));
	const sorter = await w.open();
	w.arrive("de antes");
	await sorter.turn(RAMA, TO);
	w.arrive("me pasás el plano?", { conversation: "bruno" });
	w.arrive("jajaja qué día", { conversation: "bruno" });
	w.arrive("mirá qué lindo", { conversation: "vero" });
	w.arrive("algo raro", { conversation: "nico" });
	w.arrive("tu código es 482913", { conversation: "banco" });
	w.arrive("qué calor hace"); // In Ana's, where something older isn't read.
	await sorter.look();
	assert.deepEqual((await brief(sorter)).sort(), [
		["bruno", true, "question"],
		["vero", false, "chatter"],
	]);
	assert.ok(!texts(w.sent).some((text) => text.includes("482913")));
});

it("what reads like a scam from somebody who had written before is shown, with a warning", async () => {
	const w = start(() => "scam");
	const sorter = await w.open();
	await sorter.turn(RAMA, TO);
	w.arrive("Cortamos el servicio hoy", { conversation: "a", who: "banco" });
	w.arrive("Cortamos el servicio hoy", { conversation: "b", who: "nadie" });
	await sorter.look();
	assert.deepEqual((await brief(sorter)).sort(), [
		["a", true, "careful"],
		["b", false, "scam"],
	]);
});

it("the person has the last word, and it is learnt for that sender and that kind; the opposite unlearns it", async () => {
	const w = start(({ text }) => (text.includes("?") ? "question" : "news"));
	const sorter = await w.open();
	await sorter.turn(RAMA, TO);
	w.arrive("viste el partido?");
	await sorter.look();
	const say = (important: boolean) => sorter.correct(RAMA, { source: "whatsapp", conversation: "ana", important });
	await say(false);
	assert.deepEqual(await brief(sorter), [["ana", false, ""]]);
	w.time.now += HOUR;
	w.arrive("y este otro?");
	w.arrive("viste el partido?", { conversation: "bruno", who: "bruno" });
	const again = await w.open();
	await again.look();
	assert.deepEqual((await brief(again)).sort(), [
		["ana", false, "question"],
		["bruno", true, "question"],
	]);
	await again.correct(RAMA, { source: "whatsapp", conversation: "ana", important: true });
	w.time.now += HOUR;
	w.arrive("venís mañana?", { conversation: "ana2" });
	await again.look();
	assert.deepEqual((await brief(again)).sort()[1], ["ana2", true, "question"]);
	// Of one from before it was on, too.
	w.inbox.length = 0;
	w.arrive("vieja", { conversation: "vieja", at: w.disk.settings.get(RAMA)!.since - HOUR });
	assert.deepEqual(await brief(again), []);
	await again.correct(RAMA, { source: "whatsapp", conversation: "vieja", important: true });
	assert.deepEqual(await brief(again), [["vieja", true, ""]]);
});

it("a day has a most, of messages and of money: then the rules alone, until tomorrow", async () => {
	const w = start(() => "news");
	const sorter = await w.open();
	await sorter.turn(RAMA, TO);
	for (let n = 0; n < DAILY.count + 5; n += 1) w.arrive(`mensaje número ${n}`);
	await sorter.look();
	assert.deepEqual([w.sent.length, sorter.view(RAMA).trouble], [DAILY.count, "most"]);
	await sorter.look();
	assert.equal(w.sent.length, DAILY.count);
	w.time.now += 24 * HOUR;
	w.arrive("de hoy");
	await sorter.look();
	assert.deepEqual([w.sent.length, sorter.view(RAMA).trouble], [DAILY.count + 1, ""]);
	// Dear ones: never over the day's, counting what the next may cost.
	w.time.now += 24 * HOUR;
	Object.assign(w.price, { most: 4_000, real: 3_500 });
	for (let n = 0; n < 40; n += 1) w.arrive(`caro número ${n}`);
	await sorter.look();
	const { micros } = sorter.view(RAMA);
	assert.ok(micros <= DAILY.micros && micros > DAILY.micros - 8_000, String(micros));
	assert.ok((DAILY.micros * 31) / 1e6 < 1, "a month is under a dollar");
});

it("one that fails isn't sent again, the next waits, it is told once, and it goes on by itself", async () => {
	let fails: Error | undefined = new Error("402 insufficient balance");
	const w = start(() => {
		if (fails !== undefined) throw fails;
		return "question";
	});
	const sorter = await w.open();
	await sorter.turn(RAMA, TO);
	w.arrive("¿uno?");
	w.arrive("¿dos?", { conversation: "bruno" });
	await sorter.look();
	const told = w.changes();
	for (let n = 0; n < 5; n += 1) await sorter.look();
	assert.deepEqual([texts(w.sent), sorter.view(RAMA).trouble, w.changes()], [["¿uno?"], "model", told]);
	assert.deepEqual(await sorter.verdicts(RAMA), []);
	fails = undefined;
	w.time.now += 11 * 60_000;
	await sorter.look();
	assert.deepEqual([texts(w.sent), sorter.view(RAMA).trouble], [["¿uno?", "¿dos?"], ""]);
	assert.deepEqual(await brief(sorter), [["bruno", true, "question"]]);
	// Hours later, one that never went stays as it was.
	fails = new NotSent("login");
	w.arrive("¿tres?");
	await sorter.look();
	w.time.now += 7 * HOUR;
	fails = undefined;
	await sorter.look();
	assert.ok(!texts(w.sent).slice(3).includes("¿tres?"));
});

it("one that answers anything else is let be after three", async () => {
	const w = start(() => undefined);
	const sorter = await w.open();
	await sorter.turn(RAMA, TO);
	for (let n = 0; n < 9; n += 1) w.arrive(`mensaje número ${n}`);
	await sorter.look();
	assert.deepEqual([w.sent.length, sorter.view(RAMA).trouble], [3, "model"]);
});

it("names what it keeps without a way back to it", () => {
	assert.notEqual(nameOf("a", "bc"), nameOf("ab", "c"));
	assert.match(nameOf("whatsapp", "549"), /^[\w-]{43}$/);
});
