// With Balancer set up, a person's automation opens its session where it says, and waits while no machine takes it.
// And the end of a run nobody told: the clock asks its session.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { idOf, withTicks } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import type { Card } from "../contract.ts";
import { Store } from "../store.ts";
import { BALANCER, MINUTE, type World, world } from "./world.ts";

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
