// The collie at work with its owner's chat, on a real server and a scripted model: what `show` does and says back, who
// has it, and the safety net for a run that was told something and showed nothing.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, withTicks } from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { callAnswer, ids, ROOT_CONVERSATION, testModelProvider } from "@earendil-works/pi-roam/v1/testing";
import { DESCRIPTION, showTool } from "../you-tool.ts";
import { type Aboard, as, asServer, captain, close, owner, t } from "./world.ts";
import { answer, clearCopy, openYou, pieces, say, talkWhen } from "./you-world.ts";

const DECISION = { id: "cobro", kind: "decision", title: "¿Publico el cobro?", actions: ["Publicar", "Todavía no"] };
const replied = (count: number, who: Aboard) =>
	talkWhen((all) => all.filter(({ reply }) => reply !== null).length === count, "the collie's reply", who);

/** The final answers of a session, once it gave `count` and rests. */
async function answers(session: Aboard["captain"], count: number): Promise<string[]> {
	for (let tries = 0; tries < 300; tries++) {
		const now = await asServer(async (ctx) =>
			(await ctx.get(SessionControl, { session })).answer({ entries: 100 }, ctx),
		);
		if (now.state === "idle" && now.answers.length >= count) return now.answers.map(({ text }) => text);
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	throw new Error(`no ${count} answers`);
}

it("costs little: it is sent with every request", () => {
	const { description, parameters } = showTool(() => undefined);
	assert.equal(description, DESCRIPTION);
	// Some 570 tokens as o200k counts them; the most it may take is 650.
	const sent = JSON.stringify({ name: "show", description, parameters });
	assert.ok(sent.length < 2_400, `${sent.length} characters`);
});

describe("a collie", () => {
	beforeEach(openYou);
	afterEach(async () => {
		try {
			await close();
		} finally {
			await clearCopy();
		}
	});

	it("shows a piece, is told what doesn't fit, and answers what its owner wrote", async () => {
		const who = await captain("Shows", "Go.", [
			callAnswer("show", { ...DECISION, title: "Mirá /home/ana/cobro.png" }),
			callAnswer("show", DECISION),
			"Shown to them.",
			callAnswer("show", { id: "r", kind: "text", text: "Tres pagos.", about: "cobro" }),
			"Plain words nobody needs.",
			callAnswer("show", { ...DECISION, text: "Probé 3 pagos." }),
			"Done.",
		]);
		assert.deepEqual(await answers(who.captain, 1), ["Shown to them."]);
		const [piece, ...more] = await pieces(who);
		assert.deepEqual([piece?.piece, more], [DECISION, []]);

		await say("¿Cuánto probaste?", "r1", "cobro", who);
		const [first] = await replied(1, who);
		await answers(who.captain, 2);
		assert.equal(first?.reply?.piece.text, "Tres pagos.");
		await answer("cobro", "Publicar", "r2", who);
		await answers(who.captain, 3);
		// The piece it changed is its answer.
		const [taken, asked] = await talkWhen(() => true, "the talk", who);
		assert.deepEqual([taken?.reply, asked?.reply?.piece.text], [null, "Tres pagos."]);
		const now = (await pieces(who))[0]!;
		assert.deepEqual([now.piece.text, now.answer?.what], ["Probé 3 pagos.", "Publicar"]);
	});

	it("has its last words taken for an answer where it showed none, also for what came as it worked", async () => {
		const who = await captain("Forgets", "", [
			callAnswer("bash", { command: "sleep 3" }),
			`**Va.** Lo miro en [la PR](https://a.example/1).\n\n- Uno\n- Dos ${"a".repeat(700)}`,
			"Nothing to say.",
		]);
		await say("¿Cómo va?", "r1", undefined, who);
		await talkWhen(([said]) => said?.sent === true, "it sent", who);
		await say("Y apurate.", "r2", undefined, who);
		await replied(1, who);
		await answers(who.captain, 1);
		const [second, first] = await replied(1, who);
		const text = second?.reply?.piece.text ?? "";
		assert.match(text, /^Va\. Lo miro en la PR\. Uno Dos a+…$/);
		assert.equal(text.length, 600);
		assert.equal(first?.reply, null, "both were about the same");
	});

	it("leaves its owner's chat alone in a run they had no part in", async () => {
		const who = await captain("Alone", "Go.", ["Read the logbook."]);
		await answers(who.captain, 1);
		assert.deepEqual(await talkWhen(() => true, "the talk", who), []);
	});

	it("has `show` for itself: its flock has none", async () => {
		const who = await captain("Leads");
		// A model of the sheep's own: what the collie does with its report is another matter.
		const provider = await asServer(async (ctx) => {
			const pi = await (await ctx.get(Things, {})).pi({}, ctx);
			const script = [callAnswer("show", DECISION), "Tried."];
			return testModelProvider(t, { workspace: pi, by: owner, script, name: "Sheep" }, context);
		});
		const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		const { session } = await as(who, (book, ctx) =>
			book.start({ name: "Sheep", brief: "Show it.", call: "sheep", model }, ctx),
		);
		assert.deepEqual(await answers(session, 1), ["Tried."]);
		const results = await asServer(async (ctx) => {
			const conversation = await ctx.get(AgentConversation, { session, conversation: ROOT_CONVERSATION });
			const { items } = await withTicks(conversation, "read")!.entries({ limit: 100, order: "ascending" }, ctx);
			type Message = { readonly role: string; readonly isError?: boolean; readonly content: unknown };
			const all = (items as unknown as readonly { model?: readonly Message[] }[]).flatMap(
				({ model }) => model ?? [],
			);
			return all.filter(({ role }) => role === "toolResult");
		});
		assert.equal(results.length, 1);
		assert.equal(results[0]!.isError, true, JSON.stringify(results));
		assert.match(JSON.stringify(results[0]!.content), /show/);
		assert.deepEqual(await pieces(who), []);
	});
});
