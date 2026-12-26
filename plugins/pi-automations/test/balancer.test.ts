// With Balancer set up, a person's automation opens its session where it says, and waits while no machine takes it.
// And the end of a run nobody told: the clock asks its session.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { idOf, withTicks } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import type { Card } from "../contract.ts";
import { Store } from "../store.ts";
import { BALANCER, CAPTAINS, MINUTE, type World, world } from "./world.ts";

let w: World;
afterEach(() => w?.close());
const ended = (card: Card) => card.runs.length > 0 && !["waiting", "starting", "running"].includes(card.runs[0]!.state);

it("asks Balancer for a person's, and waits in its queue while there is no room", { timeout: 180_000 }, async () => {
	w = await world([BALANCER]);
	const { BalancerKind } = await import(new URL("contract.ts", `file://${BALANCER}`).href);
	const balancer = await w.thingAt(w.pi, BalancerKind);
	const machine = (await w.thingAt(w.pi, ThisDevice)).thing;
	const rule = (receives: "on" | "never", minDiskGb = 0) =>
		w.as(w.owner, async (ctx) => {
			const held = await ctx.get(BalancerKind.contract, {
				workspace: w.pi,
				thing: idOf(BalancerKind, balancer),
			} as never);
			const edit = withTicks(held as never, "edit" as never) as never as {
				setMachine: (args: object, ctx: object) => Promise<null>;
			};
			await edit.setMachine({ machine, rule: { receives, minRamGb: 0, minDiskGb, brake: false } }, ctx);
		});
	await rule("never");
	const auto = await w.automation({ act: { kind: "session", name: "Deps", brief: "Go." } });
	await w.past(auto, 90 * MINUTE);
	await w.poke();
	const waiting = await w.card(auto, (card) => card.runs[0]?.note === "room", "no machine");
	assert.match(waiting.runs[0]!.text, /excluded/);
	const opened = async () => (await w.childrenOf(w.pi)).filter(({ name }) => name.startsWith("Deps · ")).length;
	assert.equal(await opened(), 0);
	// Let in, but with no room now: it waits in the balancer's queue, once, however often it is tried.
	await rule("on", 100_000);
	const queued = await w.card(auto, (card) => /in the queue/.test(card.runs[0]?.text ?? ""), "the queue");
	assert.match(queued.runs[0]!.text, /number 1 in the queue: .*GB of disk free, needs 100000/);
	assert.equal(await opened(), 0);
	await rule("on");
	assert.equal((await w.card(auto, ended, "the run")).runs[0]!.state, "done");
	assert.equal(await opened(), 1);
});

/** The balancer let in on this device, with that much disk asked for; and what waits in its queue. */
async function balancerOf(world: World) {
	const { BalancerKind } = await import(new URL("contract.ts", `file://${BALANCER}`).href);
	const { BalancerStore } = await import(new URL("store.ts", `file://${BALANCER}`).href);
	const thing = idOf(BalancerKind, await world.thingAt(world.pi, BalancerKind));
	const machine = (await world.thingAt(world.pi, ThisDevice)).thing;
	type Edit = Record<"setMachine" | "cancelWaiting", (args: object, ctx: object) => Promise<null>>;
	const edit = <T>(fn: (edit: Edit, ctx: object) => Promise<T>) =>
		world.as(world.owner, async (ctx) => {
			const held = await ctx.get(BalancerKind.contract, { workspace: world.pi, thing } as never);
			return fn(withTicks(held as never, "edit" as never) as never, ctx);
		});
	return {
		edit,
		rule: (minDiskGb: number) =>
			edit((desk, ctx) =>
				desk.setMachine({ machine, rule: { receives: "on", minRamGb: 0, minDiskGb, brake: false } }, ctx),
			),
		waiting: () =>
			world.asServer(async (ctx) => {
				const store = (await ctx.get(BalancerStore, {})) as unknown as {
					waiting(args: object, ctx: object): Promise<{ id: string; name: string }[]>;
				};
				return store.waiting({}, ctx);
			}),
	};
}
const soon = async (what: string, ready: () => Promise<boolean>) => {
	for (let tries = 0; !(await ready()); tries++) {
		if (tries > 300) throw new Error(`not yet: ${what}`);
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
};

it("leaves the queue while all are paused, and takes a place again after", { timeout: 120_000 }, async () => {
	w = await world([BALANCER]);
	const balancer = await balancerOf(w);
	await balancer.rule(100_000);
	const auto = await w.automation({ act: { kind: "session", name: "Deps", brief: "Go." } });
	await w.past(auto, 90 * MINUTE);
	await w.poke();
	await soon("it waits", async () => (await balancer.waiting()).length === 1);
	await w.desk((edit, ctx) => edit.pauseAll({ on: true }, ctx));
	await soon("it left", async () => (await balancer.waiting()).length === 0);
	await w.desk((edit, ctx) => edit.pauseAll({ on: false }, ctx));
	await soon("it is back", async () => (await balancer.waiting()).length === 1);
});

it(
	"ends a run a person cancelled in the balancer, a collie's too: it doesn't come back",
	{ timeout: 180_000 },
	async () => {
		w = await world([CAPTAINS, BALANCER]);
		const balancer = await balancerOf(w);
		await balancer.rule(100_000);
		const { place, session } = await w.captain("Mobile");
		const act = { kind: "session", name: "Noche", brief: "Go." } as const;
		const hers = await w.automation({ act }, place, "Hers");
		await w.past(hers, 90 * MINUTE, { owner: { kind: "captain", session, name: "Mobile" } });
		await w.poke();
		await soon("it waits", async () => (await balancer.waiting()).length === 1);
		const [row] = await balancer.waiting();
		await balancer.edit((desk, ctx) => desk.cancelWaiting({ id: row!.id }, ctx));
		// It asks again within half a minute, and hears that it is over.
		const card = await w.card(hers, ended, "its end", place);
		assert.equal(card.runs[0]!.state, "stopped");
		assert.equal(card.runs[0]!.text, "a person cancelled it");
		assert.deepEqual(await balancer.waiting(), []);
	},
);

it("asks a session how a run ended when nobody said", { timeout: 300_000 }, async () => {
	w = await world([]);
	const session = await w.session("S");
	const auto = await w.automation({ act: { kind: "message", to: session, toName: "S", text: "Hi" } });
	await w.past(auto, 90 * MINUTE);
	await w.poke();
	const { runs } = await w.card(auto, ended, "the run");
	await w.asServer(async (ctx) => (await ctx.get(Store, {})).reopen({ id: runs[0]!.id }, ctx));
	await w.restart();
	const card = await w.asServer(async () => {
		for (;;) {
			const card = await w.card(auto, () => true, "it");
			if (ended(card)) return card;
			await new Promise((resolve) => setTimeout(resolve, 2_000));
		}
	});
	assert.deepEqual([card.runs[0]!.state, card.runs[0]!.text], ["done", "Done."]);
});
