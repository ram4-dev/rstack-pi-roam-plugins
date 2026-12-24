// A captain end to end on a real server with a scripted model: made with a mission it gets its own session and starts a
// crew session; the crew's final answer wakes it; the logbook keeps it all across a restart of the server.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type PiRoamPrincipal,
	type SessionId,
	sessionOf,
	ThingsList,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { makeWorkspace, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionDefaultsKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	owner as machineOwner,
	type PagePerson,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { type Book, Captain, type LogbookId, LogbookKind } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let t: TestServer;
let folder: string;
let owner: PagePerson;
let home: WorkspaceId;
let logbook: LogbookId;

const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => t.host.root(fn, context);
const asAgents = <T>(session: SessionId, fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
	t.host.root(fn, context, { principal: { kind: "worker", session } });

/** Makes a captain on `mission`, its model answering with `script`, and waits until it is on board. */
async function captainOn(mission: string, script: string[]): Promise<Book & { captain: SessionId }> {
	await asServer(async (ctx) => {
		const things = await ctx.get(Things, {});
		const pi = await things.pi({}, ctx);
		const provider = await testModelProvider(t, { workspace: pi, by: owner, script }, context);
		const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		const by = { kind: "person", person: owner.person } as const;
		({ workspace: home } = await makeWorkspace(
			things,
			Captain,
			{ workspace: pi, name: "Mobile", input: { mission, model, folder: ids.folder(folder) }, by },
			ctx,
		));
		const list = await ctx.get(ThingsList, { workspace: home, kind: LogbookKind.name, from: "" });
		const { rows } = await until(list.list, ({ rows }) => rows.length > 0, within("the logbook", ctx));
		logbook = idOf(LogbookKind, rows[0]!)!;
	});
	return (await bookWhen((book) => book.captain !== null, "the captain")) as Book & { captain: SessionId };
}

function bookWhen(ready: (book: Book) => boolean, what: string): Promise<Book> {
	return asServer(async (ctx) => {
		const held = await ctx.get(LogbookKind.contract, { workspace: home, thing: logbook });
		return until(withTicks(held, "read")!.book, ready, within(what, ctx));
	});
}

/** The logbook as the agents of `session` hold it. */
const work = async (session: SessionId, ctx: Ctx<PiRoamPrincipal>) =>
	withTicks(await ctx.get(LogbookKind.contract, { workspace: session, thing: logbook }), "work")!;

beforeEach(async () => {
	folder = await mkdtemp(join(tmpdir(), "captains-"));
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	owner = await machineOwner(t, context);
});
afterEach(async () => {
	await t?.close(context);
	await rm(folder, { recursive: true, force: true });
});

/** The answer `text` of session `session`, once it gave it. */
async function answerOf(session: SessionId, text: string) {
	for (let tries = 0; tries < 200; tries++) {
		const { answers } = await asServer(async (ctx) =>
			(await ctx.get(SessionControl, { session })).answer({ entries: 50 }, ctx),
		);
		const found = answers.find((answer) => answer.text === text);
		if (found !== undefined) return found;
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	throw new Error(`no answer "${text}"`);
}

const TOOLS = "tools.ram4__captains__logbook__";

describe("a captain", () => {
	it("starts a crew session on its mission, and the crew's answer wakes it", async () => {
		// The nth answer of each session: the captain starts one; the crew session has no such tool and just answers.
		const { captain } = await captainOn("Ship the login.", [
			callAnswer("codemode", {
				code:
					`const { id } = await ${TOOLS}issue({ title: "Login" });` +
					`await ${TOOLS}write({ file: "notes", text: "Waiting for Login." });` +
					`return await ${TOOLS}start({ name: "Login", brief: "Build the login.", issue: id });`,
			}),
			"Login is built.",
			"Told the owner.",
		]);
		const book = await bookWhen(({ reports }) => reports.length > 0, "the crew's report");
		const report = book.reports[0]!;
		assert.equal(report.text, "Login is built.");
		assert.equal(report.outcome, "answered");
		assert.notEqual(report.session, captain);
		assert.equal(book.notes, "Waiting for Login.");
		assert.deepEqual(book.issues, [{ id: 1, title: "Login", status: "doing", session: report.session }]);
		const woken = await answerOf(captain, "Told the owner.");
		assert.deepEqual(woken.author, { kind: "agent", session: report.session, name: "Login" });
	});

	it("is made by a session's agents, for the person who made that session", async () => {
		const { captain, owner: first } = await captainOn("", ["ok"]);
		const { session, pi } = await asServer(async (ctx) => {
			const things = await ctx.get(Things, {});
			const pi = await things.pi({}, ctx);
			const by = { kind: "person", person: owner.person } as const;
			const made = await makeWorkspace(
				things,
				SessionWorkspace,
				{ workspace: pi, name: "Asks", input: {}, by },
				ctx,
			);
			return { session: sessionOf(made.workspace), pi };
		});
		const make = (from: SessionId, name: string) =>
			asServer(async (ctx) =>
				makeWorkspace(
					await ctx.get(Things, {}),
					Captain,
					{ workspace: pi, name, input: { mission: "" }, by: { kind: "agent", session: from } },
					ctx,
				),
			);
		// Without a role at the place the things layer refuses the agents themselves.
		await assert.rejects(
			asAgents(session, async (ctx) => {
				const place = await ctx.get(Workspace, { workspace: pi });
				await place.makeWorkspace!({ kind: Captain.name, name: "No", input: {} }, ctx);
			}),
		);
		({ workspace: home } = await make(session, "Asked for"));
		logbook = await asServer(async (ctx) => {
			const list = await ctx.get(ThingsList, { workspace: home, kind: LogbookKind.name, from: "" });
			const { rows } = await until(list.list, ({ rows }) => rows.length > 0, within("the logbook", ctx));
			return idOf(LogbookKind, rows[0]!)!;
		});
		const book = await bookWhen((book) => book.captain !== null, "the second captain");
		assert.equal(book.owner, first);
		assert.notEqual(book.captain, captain);
		// A session agents made has no person behind it.
		const orphan = await asServer(async (ctx) =>
			sessionOf(
				(
					await makeWorkspace(
						await ctx.get(Things, {}),
						SessionWorkspace,
						{ workspace: pi, name: "Orphan", input: {}, by: { kind: "agent", session } },
						ctx,
					)
				).workspace,
			),
		);
		await assert.rejects(make(orphan, "Nobody's"), /acts for one person/);
	});

	it("leads alone: a crew session can't, and the crew size holds", async () => {
		const { captain } = await captainOn("", ["ok"]);
		await asServer(async (ctx) => {
			const held = await ctx.get(LogbookKind.contract, { workspace: home, thing: logbook });
			await withTicks(held, "edit")!.setLimit({ limit: 1 }, ctx);
		});
		const { session } = await asAgents(captain, async (ctx) =>
			(await work(captain, ctx)).start({ name: "One", brief: "Do one.", call: "1" }, ctx),
		);
		await assert.rejects(
			asAgents(captain, async (ctx) =>
				(await work(captain, ctx)).start({ name: "Two", brief: "Do two.", call: "2" }, ctx),
			),
			/its limit/,
		);
		await assert.rejects(
			asAgents(session, async (ctx) => (await work(session, ctx)).write({ file: "rules", text: "Mine" }, ctx)),
			/only the collie/,
		);
		const listed = await asAgents(captain, async (ctx) => (await work(captain, ctx)).listCrew({}, ctx));
		assert.deepEqual(
			listed.map(({ name }) => name),
			["One"],
		);
		// Released, it makes room.
		await asAgents(captain, async (ctx) => (await work(captain, ctx)).letGo({ session }, ctx));
		await asAgents(captain, async (ctx) =>
			(await work(captain, ctx)).start({ name: "Two", brief: "Do two.", call: "3" }, ctx),
		);
	});

	it("hears of a crew run that was stopped", async () => {
		const { captain } = await captainOn("", [callAnswer("bash", { command: "sleep 3" }), "Heard."]);
		const { session } = await asAgents(captain, async (ctx) =>
			(await work(captain, ctx)).start({ name: "Slow", brief: "Take long.", call: "1" }, ctx),
		);
		const state = async () =>
			(await asAgents(captain, async (ctx) => (await work(captain, ctx)).readCrew({ session }, ctx))).state;
		for (let tries = 0; (await state()) !== "working"; tries++) {
			assert.ok(tries < 100, "the crew session works");
			await new Promise((resolve) => setTimeout(resolve, 100));
		}
		await asAgents(captain, async (ctx) => (await work(captain, ctx)).stopCrew({ session }, ctx));
		const { reports } = await bookWhen((book) => book.reports.length > 0, "the report of the stop");
		assert.equal(reports[0]!.outcome, "stopped");
		const heard = await answerOf(captain, "Heard.");
		assert.deepEqual(heard.author, { kind: "agent", session, name: "Slow" });
	});

	it("reaches no session outside its crew", async () => {
		const { captain } = await captainOn("", ["ok"]);
		const outside = await asServer(async (ctx) => {
			const things = await ctx.get(Things, {});
			const by = { kind: "person", person: owner.person } as const;
			const pi = await things.pi({}, ctx);
			return (await makeWorkspace(things, SessionWorkspace, { workspace: pi, name: "Other", input: {}, by }, ctx))
				.workspace;
		});
		await assert.rejects(
			asAgents(captain, async (ctx) =>
				(await work(captain, ctx)).tell({ session: sessionOf(outside), message: "Hi", call: "1" }, ctx),
			),
			/not in this flock/,
		);
	});

	it("takes an icon of the library, and no other", async () => {
		await captainOn("", ["ok"]);
		const edit = <T>(fn: (book: Awaited<ReturnType<typeof editing>>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
			asServer(async (ctx) => fn(await editing(ctx), ctx));
		const editing = async (ctx: Ctx<PiRoamPrincipal>) =>
			withTicks(await ctx.get(LogbookKind.contract, { workspace: home, thing: logbook }), "edit")!;
		const icons = await edit((book, ctx) => book.icons({}, ctx));
		assert.ok(icons.length > 1_500);
		for (const name of ["collie:mate:4da363", "emoji:🐶"]) {
			await edit((book, ctx) => book.setIcon({ name }, ctx));
			assert.deepEqual(await edit((book, ctx) => until(book.icon, () => true, ctx)), { name, nodes: [] });
		}
		for (const name of ["collie:gato:4da363", "collie:mate:red", "emoji:dog"])
			await assert.rejects(
				edit((book, ctx) => book.setIcon({ name }, ctx)),
				/no icon/,
			);
		await edit((book, ctx) => book.setIcon({ name: "rocket" }, ctx));
		await assert.rejects(
			edit((book, ctx) => book.setIcon({ name: "no-such-icon" }, ctx)),
			/no icon/,
		);
		t = await t.restart(context);
		const kept = () => edit((book, ctx) => until(book.icon, () => true, ctx));
		assert.equal((await kept())?.name, "rocket");
		await edit((book, ctx) => book.setIcon({ name: null }, ctx));
		assert.equal(await kept(), null);
	});

	it("lives on the machine it is made on, in a scratch folder where none is named", async () => {
		await asServer(async (ctx) => {
			const things = await ctx.get(Things, {});
			const by = { kind: "person", person: owner.person } as const;
			const pi = await things.pi({}, ctx);
			const one = await ctx.get(OneThing, { kind: ThisDevice.name });
			const machine = (await until(one.thing, (id) => id !== "", within("this device", ctx))) as MachineId;
			const make = (on: MachineId) =>
				makeWorkspace(things, Captain, { workspace: pi, name: "Placed", input: { machine: on }, by }, ctx);
			const { workspace } = await make(machine);
			const list = await ctx.get(ThingsList, { workspace, kind: SessionDefaultsKind.name, from: "" });
			const { rows } = await until(list.list, (all) => all.rows.length > 0, within("its defaults", ctx));
			const thing = idOf(SessionDefaultsKind, rows.at(-1)!)!;
			const defaults = await ctx.get(SessionDefaultsKind.contract, { workspace, thing });
			const { location } = await until(withTicks(defaults, "read")!.defaults, () => true, ctx);
			assert.deepEqual(location, { kind: "scratch", machine });
			await assert.rejects(make("no-such-machine" as MachineId));
		});
	});

	it("is the same after a restart of the server: one session, its logbook whole", async () => {
		const { captain } = await captainOn("", ["ok"]);
		await asAgents(captain, async (ctx) =>
			(await work(captain, ctx)).write({ file: "notes", text: "Remember this." }, ctx),
		);
		t = await t.restart(context);
		const book = await bookWhen(() => true, "the logbook after the restart");
		assert.equal(book.notes, "Remember this.");
		assert.equal(book.captain, captain);
		const sessions = await asServer(async (ctx) => {
			const place = await ctx.get(Workspace, { workspace: home });
			const list = await place.children.watch(ctx);
			await list.stop();
			return list.value.rows.length;
		});
		assert.equal(sessions, 1);
	});
});
