// A machine's id in Pi may come to stand for another machine: a Pi copied to another computer keeps its This device.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { BalancerStore } from "../store.ts";
import { shared } from "./machines/contract.ts";
import {
	allow,
	asAgents,
	asker,
	asOwner,
	asServer,
	becomes,
	close,
	eventually,
	home,
	machine,
	open,
	opened,
	restart,
	start,
} from "./world.ts";

const listed = async () => (await asAgents(asker, (use, ctx) => use.machines({ workspace: home }, ctx))).machines;
const named = async (name: string) => (await listed()).find((each) => each.name === name);
const changed = () => asOwner(async (edit) => [...edit.changed.value]);
const setNever = (id: Parameters<typeof allow>[0]) => allow(id, { receives: "never" });

describe("a machine another one answers for", () => {
	beforeEach(() => start());
	afterEach(close);

	it("is told apart after a restart, off until a person sets it, its places given back", async () => {
		const mac = await machine("mac", { id: "mac" });
		const device = await machine("device", { id: "mac" });
		await allow(device, { maxSessions: 1, priority: "high" });
		await setNever(mac);
		// One machine by two ways: one is never, so neither is chosen.
		assert.deepEqual((await listed()).filter(({ alsoAs }) => alsoAs.length > 0).length, 1);
		await asServer(async (ctx) => (await ctx.get(BalancerStore, {})).hold({ id: "before", machine: device }, ctx));
		becomes(device, "container");
		await restart();
		// Asked as the server starts, before anyone wants a place.
		await eventually("the change", async () => (await changed()).includes(device));
		assert.deepEqual(await changed(), [device]);
		const now = await named("device");
		assert.deepEqual(
			[now!.alsoAs, now!.rule.receives, now!.rule.maxSessions, now!.sessions],
			[[], "off", 1, 0],
			"its other settings stay, its place kept for the machine before doesn't",
		);
		const answer = await open({ machine: "device" });
		assert.match(answer.discarded[0]!.why, /another machine answers under this name now/);
		assert.equal((await named("mac"))!.rule.receives, "never");
		// Still so after another restart; a change of another setting doesn't let it in; choosing does.
		await restart();
		await asOwner((edit, ctx) => edit.setMachine({ machine: device, rule: { maxSessions: 2 } }, ctx));
		assert.equal((await open({ machine: "device" })).opened, "no");
		await allow(device);
		assert.deepEqual(await changed(), []);
		assert.equal((await opened()).machine, "device");
	});

	it("stays at never when it was", async () => {
		const device = await machine("device", { id: "mac" });
		await setNever(device);
		await listed();
		becomes(device, "container");
		await restart();
		await eventually("the change", async () => (await changed()).includes(device));
		assert.equal((await named("device"))!.rule.receives, "never");
		assert.equal((await open({ machine: "device" })).discarded[0]!.why, "excluded");
	});

	it("is told apart at the next measure, with no restart", async (test) => {
		const device = await machine("device", { id: "mac" });
		await allow(device);
		await opened();
		becomes(device, "container");
		test.mock.timers.enable({ apis: ["Date"], now: Date.now() + 31_000 });
		const answer = await open();
		assert.equal(answer.opened, "no");
		assert.deepEqual(await changed(), [device]);
	});

	it("is one with no other by what it said to a server before this one", async () => {
		const mac = await machine("mac", { id: "mac" });
		await allow(await machine("device", { id: "mac" }));
		await allow(mac);
		assert.equal((await listed()).filter(({ alsoAs }) => alsoAs.length > 0).length, 1);
		shared.balancerTestMachines!.how.set(mac, "fails");
		await restart();
		const rows = await listed();
		assert.ok(rows.every(({ alsoAs }) => alsoAs.length === 0));
		assert.equal(rows.find(({ name }) => name === "mac")!.why, "connection refused");
		assert.deepEqual(await changed(), [], "no answer is no change");
	});

	it("isn't one with a new host name", async () => {
		const box = await machine("box", { id: "same" });
		await allow(box);
		await listed();
		await asServer(async (ctx) =>
			(await ctx.get(BalancerStore, {})).confirm(
				{ told: [{ machine: box, identity: "same|old-name" }], set: [box], hardware: [] },
				ctx,
			),
		);
		await listed();
		assert.deepEqual(await changed(), []);
	});
});
