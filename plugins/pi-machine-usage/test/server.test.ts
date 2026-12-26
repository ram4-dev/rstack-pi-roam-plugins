import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	sessionOf,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	owner,
	type PagePerson,
	person,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import type { MachineUsage } from "../contract.ts";
import { shared } from "./machines/contract.ts";
import { asPerson, asServer, eventually, MACHINES, machine, piOf, ROOT } from "./world.ts";

const FINE = { cpu: 25, memory: 8000, left: 6000, disk: 80_000, diskLeft: 40_000 };
let t: TestServer;
let who: PagePerson;
let pi: WorkspaceId;
before(async () => {
	t = await testServer({ plugins: [ROOT, MACHINES, TEST_MODEL_PROVIDER] }, context);
	who = await owner(t, context);
	pi = await piOf(t);
});
after(() => t.close(context));
const named = (rows: readonly MachineUsage[], name: string) => rows.find((row) => row.name === name);

it("each machine its person sees, live, measured once however many look", async () => {
	const good = await machine(t, who, pi, "alfa", FINE);
	const off = await machine(t, who, pi, "beta", "off");
	await machine(t, who, pi, "gamma", "hangs");
	await machine(t, who, pi, "delta", { ...FINE, left: 300, diskLeft: 2_000 });
	const looks = [0, 1, 2].map(() =>
		asPerson(t, who, pi, async (usage, ctx) => {
			const rows = await until(
				usage.machines,
				(rows) =>
					named(rows, "alfa")?.now?.cpu === 25 &&
					named(rows, "beta")?.state === "off" &&
					named(rows, "delta")?.short.length === 2 &&
					named(rows, "This device")?.now?.cpu != null,
				within("the machines", ctx),
			);
			assert.equal(shared().running.get(good), 1, "one program");
			assert.equal(named(rows, "gamma")?.state, "waiting", "it holds up nobody");
			const beta = named(rows, "beta")!;
			assert.ok(beta.since > 0 && beta.now === null);
			assert.deepEqual(named(rows, "delta")!.short, ["memory", "disk"]);
			const hour = await usage.hour({ machine: good }, ctx);
			assert.equal(hour.cpu.length, 360);
			assert.equal(await usage.sessions({ machine: good }, ctx), 0);
			await assert.rejects(usage.hour({ machine: "another" as typeof good }, ctx), /no such machine/);
			await assert.rejects(usage.sessions({ machine: "another" as typeof good }, ctx), /no such machine/);
		}),
	);
	await Promise.all(looks);
	assert.equal(shared().started.get(good), 1);
	assert.equal(shared().started.get(off) ?? 0, 0);
	await eventually("nobody looks: it stops", () => shared().running.get(good) === 0);
});

it("the sessions at work on a machine, of those who asks sees", async () => {
	const by = { kind: "person", person: who.person } as const;
	const script = [callAnswer("bash", { command: "sleep 60" }), "Done."];
	const provider = await asServer(t, () => testModelProvider(t, { workspace: pi, by: who, script }, context));
	const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
	await asServer(t, async (ctx) => {
		const input = { workspace: pi, name: "At work", input: { shared: true, model }, by };
		const { workspace } = await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, input, ctx);
		const author = { kind: "plugin", plugin: ids.plugin("test.maker"), name: "Test" } as const;
		const control = await ctx.get(SessionControl, { session: sessionOf(workspace) });
		await control.send({ text: "Work.", author, requestId: "tell:1" }, ctx);
	});
	await asPerson(t, who, pi, async (usage, ctx) => {
		const rows = await until(usage.machines, (rows) => rows.length > 0, within("rows", ctx));
		const here = named(rows, "This device")!.machine;
		let count = 0;
		for (let tries = 0; tries < 60 && count === 0; tries++) {
			count = await usage.sessions({ machine: here }, ctx);
			await new Promise((resolve) => setTimeout(resolve, 250));
		}
		assert.equal(count, 1);
		assert.equal(await usage.sessions({ machine: named(rows, "alfa")!.machine }, ctx), 0);
	});
});

it("a guest, someone not here and an agent see nothing", async () => {
	const guest = await person(t, { name: "Guest" }, context);
	const by = { kind: "person", person: who.person } as const;
	const session = await asServer(t, async (ctx) => {
		const input = { workspace: pi, name: "One", input: { shared: true }, by };
		return (await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, input, ctx)).workspace;
	});
	const look = (someone: PagePerson, place: WorkspaceId) =>
		asPerson(t, someone, place, (usage, ctx) =>
			until(usage.machines, (rows) => rows.length > 0, within("rows", ctx)),
		);
	await assert.rejects(look(guest, pi), /people of this place only|present/);
	await t.host.root(
		async (ctx) => {
			const share = withTicks(await ctx.get(Workspace, { workspace: session }), "share")!;
			await share.setRole({ party: { kind: "person", person: guest.person }, role: "participant" }, ctx);
		},
		context,
		{ principal: who },
	);
	await assert.rejects(look(guest, session), /people of this place only/, "invited to one conversation");
	await assert.rejects(look(who, session), /people of this place only/);
	await assert.rejects(
		t.host.root(
			async (ctx) => {
				const { Usage } = await import("../contract.ts");
				const usage = await ctx.get(Usage, { workspace: pi });
				return usage.machines.value;
			},
			context,
			{ principal: { kind: "worker", session: session as never } },
		),
		/people of this place only/,
	);
});
