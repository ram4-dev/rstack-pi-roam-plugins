// Who waits for the person, by the rules of `WAITS`; archiving and muting, told to the phone and heard from it.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it, type TestContext } from "node:test";
import type { RowsAsk } from "../contract.ts";
import { Line } from "../line.ts";
import { proto } from "../vendor/whatsapp-libs.cjs";
import { ANA, BRUNO, GROUP, HISTORY, ME, message, outside } from "./world.ts";

const CARLA = "5491100000003@s.whatsapp.net";
async function linked(t: TestContext) {
	const folder = mkdtempSync(join(tmpdir(), "wa-waits-"));
	const out = outside();
	const key = randomBytes(32);
	const make = () => new Line({ folder, id: "uno", key, changed: () => undefined });
	let line = make();
	await line.start(true);
	await out.scan();
	await out.emit("messaging-history.set", HISTORY());
	await new Promise((resolve) => setTimeout(resolve, 30));
	t.after(async () => {
		await line.stop();
		out.end();
		rmSync(folder, { recursive: true, force: true });
	});
	const rows = (more: Partial<RowsAsk> = {}) =>
		line.copy.rows({ view: "all", words: "", people: [], limit: 50, pins: false, ...more }).rows;
	return {
		out,
		line: () => line,
		rows,
		waits: () => rows({ view: "waits" }).map(({ name }) => name),
		again: async () => {
			await line.stop();
			line = make();
			await line.resume();
			await new Promise((resolve) => setTimeout(resolve, 30));
		},
	};
}
const naming = (text: string, who: string, more: object = {}) =>
	message(GROUP, { extendedTextMessage: { text, contextInfo: { mentionedJid: [ME] } } }, { who, ...more });

it("a person waits until they are read or answered, by words, by a reaction, from anywhere, or put aside", async (t) => {
	const p = await linked(t);
	assert.deepEqual(p.waits(), ["Ana Ríos"], "neither what came already read, nor a group that names nobody");
	assert.equal(p.line().waiting, 1);
	await p.line().send(ANA, "Va", undefined);
	assert.deepEqual(p.waits(), []);
	await p.out.arrive(message(ANA, "¿Y?", { id: "A2" }));
	assert.equal(p.line().waiting, 1);
	await p.out.arrive(message(ANA, "Ya va", { mine: true, id: "DEL-TEL", ago: -1 }));
	assert.deepEqual(p.waits(), [], "answered in the phone");
	await p.out.arrive(message(ANA, "Mandame", { id: "A3", ago: -2 }));
	const by = { remoteJid: ANA, fromMe: true };
	await p.out.emit("messages.reaction", [{ key: { remoteJid: ANA, id: "A3" }, reaction: { text: "👍", key: by } }]);
	assert.deepEqual(p.waits(), []);
	await p.out.arrive(message(ANA, "¿Hoy?", { id: "A4", ago: -3 }));
	p.line().settle(ANA, true);
	assert.deepEqual(p.waits(), []);
	p.line().settle(ANA, false);
	assert.deepEqual(p.waits(), ["Ana Ríos"], "taken back");
	p.line().settle(ANA, true);
	await p.out.arrive(message(ANA, "¿Hola?", { id: "A5", ago: -4 }));
	assert.deepEqual(p.waits(), ["Ana Ríos"], "and again with something new");
	// What was deleted asks for nothing.
	await p.line().send(ANA, "Listo", undefined);
	await p.out.arrive(message(ANA, "Perdón, no era acá", { id: "A6", ago: -9 }));
	await p.out.emit("messages.update", [
		{
			key: { remoteJid: ANA, id: "A6" },
			update: { message: null, messageStubType: proto.WebMessageInfo.StubType.REVOKE },
		},
	]);
	assert.deepEqual(p.waits().includes("Ana Ríos"), p.rows().find(({ id }) => id === ANA)!.waits);
	await p.out.arrive(message(CARLA, "Hace mucho", { id: "V1", pushName: "Carla", ago: 40 * 86_400 }));
	assert.ok(!p.waits().includes("Carla"), "a month later nobody waits any more");
});

it("looked at in Pi or read in the phone, nobody waits until something else comes; and nobody is told", async (t) => {
	const p = await linked(t);
	const inbox = () => p.rows().find(({ id }) => id === ANA)!;
	const chats = () => p.rows({ pins: true }).find(({ id }) => id === ANA)!;
	p.line().settle(ANA, true);
	assert.deepEqual([p.waits(), inbox().unread, chats().unread, p.out.read], [[], 0, 1, []]);
	assert.ok(!p.rows({ view: "unread" }).some(({ id }) => id === ANA));
	assert.ok(p.rows({ view: "unread", pins: true }).some(({ id }) => id === ANA));
	await p.out.arrive(message(ANA, "¿Hola?", { id: "B1", ago: -1 }));
	assert.deepEqual([p.waits(), inbox().unread], [["Ana Ríos"], 2]);
	// Read in the phone; and marked there as not read, or here.
	await p.out.emit("chats.update", [{ id: ANA, unreadCount: 0 }]);
	assert.deepEqual([p.waits(), inbox().unread], [[], 0]);
	await p.out.emit("chats.update", [{ id: ANA, unreadCount: -1 }]);
	assert.deepEqual(p.waits(), ["Ana Ríos"]);
	p.line().settle(ANA, true);
	assert.deepEqual(p.waits(), []);
	p.line().settle(ANA, false);
	assert.deepEqual(p.waits(), ["Ana Ríos"]);
	await p.again();
	assert.deepEqual([p.waits(), p.line().waiting], [["Ana Ríos"], 1]);
	// Of a group, the same.
	await p.out.arrive(naming("@Nadie ¿venís?", BRUNO, { id: "G4" }));
	assert.ok(p.waits().includes("Asado del sábado"));
	p.line().settle(GROUP, true);
	assert.ok(!p.waits().includes("Asado del sábado"));
	await p.out.arrive(message(GROUP, "Dale", { who: ANA, id: "G5", ago: -5 }));
	assert.ok(!p.waits().includes("Asado del sábado"), "somebody else talks: nobody names the person again");
	assert.deepEqual(p.out.read, []);
});

it("a group waits only if it names the person, and doesn't go up with each message", async (t) => {
	const p = await linked(t);
	const group = () => p.rows().find(({ id }) => id === GROUP)!;
	assert.deepEqual([group().waits, group().muted], [false, true]);
	const { since } = group();
	assert.ok(since > 0 && group().stands === since);
	await p.out.arrive(message(GROUP, "Yo llevo el pan", { who: ANA, id: "G3" }));
	assert.deepEqual([group().stands, group().unread], [since, 3], "where the first one not read put it");
	assert.ok(group().at > since);
	await p.out.arrive(naming("@Nadie ¿venís?", BRUNO, { id: "G4" }), message(GROUP, "Dale", { who: ANA, id: "G5" }));
	assert.deepEqual(
		[group().waits, group().text, group().who],
		[true, "@Nadie ¿venís?", "Bruno"],
		"though it is muted",
	);
	assert.ok(group().stands > since);
	await p.line().send(GROUP, "Voy", undefined);
	assert.deepEqual([group().waits, group().since], [false, 0]);
	// To answer something of theirs is to name them.
	const quoted = { stanzaId: "MIO1", participant: ME, quotedMessage: { conversation: "Voy" } };
	await p.out.arrive(
		message(
			GROUP,
			{ extendedTextMessage: { text: "¡Genial!", contextInfo: quoted } },
			{ who: BRUNO, id: "G6", ago: -2 },
		),
	);
	assert.equal(group().waits, true);
	await p.out.emit("messages.update", [
		{
			key: { remoteJid: GROUP, id: "G6" },
			update: { message: null, messageStubType: proto.WebMessageInfo.StubType.REVOKE },
		},
	]);
	assert.equal(group().waits, false, "taken back by who wrote it");
	await p.out.arrive(
		message(
			GROUP,
			{ extendedTextMessage: { text: "@Bruno", contextInfo: { mentionedJid: [BRUNO] } } },
			{ who: ANA, id: "G7" },
		),
	);
	assert.equal(group().waits, false, "somebody else");
});

it("archives and mutes in the phone first, and hears it from there", async (t) => {
	const p = await linked(t);
	const ana = () => p.line().copy.row(ANA)!;
	await p.line().archive(ANA, true);
	const [{ chat, what }] = p.out.changed as [(typeof p.out.changed)[number]];
	assert.deepEqual(
		[chat, what.archive, (what.lastMessages as { key: { id: string } }[])[0]!.key.id],
		[ANA, true, "ANA1"],
	);
	assert.deepEqual([ana().archived, ana().waits, p.line().waiting], [true, false, 0]);
	await p.line().archive(ANA, false);
	await p.line().mute(ANA, -1);
	assert.deepEqual([p.out.changed.at(-1)!.what, ana().muted, ana().waits], [{ mute: -1 }, true, false]);
	await p.line().mute(ANA, 0);
	assert.deepEqual([p.out.changed.at(-1)!.what, ana().muted, ana().waits], [{ mute: null }, false, true]);
	// If WhatsApp doesn't take it, it isn't so here either.
	p.out.state.fails = async () => Promise.reject(new Error("no"));
	await assert.rejects(p.line().archive(ANA, true), { trouble: "network" });
	await assert.rejects(p.line().mute(ANA, -1), { trouble: "network" });
	assert.deepEqual([ana().archived, ana().muted], [false, false]);
	p.out.state.fails = undefined;
	// From the phone.
	await p.out.emit("chats.update", [{ id: ANA, archived: true }]);
	await p.out.emit("chats.update", [{ id: ANA, muteEndTime: Math.floor(Date.now() / 1_000) + 3_600 }]);
	assert.deepEqual([ana().archived, ana().muted], [true, true]);
	await p.out.emit("chats.update", [{ id: ANA, archived: false, muteEndTime: null }]);
	assert.deepEqual([ana().archived, ana().muted], [false, false]);
	await p.out.close(408);
	await assert.rejects(p.line().archive(ANA, true), { trouble: "network" });
});

it("finds a row by who, by words, and keeps all of it through a restart", async (t) => {
	const p = await linked(t);
	await p.out.arrive(naming("@Nadie ¿venís?", BRUNO, { id: "G4" }));
	const before = p.rows();
	await p.again();
	assert.deepEqual(p.rows(), before);
	assert.deepEqual(
		p.rows({ people: ["+5491100000001"] }).map(({ name }) => name),
		["Ana Ríos"],
	);
	assert.deepEqual(
		p.rows({ words: "asado" }).map(({ name }) => name),
		["Asado del sábado"],
	);
	assert.deepEqual(
		p.rows({ view: "archived" }).map(({ name }) => name),
		["Bruno"],
	);
	assert.equal(p.line().copy.row("5490000000009@s.whatsapp.net"), undefined);
	// Known at first by the other number: put aside stays so when the two become one.
	await p.out.arrive(message("888@lid", "Hola", { id: "C1", pushName: "Carla" }));
	p.line().settle("888@lid", true);
	await p.out.emit("lid-mapping.update", { lid: "888@lid", pn: CARLA });
	const carla = p.line().copy.row(CARLA)!;
	assert.deepEqual([carla.waits, carla.unread, carla.since > 0], [false, 1, true]);
});

it("gives the Inbox each message not read since then, one by one, with no number, card or quote in it", async (t) => {
	const p = await linked(t);
	const from = Date.now() - 1_000;
	const fresh = (since = from) => p.line().copy.unreadSince(since);
	const one = (chat: string, id: string) => p.line().copy.unreadOne(chat, id);
	assert.deepEqual(fresh(), [], "nothing of before");
	const CLUB = "120363000000000009@g.us";
	const named = { contextInfo: { mentionedJid: [ME] } };
	await p.out.arrive(message(ANA, "¿Venís?", { id: "F1", ago: -1 }));
	await p.out.arrive(message(CARLA, "Hola", { id: "F2", ago: -2 }));
	await p.out.arrive(
		message(
			CLUB,
			{ extendedTextMessage: { text: `@${ME.split("@")[0]} y @${BRUNO.split("@")[0]}, ¿van?`, ...named } },
			{ who: ANA, id: "F3", ago: -3 },
		),
	);
	const vcard = "BEGIN:VCARD\nTEL:+54 9 11 5555-0101\nEND:VCARD";
	await p.out.arrive(message(CARLA, { contactMessage: { displayName: "Juan", vcard } }, { id: "F4", ago: -4 }));
	// Muted, and archived: neither is given.
	await p.out.arrive(message(GROUP, "¿Quién va?", { who: ANA, id: "F5", ago: -5 }));
	await p.out.arrive(message(BRUNO, "¿Estás?", { id: "F6", ago: -6 }));
	assert.deepEqual(
		fresh().map(({ message, older }) => [message, older]),
		// One from before isn't read in the last one's either.
		[
			["F4", false],
			["F3", false],
			["F2", false],
			["F1", true],
		],
	);
	const said = (chat: string, id: string) => {
		const { from, text, near, group } = one(chat, id)!;
		return [from, text, near, group];
	};
	assert.deepEqual(said(CARLA, "F4"), ["", "", "Hola", false]);
	assert.deepEqual(said(CLUB, "F3"), ["Ana Ríos", "@you y @somebody, ¿van?", "", true]);
	assert.deepEqual([one(GROUP, "F5"), one(BRUNO, "F6"), one(ANA, "F2")], [undefined, undefined, undefined]);
	p.line().settle(ANA, true);
	assert.deepEqual([one(ANA, "F1"), fresh().some(({ message }) => message === "F1")], [undefined, false], "put aside");
	await p.line().mute(CARLA, Date.now() + 3_600_000);
	assert.equal(one(CARLA, "F2"), undefined, "muted");
	assert.deepEqual(
		fresh().map(({ message }) => message),
		["F3"],
	);
});

it("tells the Inbox what was said just before, the person's own too, and never leaves one out for its number", async (t) => {
	const p = await linked(t);
	const from = Date.now() - 1_000;
	await p.out.arrive(message(ANA, "¿Me pasás la clave?", { mine: true, id: "MIA", ago: -1 }));
	await p.out.arrive(message(ANA, "girasoles", { id: "G1", ago: -2 }));
	assert.match(p.line().copy.unreadOne(ANA, "G1")!.near, /clave/);
	// What it answers, however old, and what was said right after.
	const quoted = {
		extendedTextMessage: {
			text: "es de color azul",
			contextInfo: { stanzaId: "VIEJO", participant: BRUNO, quotedMessage: { conversation: "¿cuál era la clave?" } },
		},
	};
	await p.out.arrive(message(CARLA, quoted, { id: "Q1", ago: -2 }));
	await p.out.arrive(message(CARLA, "eso era lo del candado", { id: "Q2", ago: -3 }));
	const { near } = p.line().copy.unreadOne(CARLA, "Q1")!;
	assert.match(near, /cuál era la clave/);
	assert.match(near, /candado/);
	// Whom the person has as a contact.
	assert.deepEqual([p.line().copy.saved(ANA), p.line().copy.saved("5491199999999@s.whatsapp.net")], [true, false]);
	const CLUB = "120363000000000009@g.us";
	for (let n = 0; n < 260; n += 1)
		await p.out.arrive(message(CLUB, `ruido ${n}`, { who: BRUNO, id: `R${n}`, ago: -3 }));
	const all = p.line().copy.unreadSince(from);
	assert.deepEqual([all.length, all.at(-1)!.message], [263, "G1"]);
});

it("a message is the same when its chat comes to be called by its phone", async (t) => {
	const p = await linked(t);
	const [LID, PN] = ["888@lid", "5491100000088@s.whatsapp.net"];
	const from = Date.now() - 1_000;
	await p.out.arrive(message(LID, "te escribo por la obra", { id: "UNICO", ago: -1 }));
	const before = p.line().copy.unreadSince(from);
	await p.out.emit("lid-mapping.update", { lid: LID, pn: PN });
	const after = p.line().copy.unreadSince(from);
	assert.deepEqual(
		[before, after].map((all) => all.map(({ message }) => message)),
		[["UNICO"], ["UNICO"]],
	);
	assert.deepEqual([before[0]!.conversation, after[0]!.conversation], [LID, PN]);
	// Asked for by the name it had.
	assert.equal(p.line().copy.unreadOne(LID, "UNICO")?.conversation, PN);
});
