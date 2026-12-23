// Where crew sessions go, on a real server with machines of the test's own: by name or id, in a folder or a new one.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, until, withCancel, withTicks } from "@earendil-works/pi-roam/v1";
import { callAnswer } from "@earendil-works/pi-roam/v1/testing";
import { CrewPosts, LogbookKind } from "../contract.ts";
import { fakeGithub, fakeIssue } from "./fake-github.ts";
import {
	as,
	asServer,
	captain,
	close,
	crew,
	folder,
	locationOf,
	machine,
	machines,
	one,
	open,
	restart,
	start,
	t,
	workOf,
} from "./world.ts";

beforeEach(() => open());
afterEach(close);

const issues = () =>
	asServer(async (ctx) => {
		const held = await ctx.get(LogbookKind.contract, { workspace: one.home, thing: one.logbook });
		return (await until(withTicks(held, "read")!.book, () => true, ctx)).issues;
	});

describe("where a crew session goes", () => {
	it("is a machine by name or id, in a folder there or a new one; left out, as before", async () => {
		const id = await machine("Taller");
		await mkdir(join(folder, "repo"));
		assert.deepEqual(await locationOf(await start(one, { machine: "taller", folder: `${folder}/repo` })), {
			machine: id,
			folder: `${folder}/repo`,
		});
		const scratch = await start(one, { machine: id });
		assert.deepEqual(await locationOf(scratch), { machine: id, folder: `${folder}/scratch/${scratch}` });
		const usual = await start(one);
		assert.equal((await locationOf(usual))?.folder, folder);
		assert.deepEqual(
			(await crew(one))
				.map(({ machine, role }) => ({ machine, role }))
				.sort((a, b) => (a.machine! < b.machine! ? -1 : 1)),
			[
				{ machine: "Taller", role: null },
				{ machine: "Taller", role: null },
				{ machine: "This device", role: null },
			].sort((a, b) => (a.machine < b.machine ? -1 : 1)),
		);
	});

	it("is refused before anything is made: no such machine, two of a name, no connection, no folder", async () => {
		await machine("caida", "fails");
		await machine("doble");
		await machine("doble");
		const { id: issue } = await as(one, (book, ctx) => book.issue({ title: "Login" }, ctx));
		await assert.rejects(start(one, { machine: "nadie", issue }), /no machine here/);
		await assert.rejects(start(one, { machine: "doble", issue }), /give the id/);
		await assert.rejects(start(one, { machine: "caida", issue }), /connection refused/);
		await assert.rejects(start(one, { machine: machines.get("doble")!, folder: "/no/such", issue }), /can't take/);
		assert.deepEqual(await crew(one), []);
		assert.deepEqual(await issues(), [{ id: 1, title: "Login", status: "todo", session: null }]);
	});

	it("keeps its role, and nothing else follows from it", async () => {
		await start(one, { role: "verifier" });
		await restart();
		assert.deepEqual(
			(await crew(one)).map(({ role }) => role),
			["verifier"],
		);
	});

	it("holds the crew size for two starts at once too", async () => {
		await asServer(async (ctx) => {
			const held = await ctx.get(LogbookKind.contract, { workspace: one.home, thing: one.logbook });
			await withTicks(held, "edit")!.setLimit({ limit: 1 }, ctx);
		});
		const both = await Promise.allSettled([start(one), start(one)]);
		assert.deepEqual(both.map(({ status }) => status).sort(), ["fulfilled", "rejected"]);
	});
});

it("is what the captain's own tools do", async () => {
	await machine("taller");
	const code =
		"return await tools.ram4__captains__logbook__start({ name: 'Login', brief: 'Build it.', role: 'worker', " +
		"machine: 'taller' });";
	const two = await captain("Two", "Ship the login.", [callAnswer("codemode", { code }), "Done."]);
	while ((await crew(two))[0]?.report == null) await new Promise((resolve) => setTimeout(resolve, 50));
	const [{ name, role, machine: at } = {}] = await crew(two);
	assert.deepEqual({ name, role, at }, { name: "Login", role: "worker", at: "taller" });
});

it("undoes a start stopped before its brief was sent: no session, its issue as it was", async () => {
	const { id: issue } = await as(one, (book, ctx) => book.issue({ title: "Login", status: "review" }, ctx));
	const before = await issues();
	const { context: stoppable, cancel } = withCancel(context);
	const starting = t.host.root(
		async (ctx) => (await workOf(one, ctx)).start({ name: "Half", brief: "Work.", issue, call: "half" }, ctx),
		stoppable,
		{ principal: { kind: "worker", session: one.captain } },
	);
	const ended = assert.rejects(starting);
	// Its session is made and on the issue: the brief waits for the session's worker to start.
	while ((await issues())[0]!.status !== "doing") await new Promise((resolve) => setTimeout(resolve, 5));
	assert.equal((await crew(one)).length, 1);
	cancel(new Error("stopped"));
	await ended;
	while ((await crew(one)).length > 0) await new Promise((resolve) => setTimeout(resolve, 20));
	assert.deepEqual(await issues(), before);
});

const REF = "ram4-dev/app#7";
const tracker = () => as(one, (book, ctx) => book.refresh({}, ctx));
const posts = () => asServer(async (ctx) => (await ctx.get(CrewPosts, {})).all({}, ctx));

it("starts one with everything on an issue of GitHub, and writes nothing there", async () => {
	const github = fakeGithub({ "ram4-dev/app": { issues: [fakeIssue("ram4-dev/app", 7)] } });
	try {
		const id = await machine("Taller");
		await mkdir(join(folder, "repo"));
		const asked = { machine: "taller", folder: `${folder}/repo` as never, role: "worker" as const, issue: REF };
		// Not linked: refused with nothing made.
		await assert.rejects(start(one, asked), /no repository linked/);
		assert.deepEqual([await crew(one), await posts()], [[], []]);
		await asServer(async (ctx) => {
			const held = await ctx.get(LogbookKind.contract, { workspace: one.home, thing: one.logbook });
			await withTicks(held, "edit")!.linkRepo({ repo: "ram4-dev/app" }, ctx);
		});
		const session = await start(one, asked);
		assert.deepEqual(await locationOf(session), { machine: id, folder: `${folder}/repo` });
		assert.deepEqual((await tracker()).work, [{ ref: REF, session }]);
		assert.deepEqual(await posts(), [{ session, role: "worker" }]);

		// A second one fails half way: the first is on the issue again, and nothing is left of the second.
		const { context: stoppable, cancel } = withCancel(context);
		const starting = t.host.root(
			async (ctx) =>
				(await workOf(one, ctx)).start(
					{ name: "Half", brief: "Work.", call: "half", ...asked, role: "verifier" },
					ctx,
				),
			stoppable,
			{ principal: { kind: "worker", session: one.captain } },
		);
		const ended = assert.rejects(starting);
		while ((await tracker()).work[0]!.session === session) await new Promise((resolve) => setTimeout(resolve, 5));
		assert.equal((await posts()).length, 2);
		cancel(new Error("stopped"));
		await ended;
		while ((await crew(one)).length > 1) await new Promise((resolve) => setTimeout(resolve, 20));
		while ((await posts()).length > 1) await new Promise((resolve) => setTimeout(resolve, 20));
		while ((await tracker()).work[0]!.session !== session) await new Promise((resolve) => setTimeout(resolve, 20));
		assert.deepEqual(await posts(), [{ session, role: "worker" }]);
		assert.deepEqual(github.writes(), []);
	} finally {
		github.close();
	}
});
