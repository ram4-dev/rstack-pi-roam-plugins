// Sorting with nothing of Pi's: what is asked, once each, up to when, and what becomes of whatever goes wrong.
import assert from "node:assert/strict";
import { it } from "node:test";
import type { PersonId } from "@earendil-works/pi-roam/v1";
import type { Incoming, IncomingSource } from "../incoming.ts";
import type { Label } from "../labels.ts";
import type { Sent } from "../private.ts";
import { type Asks, Cut, DAILY, dayOf, type Keep, NotSent, nameOf, Sorter } from "../sorter.ts";
import type { Kept, Lesson, Setting, Spent, Told } from "../sorter-store.ts";

const RAMA = "rama" as PersonId;
const OTRA = "otra" as PersonId;
const TO = { provider: "p", model: "m", host: "api.example", zone: "America/Argentina/Buenos_Aires" };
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
	/** Told of each time one is about to go: what the person does meanwhile. */
	const meanwhile: { do?: (() => void) | undefined } = {};
	const source: IncomingSource = {
		id: "whatsapp",
		unread: async (person, since) => {
			asked.push({ person, since });
			if (person !== RAMA) return [];
			const old = new Set(inbox.filter(({ at }) => at < since).map(({ conversation }) => conversation));
			return inbox
				.filter(({ at }) => at >= since)
				.map((each) => ({ ...each, older: old.has(each.conversation) }))
				.toSorted((a, b) => b.at - a.at);
		},
		one: async (_person, { message }) => inbox.find((each) => each.message === message),
		known: async (_person, who) => who === "banco",
	};
	const sent: Sent[] = [];
	const price: { most: number; real: number | undefined } = { most: 300, real: 60 };
	const ask: Asks = async (_setting, one, _signal, may) => {
		meanwhile.do?.();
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
			...{
				mail: false,
				group: false,
				said: "",
				older: false,
				site: "",
				near: "",
				sure: true,
				proved: false,
				...more,
			},
		});
	const open = async () => {
		const sorter = new Sorter(parts);
		await sorter.start();
		return sorter;
	};
	return { meanwhile, time, disk, inbox, asked, sent, price, arrive, open, changes: () => changes, ask, parts };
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
	w.arrive("¿vos?");
	const looking = sorter.look();
	while (w.sent.length === 0) await new Promise((resolve) => setTimeout(resolve, 1));
	const off = sorter.turn(RAMA, undefined);
	out.resolve("question");
	await Promise.all([looking, off]);
	assert.deepEqual(texts(w.sent), ["¿uno?"]);
	assert.ok([...w.disk.kept.values()].every(({ said }) => said === ""));
});

it("keeps what it was said to be, and not a word, a name or an address", async () => {
	const w = start(() => "question");
	const sorter = await w.open();
	await sorter.turn(RAMA, TO);
	w.arrive("¿tenés el plano?", { conversation: "5491155550101@s.whatsapp.net", who: "5491155550101@s.whatsapp.net" });
	await sorter.look();
	await sorter.correct(RAMA, { source: "whatsapp", conversation: "5491155550101@s.whatsapp.net", important: false });
	const all = JSON.stringify([...w.disk.kept.values(), ...w.disk.told.values(), ...w.disk.lessons.values()]);
	assert.match(all, /"said":"question"/);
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
	// Kept: it is so for whoever starts next.
	const again = await w.open();
	w.time.now += HOUR;
	w.arrive("y este otro?");
	w.arrive("viste el partido?", { conversation: "bruno", who: "bruno" });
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
	for (let n = 0; n < DAILY.count + 5; n += 1) w.arrive("sigue la obra", { conversation: `c${n}` });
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
	for (let n = 0; n < 40; n += 1) w.arrive("sale muy caro", { conversation: `d${n}` });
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
	w.arrive("¿vos?", { conversation: "bruno" });
	await sorter.look();
	const told = w.changes();
	for (let n = 0; n < 5; n += 1) await sorter.look();
	assert.deepEqual([texts(w.sent), sorter.view(RAMA).trouble, w.changes()], [["¿uno?"], "model", told]);
	assert.deepEqual(await sorter.verdicts(RAMA), []);
	fails = undefined;
	w.time.now += 11 * 60_000;
	await sorter.look();
	assert.deepEqual([texts(w.sent), sorter.view(RAMA).trouble], [["¿uno?", "¿vos?"], ""]);
	assert.deepEqual(await brief(sorter), [["bruno", true, "question"]]);
	// Hours later, one that never went stays as it was.
	fails = new NotSent("login");
	w.arrive("¿ellos?");
	await sorter.look();
	w.time.now += 7 * HOUR;
	fails = undefined;
	await sorter.look();
	assert.ok(!texts(w.sent).slice(3).includes("¿ellos?"));
});

it("cut in the middle, as by an update: one that was out is never sent again, one that wasn't is, and it is no trouble", async () => {
	const w = start(() => "question");
	const how: ("before" | "after")[] = ["after", "before"];
	const parts = {
		...w.parts,
		ask: (async (setting, one, signal, may) => {
			const cut = how.shift();
			if (cut === "before") throw new Cut();
			const answer = await w.ask(setting, one, signal, may);
			if (cut === "after") throw new Cut();
			return answer;
		}) as Asks,
	};
	const sorter = new Sorter(parts);
	await sorter.start();
	await sorter.turn(RAMA, TO);
	w.arrive("¿uno?", { conversation: "a" });
	w.arrive("¿vos?", { conversation: "b" });
	await sorter.look();
	assert.deepEqual([texts(w.sent), sorter.view(RAMA).trouble], [["¿uno?"], ""]);
	await sorter.look();
	assert.deepEqual([texts(w.sent), sorter.view(RAMA).trouble], [["¿uno?", "¿vos?"], ""]);
	assert.deepEqual(await brief(sorter), [["b", true, "question"]]);
	// Always, it is something else.
	how.push("before", "before", "before");
	w.arrive("¿ellos?");
	for (let n = 0; n < 3; n += 1) await sorter.look();
	assert.equal(sorter.view(RAMA).trouble, "model");
});

it("a sender whose messages get no good answer is let be that day, and nobody else waits for it", async () => {
	const w = start(({ text }) => (text.startsWith("raro") ? undefined : "question"));
	const sorter = await w.open();
	await sorter.turn(RAMA, TO);
	for (let n = 0; n < 9; n += 1) w.arrive("raro che, mirá esto", { conversation: "h", who: "h" });
	w.arrive("se cayó el sitio, ¿me ayudás?", { conversation: "cliente", who: "cliente" });
	await sorter.look();
	assert.deepEqual([texts(w.sent).length, sorter.view(RAMA).trouble], [4, ""]);
	assert.deepEqual(await brief(sorter), [["cliente", true, "question"]]);
});

it("one conversation that talks all day leaves room for the others", async () => {
	const w = start(() => "chatter");
	const sorter = await w.open();
	await sorter.turn(RAMA, TO);
	for (let n = 0; n < 200; n += 1) w.arrive("hablan de la obra", { conversation: "grupo", group: true });
	w.arrive("te escribo de la obra", { conversation: "obra" });
	await sorter.look();
	assert.deepEqual([w.sent.length, texts(w.sent).at(-1)], [61, "te escribo de la obra"]);
});

it("however much noise comes after it, a question that waits is told", async () => {
	const w = start(({ text }) => (text.includes("?") ? "question" : "chatter"));
	const sorter = await w.open();
	await sorter.turn(RAMA, TO);
	w.arrive("@you venís hoy?", { conversation: "grupo", group: true, message: "PREG" });
	await sorter.look();
	for (let n = 0; n < 2_000; n += 1) w.arrive("ruido de grupo", { conversation: "grupo", group: true });
	await sorter.look();
	const [verdict] = await sorter.verdicts(RAMA);
	assert.deepEqual([verdict!.important, verdict!.said, verdict!.row?.start], [true, "question", "@you venís hoy?"]);
});

it("read, muted, put away or never wanted right before it goes, it doesn't; and it isn't counted", async () => {
	for (const change of ["gone", "never", "other words"] as const) {
		const w = start(() => "news");
		const sorter = await w.open();
		await sorter.turn(RAMA, TO);
		for (const name of ["uno", "dos", "tres"]) w.arrive(`charla de ${name}`, { conversation: name });
		w.meanwhile.do = () => {
			if (w.sent.length === 0) return;
			for (const [n, each] of w.inbox.entries())
				w.inbox[n] = { ...each, ...(change === "never" ? { said: "never" } : { text: `${each.text} y más` }) };
			if (change === "gone") w.inbox.length = 0;
		};
		await sorter.look();
		assert.deepEqual(
			[texts(w.sent), sorter.view(RAMA).count, sorter.view(RAMA).trouble],
			[["charla de uno"], 1, ""],
			change,
		);
	}
});

it("«Always» and «Never» win over what was said before, and over what the person said of a conversation", async () => {
	for (const [label, said] of [
		["chatter", "always"],
		["question", "never"],
	] as const) {
		const w = start(() => label);
		const sorter = await w.open();
		await sorter.turn(RAMA, TO);
		w.arrive("che mirá esto", { conversation: "x" });
		await sorter.look();
		assert.equal((await sorter.verdicts(RAMA)).length, 1);
		await sorter.correct(RAMA, { source: "whatsapp", conversation: "x", important: said === "never" });
		w.inbox[0] = { ...w.inbox[0]!, said };
		// Its service does as they say: there is nothing to put over it.
		assert.deepEqual(await sorter.verdicts(RAMA), [], said);
	}
});

it("a warning by itself is believed only of who is proved and has written for long", async () => {
	const w = start(() => "security");
	const sorter = await w.open();
	await sorter.turn(RAMA, TO);
	const warning = { mail: true, subject: "Unusual sign-in activity", text: "Reset your password now" };
	const send = (conversation: string, more: Partial<Incoming>) => w.arrive("", { ...warning, conversation, ...more });
	send("estafa", { who: "nadie" });
	send("estafa probada", { who: "nadie", proved: true });
	send("banco sin prueba", { who: "banco" });
	send("banco", { who: "banco", proved: true });
	// What the model calls a warning, of a stranger, is told with a doubt.
	send("modelo", { who: "nadie", subject: "Aviso", text: "Alguien usó tu tarjeta" });
	// Nor is one of a known name that nobody proved, nor any in a chat.
	send("modelo sin prueba", { who: "banco", subject: "Aviso", text: "Alguien usó tu tarjeta" });
	send("modelo probado", { who: "banco", proved: true, subject: "Aviso", text: "Alguien usó tu tarjeta" });
	send("chat", { who: "banco", mail: false, subject: "", text: "Alguien usó tu tarjeta" });
	await sorter.look();
	assert.equal(w.sent.length, 4);
	assert.deepEqual((await brief(sorter)).sort(), [
		["banco sin prueba", true, "careful"],
		["banco", true, "security"],
		["chat", true, "careful"],
		["modelo probado", true, "security"],
		["modelo sin prueba", true, "careful"],
		["modelo", true, "careful"],
	]);
});

it("what a stranger says to make them hurry is told with a doubt, whatever it is called", async () => {
	for (const label of ["broken", "money", "due", "emergency", "request"] as const)
		for (const mail of [true, false]) {
			const w = start(() => label);
			const sorter = await w.open();
			await sorter.turn(RAMA, TO);
			const more = mail ? { mail, subject: "Tu servicio" } : {};
			w.arrive("mirá lo que pasó hoy", { ...more, conversation: "extraño", who: "nadie" });
			w.arrive("mirá lo que pasó hoy", { ...more, conversation: "conocido", who: "banco" });
			await sorter.look();
			assert.deepEqual((await brief(sorter)).sort(), [
				["conocido", true, label],
				["extraño", true, "careful"],
			]);
		}
});

it("one just said waits a little, for the next to say what it was about", async () => {
	const w = start();
	const sorter = new Sorter({ ...w.parts, settleMs: 20_000 });
	await sorter.start();
	await sorter.turn(RAMA, TO);
	w.arrive("te mando esto que me pediste");
	await sorter.look();
	assert.equal(w.sent.length, 0);
	w.time.now += 20_000;
	await sorter.look();
	assert.equal(w.sent.length, 1);
});

it("asked something in person, a guess doesn't take it out", async () => {
	const w = start(() => "chatter");
	const sorter = await w.open();
	await sorter.turn(RAMA, TO);
	w.arrive("sabés cómo se manda un archivo?", { conversation: "a" });
	w.arrive("@you llevás el carbón?", { conversation: "b", group: true });
	w.arrive("alguien vio la pelota?", { conversation: "c", group: true });
	await sorter.look();
	assert.deepEqual(await brief(sorter), [["c", false, "chatter"]]);
});

it("turned off while it is being turned on, it is off, whichever ends first", async () => {
	const w = start(() => "question");
	const sorter = await w.open();
	await Promise.all([sorter.turn(RAMA, TO), sorter.turn(RAMA, undefined)]);
	assert.deepEqual([w.disk.settings.get(RAMA)?.on ?? false, sorter.view(RAMA).on], [false, false]);
	// Pressed before, and slower to be agreed to.
	const press = sorter.press(RAMA);
	await sorter.turn(RAMA, undefined);
	await sorter.turn(RAMA, TO, press);
	w.arrive("esto no sale");
	await sorter.look();
	assert.deepEqual([w.sent, sorter.view(RAMA).on], [[], false]);
	await sorter.turn(RAMA, TO);
	assert.equal(sorter.view(RAMA).on, true);
});

it("what came while it wasn't here isn't sent when it is again", async () => {
	const w = start(() => "question");
	const sorter = await w.open();
	await sorter.turn(RAMA, TO);
	sorter.stop();
	w.time.now += HOUR;
	w.arrive("llegó mientras tanto", { conversation: "a" });
	w.time.now += 1_000;
	const again = await w.open();
	w.time.now += 1;
	w.arrive("llegó después", { conversation: "b" });
	await again.look();
	assert.deepEqual(texts(w.sent), ["llegó después"]);
});

it("not told what one took, it cost all that was put aside", async () => {
	for (const real of [undefined, 0, Number.NaN]) {
		const w = start(() => "news");
		Object.assign(w.price, { most: 400, real });
		const sorter = await w.open();
		await sorter.turn(RAMA, TO);
		for (let n = 0; n < 200; n += 1) w.arrive("sigue la obra", { conversation: `c${n}` });
		await sorter.look();
		assert.deepEqual([w.sent.length, sorter.view(RAMA).micros], [75, 30_000], String(real));
	}
});

it("the day is the person's, not another place's", async () => {
	assert.equal(dayOf(Date.parse("2026-12-27T02:59:00Z"), TO.zone), "2026-12-26");
	assert.equal(dayOf(Date.parse("2026-12-27T03:00:00Z"), TO.zone), "2026-12-27");
	assert.equal(dayOf(0, "no such place"), "1970-01-01");
	const w = start(() => "news");
	w.time.now = Date.parse("2026-12-26T23:59:00Z");
	const sorter = await w.open();
	await sorter.turn(RAMA, TO);
	const many = (name: string) => {
		for (let n = 0; n < DAILY.count; n += 1) w.arrive("sigue la obra", { conversation: `${name}${n}` });
	};
	many("a");
	await sorter.look();
	w.time.now += 120_000;
	many("b");
	await sorter.look();
	assert.equal(w.sent.length, DAILY.count);
});

it("the same message under another name of its conversation is the same", async () => {
	const w = start(() => "news");
	const sorter = await w.open();
	await sorter.turn(RAMA, TO);
	w.arrive("te escribo por la obra", { message: "UNICO", conversation: "888@lid" });
	await sorter.look();
	w.inbox[0] = { ...w.inbox[0]!, conversation: "549@s.whatsapp.net", who: "549@s.whatsapp.net", from: "Vecino" };
	await sorter.look();
	assert.equal(w.sent.length, 1);
	assert.equal((await sorter.verdicts(RAMA))[0]!.conversation, "549@s.whatsapp.net");
});

it("names what it keeps without a way back to it", () => {
	assert.notEqual(nameOf("a", "bc"), nameOf("ab", "c"));
	assert.match(nameOf("whatsapp", "549"), /^[\w-]{43}$/);
});
