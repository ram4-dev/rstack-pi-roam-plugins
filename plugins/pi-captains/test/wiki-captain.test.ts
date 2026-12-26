// The captain's pages on a real server: what notes of before become, what a captain and its owner do with them at once,
// what is there after a restart and a compaction, and what the captain's requests carry.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { type Ctx, idOf, type PiRoamPrincipal, ThingsList, until, withTicks } from "@earendil-works/pi-roam/v1";
import { AgentConversation, AgentKind, SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { callAnswer, ROOT_CONVERSATION, within } from "@earendil-works/pi-roam/v1/testing";
import { captainsPlugin } from "../plugin.ts";
import { type CaptainServer, captainServer } from "./captain-server.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const read = (name: string) => readFileSync(new URL(`./memory/${name}.md`, import.meta.url), "utf8");
const NOTES = read("notes");
const TOOLS = "tools.ram4__captains__logbook__";
const code = (text: string) => callAnswer("codemode", { code: text.replaceAll("$.", TOOLS) });

let captain: CaptainServer | undefined;
afterEach(async () => {
	await captain?.close();
	captain = undefined;
});

/** Sends the captain `text` and waits until it answered: its answer. */
async function ask(text: string): Promise<string> {
	const { captain: session, root } = captain!;
	const answers = () =>
		root(async (ctx) => (await ctx.get(SessionControl, { session })).answer({ entries: 100 }, ctx));
	const before = (await answers()).answers.length;
	await root(async (ctx) => {
		const control = await ctx.get(SessionControl, { session });
		const author = { kind: "plugin", plugin: captainsPlugin.name, name: "Test" } as const;
		await control.send({ text, author, requestId: text }, ctx);
	});
	for (let tries = 0; tries < 300; tries++) {
		const now = await answers();
		if (now.state === "idle" && now.answers.length > before) return now.answers.at(-1)!.text;
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	throw new Error(`no answer to "${text}"`);
}

const conversationIn = (ctx: Ctx<PiRoamPrincipal>) =>
	ctx.get(AgentConversation, { session: captain!.captain, conversation: ROOT_CONVERSATION });

/** The sections each request brought, in order: only those that were new or changed then. */
async function sent(): Promise<Record<string, string | null>[]> {
	const { items } = await captain!.root(async (ctx) =>
		withTicks(await conversationIn(ctx), "read")!.entries({ limit: 100, order: "descending" }, ctx),
	);
	return (items as { model?: { role: string; sections?: Record<string, string | null> }[] }[]).flatMap(
		({ model }) => model?.flatMap(({ role, sections }) => (role === "system" && sections ? [sections] : [])) ?? [],
	);
}

/** Makes the captain's conversation begin a new context, all of the earlier one summed up. */
async function compact() {
	await captain!.root(async (ctx) => {
		const { captain: session } = captain!;
		const { list } = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "here" });
		const { rows } = await until(list, (all) => all.rows.length > 0, within("its agent", ctx));
		const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, rows[0]!)! });
		await withTicks(agent, "configure")!.setCompaction(
			{ conversation: ROOT_CONVERSATION, compaction: { keepRecentTokens: 1 } },
			ctx,
		);
	});
	await captain!.root(async (ctx) => withTicks(await conversationIn(ctx), "configure")!.compact({}, ctx));
}

/** Acts as the person who owns this Pi. */
const personal = (fn: Parameters<CaptainServer["edit"]>[0]) => captain!.person(fn);

describe("a captain's pages", () => {
	it("travel as an index, are read by name, and are known after a compaction", async () => {
		captain = await captainServer(ROOT, { mission: "" });
		await captain.lead((held, ctx) => held.write({ file: "notes", text: NOTES }, ctx));
		await captain.lead((held, ctx) => held.write({ file: "crew", text: "Crew rule." }, ctx));
		assert.equal((await captain.bookWhen(() => true, "the notes")).notes, NOTES);
		await ask("Go.");
		const first = (await sent())[0]!;
		assert.match(first.captain_index!, /^<captain_index>\n- general: .*\n- servidor: /);
		assert.match(first.captain_pages_before!, /none/);
		const all = Object.values(first).join("");
		assert.ok(!all.includes("faroctl"), "no page's text comes along");
		assert.ok(!all.includes("Crew rule."));
		// Rules that change come again, and nothing else does.
		await captain.lead((held, ctx) => held.editPage({ page: "rules", append: "New rule." }, ctx));
		await captain.lead((held, ctx) => held.readPages({ pages: ["Pagos", "maquinas"] }, ctx));
		await ask("More.");
		const changed = Object.keys((await sent()).at(-1)!).filter((key) => key.startsWith("captain"));
		assert.deepEqual(changed, ["captain_rules"]);

		await compact();
		await ask("On.");
		const baseline = (await sent()).at(-1);
		assert.match(baseline!.captain_pages_before!, /newest first: pagos, maquinas\./);
		assert.match(baseline!.captain_index!, /- pagos: /);
		// What it reads from then on changes nothing of the prompt.
		const before = (await sent()).length;
		await captain.lead((held, ctx) => held.readPages({ pages: ["gente"] }, ctx));
		await ask("And on.");
		assert.equal((await sent()).length, before);
	});

	it("are looked through, and a change shows where else it was said", async () => {
		captain = await captainServer(ROOT, { mission: "" }, [
			code(
				`await $.write_page({ page: "imprenta", text: "Cada afiche sale 90 pesos.", about: "La imprenta" });` +
					`await $.write_page({ page: "gastos", text: "Del mes.\\n- Afiches: 90 pesos cada uno.", about: "Gastos" });` +
					`const { rev } = (await $.read_pages({ pages: ["imprenta"] })).pages[0];` +
					`const { note } = await $.edit_page({ page: "imprenta", rev, edits: [{ old: "90", new: "120" }] });` +
					`const [found] = await $.find_text({ texts: ["afiche pesos"] });` +
					`await $.write({ file: "crew", text: JSON.stringify({ note, found }) });`,
			),
			"Done.",
		]);
		await ask("Go.");
		const { note, found } = JSON.parse((await captain.bookWhen(() => true, "what it got")).crew);
		assert.match(
			note,
			/Other pages say something of this too[\s\S]*\n- gastos, line 2: - Afiches: 90 pesos cada uno\./,
		);
		assert.deepEqual(
			found.lines.map(({ page, line }: { page: string; line: number }) => [page, line]),
			[
				["imprenta", 1],
				["gastos", 2],
			],
		);
		// Looking is not reading: the pages in use are those it read or wrote.
		const wiki = await captain.edit(async (held, ctx) => until(held.wiki, () => true, ctx));
		assert.deepEqual(wiki.used, ["imprenta", "gastos"]);
	});

	it("are not written over: the script fails with what the owner wrote meanwhile", async () => {
		captain = await captainServer(ROOT, { mission: "" }, [
			code(
				`await $.write_page({ page: "Servidor", text: "Puerto 1.\\nVersión 1.\\n", about: "El servidor", when: "se instala" });` +
					`const { pages: [page], missing } = await $.read_pages({ pages: ["SERVIDOR", "nada"] });` +
					`await $.write({ file: "crew", text: JSON.stringify({ page, missing }) });`,
			),
			"Made.",
			code(`await $.edit_page({ page: "servidor", rev: 1, edits: [{ old: "Versión 1.", new: "Versión 2." }] });`),
			code(
				`let said; try { await $.write_page({ page: "servidor", rev: 1, text: "Todo mío." }) } catch (e) { said = e.message }` +
					`const rev = Number(/rev: (\\d+)/.exec(said)[1]);` +
					`await $.edit_page({ page: "servidor", rev, edits: [{ old: "Versión 1.", new: "Versión 2." }] });` +
					`await $.edit_page({ page: "rules", append: said });`,
			),
			"Done.",
		]);
		await ask("Go.");
		const { page, missing } = JSON.parse((await captain.bookWhen(() => true, "what it read")).crew);
		assert.deepEqual(
			[page.text, page.when, page.by, missing],
			["Puerto 1.\nVersión 1.\n", "se instala", "you", ["nada"]],
		);
		await captain.edit(async (held, ctx) => {
			const { pages } = await held.readPages({ pages: ["servidor"] }, ctx);
			assert.equal(pages[0]!.rev, 1);
			const edits = [{ old: "Puerto 1.", new: "Puerto 9." }];
			const saved = await held.editPage({ page: "servidor", rev: 1, edits }, ctx);
			assert.equal(saved.kind, "saved");
		});
		await ask("On.");
		const { notes, rules } = await captain.bookWhen(() => true, "the notes");
		assert.equal(notes, "## servidor\nPuerto 9.\nVersión 2.\n");
		assert.match(rules, /Not saved: "servidor" is not as you read it[\s\S]*Puerto 9\./);
		const versions = await captain.edit((held, ctx) => held.pageHistory({ key: "1" }, ctx));
		assert.deepEqual(
			versions.map(({ by, act }) => `${act} ${by.kind}`),
			["changed captain", "changed server", "made captain"],
		);
	});

	it("last over a restart, come back from the history, and are the captain's alone to write", async () => {
		captain = await captainServer(ROOT, { mission: "One." }, ["ok"]);
		await captain.lead((held, ctx) => held.write({ file: "rules", text: "First." }, ctx));
		await captain.lead((held, ctx) => held.write({ file: "rules", text: "Second." }, ctx));
		await captain.lead((held, ctx) => held.putPage({ page: "a", text: "A.", source: "x/y#1" }, ctx));
		const { rev } = (await captain.lead((held, ctx) => held.readPages({ pages: ["a"] }, ctx))).pages[0]!;
		await captain.lead((held, ctx) => held.dropPage({ page: "a", rev }, ctx));
		assert.equal((await captain.bookWhen(() => true, "the notes")).notes, "");
		const { session } = await captain.lead((held, ctx) => held.start({ name: "C", brief: "Go.", call: "1" }, ctx));
		await assert.rejects(
			captain.lead((held, ctx) => held.putPage({ page: "b", text: "B." }, ctx), session),
			/only the collie/,
		);
		await captain.restart();
		await captain.edit(async (held, ctx) => {
			const [gone] = (await until(held.wiki, () => true, ctx)).gone;
			assert.equal(gone?.name, "a");
			await held.restorePage({ key: gone!.key, rev: gone!.rev }, ctx);
			const { pages } = await held.readPages({ pages: ["a", "rules"] }, ctx);
			assert.deepEqual(pages[0]!.sources, ["x/y#1"]);
			const rules = await held.pageHistory({ key: "rules" }, ctx);
			assert.deepEqual(
				rules.map(({ text }) => text),
				["Second.", "First.", ""],
			);
			await held.restorePage({ key: "rules", rev: rules[1]!.rev }, ctx);
		});
		const book = await captain.bookWhen(() => true, "the book");
		assert.deepEqual([book.rules, book.notes, book.mission], ["First.", "## a\nA.", "One."]);
	});

	it("pins a page, which then comes whole and as it is", async () => {
		captain = await captainServer(ROOT, { mission: "" });
		await captain.lead((held, ctx) => held.write({ file: "notes", text: NOTES }, ctx));
		await captain.edit((held, ctx) => held.editPage({ page: "pendientes", pin: true }, ctx));
		await ask("Go.");
		assert.match((await sent())[0]!.captain_pinned!, /Esperando a la dueña[\s\S]*prueba-pagos-vieja/);
		await captain.lead((held, ctx) => held.editPage({ page: "pendientes", append: "- Otra más." }, ctx));
		await ask("On.");
		const changed = (await sent()).at(-1)!;
		assert.match(changed.captain_pinned!, /- Otra más\./);
		assert.equal(changed.captain_index, undefined, "the index is as it was");
		const long = { page: "larga", text: "palabra ".repeat(2_000) };
		await captain.lead((held, ctx) => held.putPage(long, ctx));
		const answer = await captain.lead((held, ctx) => held.editPage({ page: "larga", pin: true }, ctx));
		assert.match(answer.kind === "saved" ? answer.note! : "", /no room/);
	});

	it("never lose its owner's rules without a word", async () => {
		captain = await captainServer(ROOT, { mission: "" }, [
			"ok",
			code(
				`const first = await $.write({ file: "rules", text: "Mías." });` +
					`const crew = await $.write({ file: "crew", text: "Del rebaño." });` +
					`await $.write_page({ page: "vio", text: JSON.stringify({ first, crew }) });`,
			),
			"ok",
		]);
		const { lead, edit } = captain;
		await edit((held, ctx) => held.setFile({ file: "rules", text: "Antes." }, ctx));
		await ask("Go.");
		// Known from its request, the owner's rules are its to change; the crew's it has not read.
		await personal((held, ctx) => held.setFile({ file: "rules", text: "La dueña: nunca." }, ctx));
		await personal((held, ctx) => held.setFile({ file: "crew", text: "La dueña: siempre." }, ctx));
		await ask("On.");
		const { pages } = await lead((held, ctx) => held.readPages({ pages: ["vio", "rules"] }, ctx));
		assert.deepEqual(JSON.parse(pages[0]!.text), {
			first: { done: true },
			crew: { done: true, replaced: "La dueña: siempre." },
		});
		// Given the version it read, a part is not changed over a newer one either; and without a request in between,
		// a whole write says what it took the place of.
		const { rev } = pages[1]!;
		await personal((held, ctx) => held.setFile({ file: "rules", text: "La dueña: ojo." }, ctx));
		const stale = await lead((held, ctx) => held.editPage({ page: "rules", rev, append: "x" }, ctx));
		assert.equal(stale.kind === "changed" && stale.now?.text, "La dueña: ojo.");
		await lead((held, ctx) => held.editPage({ page: "rules", append: "x" }, ctx));
		const lost = await lead((held, ctx) => held.write({ file: "rules", text: "Todo mío." }, ctx));
		assert.equal(lost.replaced?.text, "La dueña: ojo.\nx");
		const again = await lead((held, ctx) => held.write({ file: "rules", text: "Otra." }, ctx));
		assert.equal(again.replaced, null);
		await assert.rejects(
			lead((held, ctx) => held.editPage({ page: "mission", append: "x" }, ctx)),
			/only its owner/,
		);
	});
});
