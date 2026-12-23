// Opening sessions through the balancer as an agent, on a real server with machines of the test's own.
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	epochNow,
	type SessionId,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { type BalancerKind, BalancerKindV5, type Busy } from "../contract.ts";
import { BalancerStore } from "../store.ts";
import { shared } from "./machines/contract.ts";
import {
	allow,
	asAgents,
	asker,
	asOwner,
	asServer,
	close,
	eventually,
	finish,
	folder,
	held,
	home,
	machine,
	mayEdit,
	open,
	opened,
	owner,
	restart,
	sessions,
	sessionsOn,
	start,
	stop,
	t,
	tell,
	through,
	unfinish,
} from "./world.ts";

beforeEach(() => start());
afterEach(close);

const listed = async () => (await asAgents(asker, (use, ctx) => use.machines({ workspace: home }, ctx))).machines;
const whyNot = async (name: string, asked: Parameters<typeof open>[0] = {}) =>
	(await open(asked)).discarded.find((each) => each.machine === name)?.why;
const busy = (session: SessionId) =>
	eventually(`${session} at work`, async () =>
		(await sessions()).some(
			(row) => row.workspace === session && row.presence.kind === "present" && row.presence.attention === "working",
		),
	);
const idle = (session: SessionId) =>
	eventually(`${session} idle`, async () =>
		(await sessions()).some(
			(row) => row.workspace === session && row.presence.kind === "present" && row.presence.attention === "none",
		),
	);

describe("a session", () => {
	it("opens on the best machine let in, and says where, why and what it left out", async () => {
		await machine("nueva");
		await allow(await machine("lenta", { cpuPercent: 80 }));
		await allow(await machine("libre"));
		await allow(await machine("caida", { how: "fails" }));
		await allow(await machine("colgada", { how: "hangs" }));
		const began = Date.now();
		const { machine: at, why, folder: works, session, discarded } = await opened();
		assert.ok(Date.now() - began < 14_000, "a machine that hangs holds the choice up for seconds only");
		assert.equal(at, "libre");
		assert.match(why, /^the freest of normal priority/);
		assert.equal(works, `${folder}/scratch/${session}`);
		const left = new Map(discarded.map((each) => [each.machine, each.why]));
		assert.equal(left.get("nueva"), "not let in yet");
		assert.equal(left.get("caida"), "connection refused");
		assert.match(left.get("colgada")!, /no answer/);
		// Measured once for 30 seconds, also those that failed.
		const asked = shared.balancerTestMachines!.asked.length;
		await opened();
		assert.equal(shared.balancerTestMachines!.asked.length, asked);
	});

	it("goes past a machine other work saturates, though no session of this Pi is on it", async () => {
		await allow(await machine("oracle", { waiting: 83 }), { priority: "high" });
		await allow(await machine("ovh", { waiting: 20 }));
		const { machine: at, discarded } = await opened();
		assert.equal(at, "ovh");
		assert.match(discarded.find((each) => each.machine === "oracle")!.why, /saturated .* waited for it 83%/);
	});

	it("never opens on an excluded machine, asked by name, the only one free, or under another name", async () => {
		const patio = await machine("patio", { id: "the-same" });
		await asOwner((edit, ctx) => edit.setMachine({ machine: patio, rule: { receives: "never" } }, ctx));
		assert.equal((await open()).opened, "no");
		assert.equal(await whyNot("patio", { machine: "patio" }), "excluded");
		assert.equal(await whyNot("patio", { machine: patio }), "excluded");
		// The same machine by another way, let in: it tells the same identity.
		await allow(await machine("patio por Radius", { id: "the-same" }));
		const answer = await open({ machine: "patio por Radius" });
		assert.equal(answer.opened, "no");
		assert.equal(answer.discarded[0]!.why, "excluded");
		assert.deepEqual(await sessions(), []);
	});

	it("counts a machine once, whichever way it was opened by", async () => {
		await allow(await machine("taller", { id: "one" }), { maxSessions: 1 });
		await allow(await machine("taller por Radius", { id: "one" }), { maxSessions: 1 });
		await opened({ machine: "taller por Radius" });
		assert.match((await open({ machine: "taller" })).discarded[0]!.why, /full: 1 of 1/);
		assert.equal((await listed()).length, 2);
	});

	it("goes to one of two askers at once with one place left", async () => {
		await allow(await machine("taller"), { maxSessions: 1 });
		const both = await Promise.all([open(), open()]);
		assert.deepEqual(both.map((each) => each.opened).sort(), ["no", "yes"]);
		assert.equal((await sessions()).length, 1);
	});

	it("takes a place while it works or is being opened, none once it ended its turn, and one again after", async () => {
		await allow(await machine("taller"), { maxSessions: 1 });
		const { session } = await opened();
		assert.equal(await sessionsOn("taller"), 1);
		await tell(session);
		await busy(session);
		assert.equal(await whyNot("taller"), "full: 1 of 1 sessions");
		await finish();
		await idle(session);
		assert.equal(await sessionsOn("taller"), 0);
		await unfinish();
		const second = await opened();
		await tell(second.session);
		await busy(second.session);
		// The first is given more work: held up by nothing, over the limit, so no other comes in until both ended.
		await tell(session);
		await busy(session);
		assert.equal(await whyNot("taller"), "full: 2 of 1 sessions");
		await finish();
		await idle(session);
		await idle(second.session);
		await opened();
	});

	it("gives its place back when it is stopped or archived before any work", async () => {
		await allow(await machine("taller"), { maxSessions: 1 });
		const { session } = await opened();
		await t.host.root(
			async (ctx) => {
				const place = withTicks(await ctx.get(Workspace, { workspace: home }), "move")!;
				await place.archiveWorkspace({ workspace: session, archived: true }, ctx);
			},
			context,
			{ principal: owner },
		);
		assert.equal(await sessionsOn("taller"), 0);
		const next = await opened();
		await tell(next.session);
		await busy(next.session);
		await stop(next.session);
		await idle(next.session);
		assert.equal(await sessionsOn("taller"), 0);
	});

	it("keeps its place through a restart, and a place nobody came for ends by itself", async (test) => {
		await allow(await machine("taller"), { maxSessions: 1 });
		await opened();
		await restart();
		assert.equal(await whyNot("taller"), "full: 1 of 1 sessions");
		// Nobody gave it work in five minutes: the place is another's.
		const now = epochNow();
		test.mock.timers.enable({ apis: ["Date"], now: now + 5 * 60_000 + 1 });
		await opened();
	});

	it("whose opening was cut off gives its place back in two minutes", async (test) => {
		const taller = await machine("taller");
		await allow(taller, { maxSessions: 1 });
		await asServer(async (ctx) => (await ctx.get(BalancerStore, {})).hold({ id: "cut-off", machine: taller }, ctx));
		await restart();
		assert.equal(await whyNot("taller"), "full: 1 of 1 sessions");
		test.mock.timers.enable({ apis: ["Date"], now: epochNow() + 2 * 60_000 + 1 });
		await opened();
	});

	it("that can't be made leaves no place taken", async () => {
		await allow(await machine("taller"), { maxSessions: 1 });
		const model = { provider: "no-such-provider" as never, model: "none" as never, thinking: "off" } as const;
		await assert.rejects(open({ model }));
		assert.equal(await sessionsOn("taller"), 0);
		assert.deepEqual(await sessions(), []);
	});

	it("opens in a folder on a machine that has it", async () => {
		await allow(await machine("taller"));
		await writeFile(join(folder, "file"), "");
		assert.equal((await opened({ folder })).folder, folder);
		const answer = await open({ folder: `${folder}/none` });
		assert.equal(answer.opened, "no");
		assert.match(answer.discarded.find((each) => each.machine === "taller")!.why, /can't open/);
		assert.equal(await sessionsOn("taller"), 1);
	});

	it("follows its role, its repo and where its worker ran", async () => {
		const taller = await machine("taller");
		const galpon = await machine("galpon");
		await allow(taller);
		await allow(galpon, { roles: ["worker", "verifier"] });
		await asOwner((edit, ctx) => edit.setSeparateVerifier({ on: true }, ctx));
		await asOwner((edit, ctx) => edit.setRepo({ repo: "acme/tienda", machines: { [galpon]: "low" } }, ctx));
		assert.equal((await opened({ role: "validation" })).machine, "taller");
		assert.equal((await opened({ role: "worker", repo: "Acme/Tienda", complexity: "low" })).machine, "galpon");
		assert.equal((await open({ repo: "acme/tienda", complexity: "high" })).opened, "no");
		assert.equal((await opened({ role: "verifier", workerMachine: "galpon" })).machine, "taller");
		await assert.rejects(open({ role: "verifier", workerMachine: "nadie" }), /no machine here/);
		await assert.rejects(open({ role: "worker", workerMachine: "taller" }), /verifier/);
		await assert.rejects(open({ repo: "tienda" }), /owner\/name/);
	});

	it("is made with the agents' own rights: where they may not make one, nothing is", async () => {
		await allow(await machine("taller"), { maxSessions: 1 });
		const pi = await asServer(async (ctx) => (await ctx.get(Workspace, { workspace: home })).info.value.workspace);
		assert.equal(pi, home);
		await t.host.root(
			async (ctx) => {
				const share = withTicks(await ctx.get(Workspace, { workspace: home }), "share")!;
				await share.setRole({ party: { kind: "agent", session: asker }, role: "viewer" }, ctx);
			},
			context,
			{ principal: owner },
		);
		await assert.rejects(open());
		assert.deepEqual(await sessions(), []);
	});
});

describe("the settings", () => {
	it("let agents say when a machine is busy, by an id or a name only it has", async () => {
		const taller = await machine("taller", { id: "taller" });
		const again = await machine("taller again", { id: "taller" });
		await machine("two", { id: "one" });
		await machine("two", { id: "other" });
		await allow(taller);
		const when = { cpuPercent: 50, ramGb: 7 };
		const rules = () => asOwner(async (edit) => edit.busy.value);
		const setBusy = (name: string, when: Busy) =>
			asAgents(asker, (use, ctx) => use.setBusy({ machine: name, when }, ctx));
		// It is the machine's one rule, by any of its ids or names: a person's on its other id is replaced, or gone.
		await asOwner((edit, ctx) => edit.setBusy({ machine: again, when: { cpuPercent: 90, ramGb: null } }, ctx));
		await setBusy("Taller again", when);
		assert.deepEqual(await rules(), { [taller]: when });
		assert.deepEqual((await listed()).find(({ name }) => name === "taller")!.busy, [when]);
		await setBusy(again, { cpuPercent: null, ramGb: null });
		assert.deepEqual(await rules(), {});
		await assert.rejects(setBusy("nope", when), /no machine here is named or has the id "nope"/);
		await assert.rejects(setBusy("two", when), /2 machines here are named "two"/);
		assert.deepEqual(await rules(), {});
		// Who still holds the version before reads the machines as they were.
		through(BalancerKindV5 as unknown as typeof BalancerKind);
		assert.equal("busy" in (await listed())[0]!, false);
	});

	it("but for that are people's alone: an agent isn't given what changes them", async () => {
		assert.equal(await mayEdit(asker), false);
		// What isn't given is no function on what one holds, whatever the types say.
		const given = async (ref: unknown) =>
			["setBusy", "setMachine", "setSpread", "setRepo", "setSeparateVerifier", "forgetFile"].filter(
				(method) => typeof (ref as Record<string, unknown>)[method] === "function",
			);
		assert.deepEqual(await asAgents(asker, async (_use, ctx) => given(await held(ctx, asker))), ["setBusy"]);
		assert.equal((await asOwner(async (_edit, ctx) => given(await held(ctx)))).length, 6);
	});

	it("are read by agents", async () => {
		const id = await machine("taller");
		await allow(id);
		assert.equal(await mayEdit(asker), false);
		const [first] = (await listed()).filter(({ name }) => name === "taller");
		assert.equal(first!.rule.receives, "on");
		assert.equal(first!.why, null);
		assert.equal(first!.measured!.ramGb, 12);
	});
});

it("measures this device for real", async () => {
	const rows = await listed();
	const device = rows.find(({ name }) => name === "This device")!;
	await allow(device.machine, { minRamGb: 0, minDiskGb: 0, brake: false });
	const { machine: at } = await opened();
	assert.equal(at, "This device");
	const [now] = await listed();
	assert.ok(now!.measured!.ramTotalGb > 1 && now!.measured!.ramGb > 0 && now!.measured!.diskGb > 0);
});
