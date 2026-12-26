// A collie's chat with its owner on a real server: who may do what in it, that what a person says reaches the collie once
// and by their name, whatever fails in between, and what is kept of it all.
import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, Workspace, withTicks } from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { person } from "@earendil-works/pi-roam/v1/testing";
import { deliver, mayWrite } from "../you-post.ts";
import { MOST_PIECES, MOST_TALK } from "../you-store.ts";
import { type Aboard, asServer, captain, close, one, owner, restart, start, t } from "./world.ts";
import {
	answer,
	asAgents,
	asCode,
	asPerson,
	clearCopy,
	heard,
	inStore,
	openYou,
	pieceOf,
	pieces,
	say,
	show,
	talk,
	talkWhen,
} from "./you-world.ts";

const DECISION = { id: "cobro", kind: "decision", title: "¿Publico el cobro?", actions: ["Publicar", "Todavía no"] };
const JOB = { id: "agenda", kind: "job", title: "Agenda nueva", stage: "doing" };

const shut = async () => {
	try {
		await close();
	} finally {
		await clearCopy();
	}
};
const allSent = (what: string, who?: Aboard) => talkWhen((all) => all.every(({ sent }) => sent), what, who);

/** Archives the collie's own session, so that nothing reaches it, or brings it back; once that shows. */
const archive = (archived: boolean, { home, captain }: Aboard = one) =>
	asServer(async (ctx) => {
		const place = await ctx.get(Workspace, { workspace: home });
		await withTicks(place, "move")!.archiveWorkspace({ workspace: captain, archived }, ctx);
		while ((await mayWrite(captain, owner.person, ctx)) === archived)
			await new Promise((resolve) => setTimeout(resolve, 20));
	});

describe("the owner's chat", () => {
	// One server: each case has pieces of its own, or a collie of its own.
	before(openYou);
	after(shut);

	it("is shown to by its collie alone, and answered by its people alone", async () => {
		const sheep = await start(one);
		await show(DECISION);
		const acts = {
			show: (you, ctx) => you.show({ piece: JOB }, ctx),
			drop: (you, ctx) => you.drop({ id: "cobro" }, ctx),
			settle: (you, ctx) => you.settle({ said: [], text: "x" }, ctx),
		} satisfies Record<string, Parameters<typeof asPerson>[0]>;
		const { rev } = await pieceOf("cobro");
		const says = {
			answer: (you, ctx) => you.answer({ id: "cobro", rev, choice: "Publicar", requestId: "agent" }, ctx),
			say: (you, ctx) => you.say({ text: "Dale.", requestId: "agent" }, ctx),
			later: (you, ctx) => you.later({ id: "cobro", later: true }, ctx),
			seen: (you, ctx) => you.seen({ id: "cobro", rev }, ctx),
		} satisfies Record<string, Parameters<typeof asPerson>[0]>;
		for (const [name, act] of Object.entries(acts)) {
			await assert.rejects(asAgents(act, sheep), /only the collie/, `a sheep can't ${name}`);
			await assert.rejects(asPerson(act), /only the collie/, `a person can't ${name}`);
			await assert.rejects(asCode(act), `the server's code can't ${name}`);
		}
		for (const [name, act] of Object.entries(says)) {
			await assert.rejects(asAgents(act), /only a person/, `the collie can't ${name}`);
			await assert.rejects(asAgents(act, sheep), /only a person/, `a sheep can't ${name}`);
			await assert.rejects(asCode(act), `the server's code can't ${name}`);
		}
		// Who only reads the logbook reads the chat, and writes nothing there.
		const reader = await person(t, { name: "Lee", in: [one.home], role: "viewer" }, context);
		for (const [name, act] of Object.entries(says))
			await assert.rejects(asPerson(act, { person: reader }), /may not write/, `a reader can't ${name}`);
		const read = await asPerson((you, ctx) => you.pastPieces({}, ctx), { person: reader });
		assert.deepEqual(
			read.rows.map(({ piece, answer, seen, later }) => [piece.id, answer, seen, later]),
			[["cobro", null, false, false]],
		);
		assert.equal((await asAgents((you, ctx) => you.pastPieces({}, ctx), sheep)).rows.length, 1);
		const stranger = await person(t, { name: "Nadie" }, context);
		await assert.rejects(asPerson((you, ctx) => you.pastPieces({}, ctx), { person: stranger }));
		// Another collie, by its own logbook or by this one's.
		const other = await captain("Two");
		await assert.rejects(asAgents(acts.show, other.captain), "another collie shows nothing here");
		assert.deepEqual([await pieces(other), await talk(), (await pieces()).length], [[], [], 1]);
	});

	it("brings an answer to the collie once, as that person's message, and holds it", async () => {
		const who = await captain("Answers");
		const ana = await person(t, { name: 'Ana "la <jefa>"', in: [who.home], role: "participant" }, context);
		await show({ ...DECISION, title: '¿Va <b>"ya"</b>?' }, who);
		const { rev } = await pieceOf("cobro", who);
		const given = { id: "cobro", rev, choice: "Publicar", requestId: "r1" };
		// The same click twice at once, and once more after.
		const twice = [1, 2].map(() => asPerson((you, ctx) => you.answer(given, ctx), { person: ana, who }));
		assert.deepEqual(await Promise.all(twice), [{ kind: "taken" }, { kind: "taken" }]);
		await allSent("the answer sent", who);
		assert.deepEqual(await asPerson((you, ctx) => you.answer(given, ctx), { person: ana, who }), { kind: "taken" });
		// Somebody else, later: what was answered, and nothing sent.
		const late = await answer("cobro", "Todavía no", "r2", who);
		assert.ok(late.kind === "already");
		assert.deepEqual([late.answer.what, late.answer.person, late.answer.name], ["Publicar", ana.person, ana.name]);

		const [entry, ...more] = await heard(1, who);
		assert.equal(more.length, 0);
		assert.deepEqual(entry!.author, { kind: "person", person: ana.person, name: ana.name });
		const [said] = await talk(who);
		const { id, how, piece, title, text } = said!;
		assert.deepEqual(entry!.data, { id, how, piece, title, text });
		assert.deepEqual([how, piece, text], ["answer", "cobro", "Publicar"]);
		const quoted = "&lt;b&gt;&quot;ya&quot;&lt;/b&gt;";
		const block = `<owner-answer piece="cobro" title="¿Va ${quoted}?">Publicar</owner-answer>`;
		assert.ok(entry!.read.includes(JSON.stringify(block).slice(1, -1)), entry!.read);

		const now = await pieceOf("cobro", who);
		assert.deepEqual([now.answer?.what, now.seen, now.later], ["Publicar", true, false]);
	});

	it("takes only an answer the piece has, to the piece they had in front of them", async () => {
		const who = await captain("Choices");
		await show(DECISION, who);
		await show(JOB, who);
		await assert.rejects(answer("cobro", "Borrar todo", "r1", who), /none of the answers/);
		await assert.rejects(answer("agenda", "doing", "r2", who), /none of the answers/);
		const before = await pieceOf("cobro", who);
		await show({ ...DECISION, text: "Ahora cuesta el doble." }, who);
		const old = { id: "cobro", rev: before.rev, choice: "Publicar", requestId: "r3" };
		assert.deepEqual(await asPerson((you, ctx) => you.answer(old, ctx), { who }), { kind: "changed" });
		const gone = { ...old, id: "nada" };
		await assert.rejects(
			asPerson((you, ctx) => you.answer(gone, ctx), { who }),
			/no piece "nada"/,
		);
		await assert.rejects(say("Hola", "r4", "nada", who), /no piece "nada"/);
		assert.deepEqual(await talk(who), []);
		await show(
			{
				id: "logo",
				kind: "choice",
				title: "¿Qué logo?",
				files: [
					{ path: "a", label: "Pique" },
					{ path: "b", label: "Cancha" },
				],
			},
			who,
		);
		assert.deepEqual(await answer("logo", "Cancha", "r5", who), { kind: "taken" });
	});

	it("brings what they write, about a piece or none, and takes what the collie answers it", async () => {
		const who = await captain("Words");
		await show(JOB, who);
		await say("Más grande el botón.", "r1", "agenda", who);
		await say("Más grande el botón.", "r1", "agenda", who);
		await say("Buen día.\n¿Cómo va?", "r2", undefined, who);
		await allSent("both sent", who);
		const all = await heard(2, who);
		assert.deepEqual(
			all.map(({ data }) => [data.piece, data.title, data.text]),
			[
				["agenda", "Agenda nueva", "Más grande el botón."],
				["chat", "", "Buen día.\n¿Cómo va?"],
			],
		);
		assert.match(all[0]!.read, /<owner-message piece=\\"agenda\\" title=\\"Agenda nueva\\">Más grande el botón\.</);
		assert.match(all[1]!.read, /<owner-message>Buen día\.\\n¿Cómo va\?</);
		const reply = (about: string, text: string) => show({ id: "r", kind: "text", text, about }, who);
		await reply("agenda", "Va. Lo agrando.");
		await reply("agenda", "Listo.");
		await reply("chat", "Todo bien.");
		await assert.rejects(reply("cobro", "¿?"), /wrote nothing about "cobro"/);
		const [general, button] = await talk(who);
		assert.deepEqual([general?.reply?.piece.text, button?.reply?.piece.text], ["Todo bien.", "Listo."]);
		// An answer is no piece.
		assert.deepEqual(
			(await pieces(who)).map(({ piece }) => piece.id),
			["agenda"],
		);
	});

	it("refuses the model what doesn't fit, saying all that is wrong", async () => {
		const bad = {
			id: "x",
			kind: "decision",
			title: "Mirá /home/ana/a.png",
			actions: ["Sí"],
			url: "http://a.example",
		};
		await assert.rejects(show(bad), (error: Error) => {
			assert.match(
				error.message,
				/Not shown\..*\nurl: a decision has none\ntitle: no addresses.*\nactions: 2 to 3, not 1/,
			);
			return true;
		});
	});

	it("changes a piece in its place, and opens again only another question", async () => {
		const who = await captain("Again");
		await show(DECISION, who);
		const first = await pieceOf("cobro", who);
		await asPerson((you, ctx) => you.later({ id: "cobro", later: true }, ctx), { who });
		await asPerson((you, ctx) => you.seen({ id: "cobro", rev: first.rev }, ctx), { who });
		// The same once more is no news.
		await show(DECISION, who);
		assert.deepEqual(await pieceOf("cobro", who), { ...first, later: true, seen: true });
		await show({ ...DECISION, text: "Probé 3 pagos." }, who);
		const told = await pieceOf("cobro", who);
		assert.deepEqual([told.bornAt, told.later, told.seen], [first.bornAt, true, false]);
		assert.ok(told.rev > first.rev);
		// Seen as it was, not as it is.
		await asPerson((you, ctx) => you.seen({ id: "cobro", rev: first.rev }, ctx), { who });
		assert.equal((await pieceOf("cobro", who)).seen, false);

		await answer("cobro", "Publicar", "r1", who);
		const { answer: held } = await show({ ...DECISION, text: "Probé 5 pagos." }, who);
		assert.equal(held?.what, "Publicar");
		assert.equal((await pieceOf("cobro", who)).answer?.what, "Publicar");
		assert.deepEqual(await show({ ...DECISION, title: "¿Lo saco?" }, who), { answer: null });
		assert.equal((await pieceOf("cobro", who)).answer, null);
		assert.deepEqual(await answer("cobro", "Todavía no", "r2", who), { kind: "taken" });
		await asAgents((you, ctx) => you.drop({ id: "cobro" }, ctx), undefined, who);
		assert.deepEqual(await pieces(who), []);
		assert.equal((await talk(who)).length, 2, "what they said stays");
	});

	it("takes a run's last words for what it showed no answer to, and only then", async () => {
		const who = await captain("Net");
		const { logbook } = who;
		// Straight into the store, so that the collie hears nothing and answers nothing by itself.
		await show(JOB, who);
		await show(DECISION, who);
		await archive(true, who);
		const told = { logbook, captain: who.captain, person: owner.person, name: owner.name };
		const replies = () =>
			inStore(async (store, ctx) => {
				const { rows } = await store.pastTalk({ logbook, past: {} }, ctx);
				return Object.fromEntries(rows.map(({ text, reply }) => [text, reply?.piece.text ?? null]));
			});
		await inStore(async (store, ctx) => {
			for (const [text, id] of [
				["Una", "agenda"],
				["Otra", "agenda"],
				["¿Y?", undefined],
				["Dale", "cobro"],
			] as const)
				await store.say({ ...told, text, requestId: text, ...(id === undefined ? {} : { id }) }, ctx);
			const said = (await store.pastTalk({ logbook, past: {} }, ctx)).rows.map(({ id }) => id);
			// What became of the piece was its answer.
			const piece = { ...DECISION, kind: "decision" as const, title: "¿Lo publico hoy?" };
			await store.show({ logbook, piece }, ctx);
			await store.settle({ logbook, said: said.slice(0, 2), text: "a".repeat(700) }, ctx);
			await store.settle({ logbook, said, text: "Va." }, ctx);
		});
		assert.deepEqual(await replies(), { Una: null, Otra: "Va.", "¿Y?": `${"a".repeat(599)}…`, Dale: null });
	});

	it("is read backwards in pages, and searched whatever the case and the accents", async () => {
		const who = await captain("Past");
		for (let at = 0; at < 70; at++)
			await inStore((store, ctx) =>
				store.show(
					{
						logbook: who.logbook,
						piece: { id: `p${at}`, kind: "text", text: at === 5 ? "Canción ÚNICA" : "Otra" },
					},
					ctx,
				),
			);
		assert.equal((await pieces(who)).length, 50);
		const past = (args: { before?: string; words?: string }) =>
			asPerson((you, ctx) => you.pastPieces(args, ctx), { who });
		const first = await past({});
		const second = await past({ before: first.before! });
		const third = await past({ before: second.before! });
		assert.deepEqual(
			[first.rows.length, second.rows.length, third.rows.length, third.before],
			[30, 30, 10, undefined],
		);
		const ids = [first, second, third].flatMap(({ rows }) => rows.map(({ piece }) => piece.id));
		assert.deepEqual(
			ids,
			Array.from({ length: 70 }, (_, at) => `p${69 - at}`),
		);
		assert.deepEqual(
			(await past({ words: "unica cancion" })).rows.map(({ piece }) => piece.id),
			["p5"],
		);
		assert.deepEqual((await past({ words: "unica triste" })).rows, []);
		assert.equal((await past({ words: "otra" })).rows.length, 30);

		await show(JOB, who);
		await say("Achicá el título", "r1", "agenda", who);
		await say("Buen día", "r2", undefined, who);
		await allSent("both sent", who);
		await show({ id: "r", kind: "text", text: "Más chico, listo.", about: "agenda" }, who);
		const search = async (words: string) =>
			(await asPerson((you, ctx) => you.pastTalk({ words }, ctx), { who })).rows.map(({ text }) => text);
		assert.deepEqual(await search("TITULO achica"), ["Achicá el título"]);
		assert.deepEqual(await search("mas chico"), ["Achicá el título"]);
		assert.deepEqual(await search("dia"), ["Buen día"]);
		assert.deepEqual(await search("tarde"), []);
	});

	it("keeps so many pieces, and lets go of the oldest its owner is done with, never one that waits", async () => {
		const who = await captain("Full");
		const { logbook } = who;
		const put = (id: string, asks: boolean) =>
			inStore((store, ctx) => {
				const own = asks
					? { kind: "decision" as const, title: "¿?", actions: ["Sí", "No"] }
					: { kind: "text" as const, text: "a" };
				return store.show({ logbook, piece: { id, ...own } }, ctx);
			});
		const kept = async () => {
			const ids: string[] = [];
			for (let before: string | undefined; ; ) {
				const page = await asPerson((you, ctx) => you.pastPieces(before === undefined ? {} : { before }, ctx), {
					who,
				});
				ids.push(...page.rows.map(({ piece }) => piece.id));
				before = page.before;
				if (before === undefined) return new Set(ids);
			}
		};
		await put("waits", true);
		await put("old", false);
		await put("seen", false);
		const { rev } = await pieceOf("seen", who);
		await asPerson((you, ctx) => you.seen({ id: "seen", rev }, ctx), { who });
		for (let at = 3; at < MOST_PIECES; at++) await put(`p${at}`, at < MOST_PIECES - 1);
		assert.equal((await kept()).size, MOST_PIECES);
		await put("one more", true);
		let now = await kept();
		assert.deepEqual([now.size, now.has("seen"), now.has("old"), now.has("waits")], [MOST_PIECES, false, true, true]);
		await put("and another", true);
		now = await kept();
		assert.deepEqual([now.size, now.has("old"), now.has(`p${MOST_PIECES - 1}`)], [MOST_PIECES, false, true]);
		await put("and the last", true);
		await assert.rejects(put("too many", true), /500 wait already/);
		// One of those there is still changes.
		await put("waits", false);
		assert.equal((await kept()).size, MOST_PIECES);
	});
});

describe("what a person says", () => {
	beforeEach(openYou);
	afterEach(shut);

	it("is kept while it can't be sent, over a restart too, and then goes once and in its order", async () => {
		await show(DECISION);
		await archive(true);
		const { logbook, captain } = one;
		const told = { logbook, captain, person: owner.person, name: owner.name };
		await inStore(async (store, ctx) => {
			const { rows } = await store.pastPieces({ logbook, past: {} }, ctx);
			const asked = { id: "cobro", rev: rows[0]!.rev, choice: "Publicar", requestId: "r1" };
			assert.deepEqual(await store.answer({ ...told, ...asked }, ctx), { kind: "taken" });
			await store.say({ ...told, text: "Y avisame.", requestId: "r2" }, ctx);
		});
		const waiting = () =>
			inStore(async (store, ctx) => (await store.pastTalk({ logbook, past: {} }, ctx)).rows.map(({ sent }) => sent));
		assert.deepEqual(await waiting(), [false, false]);
		await restart();
		assert.deepEqual(await waiting(), [false, false]);
		await archive(false);
		await allSent("all sent after the restart");
		await restart();
		// Cut off after one was sent and before that was written down, it is sent again: the collie has it once.
		const [last] = await allSent("all sent still");
		await asServer((ctx) => deliver(captain, last!, ctx));
		assert.deepEqual(
			(await heard(2)).map(({ data }) => data.text),
			["Publicar", "Y avisame."],
		);
	});

	it("is let go of from the oldest answered, and goes with the logbook", async () => {
		const { logbook, captain, home } = one;
		await show(JOB);
		await say("Primero", "first");
		await say("Segundo", "second");
		await allSent("both sent");
		await show({ id: "r", kind: "text", text: "Va.", about: "chat" });
		await archive(true);
		const told = { logbook, captain, person: owner.person, name: owner.name };
		const texts = () =>
			inStore(async (store, ctx) => {
				const all: string[] = [];
				for (let before: string | undefined; ; ) {
					const page = await store.pastTalk({ logbook, past: before === undefined ? {} : { before } }, ctx);
					all.push(...page.rows.map(({ text }) => text));
					before = page.before;
					if (before === undefined) return all;
				}
			});
		await inStore(async (store, ctx) => {
			for (let at = 2; at < MOST_TALK; at++) await store.say({ ...told, text: `n${at}`, requestId: `n${at}` }, ctx);
		});
		assert.equal((await texts()).length, MOST_TALK);
		const more = (text: string) => inStore((store, ctx) => store.say({ ...told, text, requestId: text }, ctx));
		await more("uno más");
		let now = await texts();
		assert.deepEqual([now.length, now.includes("Segundo"), now.includes("Primero")], [MOST_TALK, false, true]);
		await more("y otro");
		now = await texts();
		assert.deepEqual([now.length, now.includes("Primero"), now.includes("n2")], [MOST_TALK, false, true]);
		// All that is left has not reached the collie.
		await assert.rejects(more("de más"), /1000 wait already/);

		await asServer(async (ctx) => {
			const pi = await (await ctx.get(Things, {})).pi({}, ctx);
			await withTicks(await ctx.get(Workspace, { workspace: pi }), "move")!.removeWorkspace(
				{ workspace: home },
				ctx,
			);
		});
		const left = async () => {
			const rows = await inStore((store, ctx) => store.pastPieces({ logbook, past: {} }, ctx));
			return rows.rows.length + (await texts()).length;
		};
		for (let tries = 0; (await left()) > 0; tries++) {
			assert.ok(tries < 300, "the rows go with the logbook");
			await new Promise((resolve) => setTimeout(resolve, 100));
		}
		// What comes late finds it gone, and leaves nothing.
		await assert.rejects(more("tarde"), /this collie is gone/);
		const piece = { id: "x", kind: "text" as const, text: "a" };
		await assert.rejects(
			inStore((store, ctx) => store.show({ logbook, piece }, ctx)),
			/this collie is gone/,
		);
		assert.equal(await left(), 0);
	});
});
