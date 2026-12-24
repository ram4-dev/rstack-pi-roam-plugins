// The rules, with nothing of Pi's: who reads what, until when, and what becomes of a draft.
import assert from "node:assert/strict";
import { it } from "node:test";
import type { PersonId, SessionId } from "@earendil-works/pi-roam/v1";
import { Desk, type Keep, Refused } from "../desk.ts";
import type { KeptAccess, KeptDraft } from "../store.ts";
import { source } from "./world.ts";

const RAMA = "rama" as PersonId;
const OTRA = "otra" as PersonId;
const [LECTOR, OTRO, CAPTAIN] = ["s1", "s2", "s3"] as SessionId[] as [SessionId, SessionId, SessionId];
const SOPORTE = { source: "chat", scope: "soporte" };
const PRIVADO = { source: "chat", scope: "privado" };
const TO = "Rama, en #soporte";
const ALL = { unread: false, limit: 50 };

function kept(): Keep & { readonly accesses: Map<string, KeptAccess>; readonly drafts: Map<string, KeptDraft> } {
	const [accesses, drafts] = [new Map<string, KeptAccess>(), new Map<string, KeptDraft>()];
	return {
		...{ accesses, drafts },
		all: async () => ({ accesses: [...accesses.values()], drafts: [...drafts.values()] }),
		putAccess: async (row) => void accesses.set(row.id, row),
		putDraft: async (row) => void drafts.set(row.id, row),
		dropDraft: async (id) => void drafts.delete(id),
		drop: async (id) => {
			accesses.delete(id);
			for (const row of [...drafts.values()]) if (row.access === id) drafts.delete(row.id);
		},
	};
}
async function start(more: { once?: boolean; days?: number; captain?: boolean } = {}) {
	const time = { now: 1_500 };
	const chat = source(() => RAMA);
	const keep = kept();
	const open = async () => {
		const desk = new Desk({
			...{ keep, changed: () => undefined, now: () => time.now },
			sources: () => new Map([["chat", chat.source]]),
		});
		await desk.start();
		return desk;
	};
	const desk = await open();
	await desk.let({
		...{ owner: RAMA, session: LECTOR, name: "Lector", once: more.once ?? false, days: more.days ?? 0 },
		scopes: await desk.described(RAMA, [SOPORTE]),
		...(more.captain === true
			? { captain: "w1", captainSession: CAPTAIN, captainName: "Principal" }
			: { captain: "", captainSession: "", captainName: "" }),
	});
	const never = async () => assert.fail("nobody is told");
	return { desk, time, chat, keep, open, never };
}

it("reads what it was let into, and nothing else", async () => {
	const { desk } = await start();
	assert.equal((await desk.read(LECTOR, { ...SOPORTE, ...ALL })).messages.length, 2);
	assert.equal((await desk.read(LECTOR, { ...SOPORTE, unread: true, limit: 50 })).messages.length, 1);
	await assert.rejects(desk.read(LECTOR, { ...PRIVADO, ...ALL }), Refused, "not the others");
	await assert.rejects(desk.read(OTRO, { ...SOPORTE, ...ALL }), Refused, "nor another session");
	assert.equal(desk.shared(OTRO).reader, false);
	await assert.rejects(desk.described(OTRA, [SOPORTE]), Refused, "nor may another person open it");
	assert.deepEqual(desk.mine(OTRA), { accesses: [], drafts: [] });
});

it("stops when cut, also a read under way, and stays a reader", async () => {
	const { desk, chat, open } = await start();
	const { id } = desk.mine(RAMA).accesses[0]!;
	await desk.cut(OTRA, id);
	assert.equal(desk.mine(RAMA).accesses.length, 1, "only its person cuts it");
	const gate = Promise.withResolvers<void>();
	chat.state.wait = gate.promise;
	const under = desk.read(LECTOR, { ...SOPORTE, ...ALL });
	await desk.cut(RAMA, id);
	gate.resolve();
	await assert.rejects(under, Refused);
	await assert.rejects(desk.propose(LECTOR, SOPORTE, "x"), Refused);
	assert.deepEqual(desk.mine(RAMA).accesses, []);
	// Also after a restart.
	for (const each of [desk, await open()]) {
		assert.equal(each.shared(LECTOR).reader, true);
		assert.deepEqual(each.shared(LECTOR).open, []);
	}
});

it("ends by itself, and hands over nothing newer than it was", async () => {
	const { desk, time } = await start({ days: 1 });
	time.now += 86_399_000;
	assert.equal((await desk.read(LECTOR, { ...SOPORTE, ...ALL })).messages.length, 2);
	time.now += 2_000;
	await assert.rejects(desk.read(LECTOR, { ...SOPORTE, ...ALL }), Refused);
	assert.equal(desk.shared(LECTOR).reader, true);
	const once = await start({ once: true });
	const { messages } = await once.desk.read(LECTOR, { ...SOPORTE, ...ALL });
	assert.deepEqual(
		messages.map(({ who }) => who),
		["Lucía"],
	);
});

it("sends a draft as it was seen, once, and only for its person", async () => {
	const { desk, chat, never } = await start();
	const first = await desk.propose(LECTOR, SOPORTE, "Todavía no");
	const second = await desk.propose(LECTOR, SOPORTE, "Las claves son…");
	assert.equal(second.draft, first.draft);
	assert.equal(desk.mine(RAMA).drafts.length, 1);
	assert.equal(desk.mine(RAMA).drafts[0]!.to, "Rama, en #soporte");
	assert.equal(await desk.send(RAMA, { ...first, to: TO, text: "Todavía no" }, never), "changed");
	assert.equal(await desk.send(OTRA, { ...second, to: TO, text: "x" }, never), "gone");
	assert.deepEqual(chat.state.sent, []);
	const both = await Promise.all([1, 2].map(() => desk.send(RAMA, { ...second, to: TO, text: "Lo mío" }, never)));
	assert.deepEqual(both.sort(), ["done", "gone"]);
	assert.deepEqual(
		chat.state.sent.map(({ scope, text }) => [scope, text]),
		[["soporte", "Lo mío"]],
	);
	assert.deepEqual(desk.mine(RAMA).drafts, []);
});

it("asks again when it would go somewhere else than the person saw", async () => {
	const { desk, chat, never } = await start();
	const draft = await desk.propose(LECTOR, SOPORTE, "Hola");
	const { to } = desk.mine(RAMA).drafts[0]!;
	// Renamed, or another mailbox answers now: the same draft, another place.
	chat.state.to = "Rama, en #todos";
	assert.equal(await desk.send(RAMA, { ...draft, to, text: "Hola" }, never), "changed");
	assert.deepEqual(chat.state.sent, []);
	const now = desk.mine(RAMA).drafts[0]!;
	assert.equal(now.to, "Rama, en #todos", "the person sees it");
	assert.equal(await desk.send(RAMA, { ...draft, to: now.to, text: "Hola" }, never), "done");
	// A source that stopped sending: nothing goes, and it says so.
	const next = await desk.propose(LECTOR, SOPORTE, "Otra");
	const seen = desk.mine(RAMA).drafts[0]!;
	delete (chat.source as { send?: unknown }).send;
	assert.equal(await desk.send(RAMA, { ...next, to: seen.to, text: "Otra" }, never), "changed");
	assert.deepEqual([desk.mine(RAMA).drafts[0]!.sends, chat.state.sent.length], [false, 1]);
});

it("keeps a draft whose sending failed", async () => {
	const { desk, chat, never } = await start();
	const draft = await desk.propose(LECTOR, SOPORTE, "Hola");
	const send = chat.source.send as unknown as { run: () => Promise<void> };
	send.run = async () => Promise.reject(new Error("no network"));
	await assert.rejects(desk.send(RAMA, { ...draft, to: TO, text: "Hola" }, never), /no network/);
	assert.equal(desk.mine(RAMA).drafts.length, 1);
	send.run = async () => undefined;
	assert.equal(await desk.send(RAMA, { ...draft, to: TO, text: "Hola" }, never), "done");
});

it("lets a captain ask its own reader, and a note cross only by its person", async () => {
	const { desk } = await start({ captain: true });
	const [lead] = desk.shared(CAPTAIN).leads;
	assert.deepEqual(lead!.scopes, ["Norte: #soporte"]);
	assert.equal(desk.shared(CAPTAIN).reader, false, "it reads nothing itself");
	await assert.rejects(desk.read(CAPTAIN, { ...SOPORTE, ...ALL }), Refused);
	assert.equal(desk.led(CAPTAIN, lead!.reader).session, LECTOR);
	assert.throws(() => desk.led(OTRO, lead!.reader), Refused);
	const note = await desk.note(LECTOR, "Preguntan por los turnos");
	const told: string[] = [];
	assert.equal(
		await desk.send(RAMA, { ...note, to: "Principal", text: "Editado" }, async (_to, text) => void told.push(text)),
		"done",
	);
	assert.deepEqual(told, ["Editado"]);
	const alone = await start();
	await assert.rejects(alone.desk.note(LECTOR, "x"), Refused, "a reader of no captain has nobody to tell");
});

it("forgets a session that is gone for good", async () => {
	const { desk, keep } = await start();
	await desk.propose(LECTOR, SOPORTE, "Hola");
	await desk.forget(LECTOR);
	assert.equal(keep.accesses.size + keep.drafts.size, 0);
});
