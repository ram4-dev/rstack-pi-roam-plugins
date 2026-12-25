// A loan ends by itself: with Pi on, with Pi started again meanwhile, and with Pi off when its hour came.
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { bash, eventually, pause, type World, world } from "./world.ts";

let w: World;
before(async () => {
	process.env.RAM4_SERVER_ACCESS_LOAN_MS = "4000";
	w = await world();
});
after(async () => {
	delete process.env.RAM4_SERVER_ACCESS_LOAN_MS;
	await w?.close();
});
const lend = (session: Parameters<World["cut"]>[0]) => w.access((access, ctx) => access.lend({ session }, ctx));

it("ends, and with it what it runs", async () => {
	const s = await w.session("Lent", [bash(w.loop("lent")), "ok"]);
	await w.cut(s);
	await lend(s);
	assert.equal(await w.may(s), true);
	await w.say(s);
	await eventually("it runs", () => w.size("lent"));
	await eventually("it ended", async () => !(await w.may(s)), 8_000);
	await eventually("stopped", async () => !(await w.grows("lent")), 10_000);
	const { log } = await w.view();
	assert.deepEqual([log[0]?.act, log[0]?.who], ["loanOver", ""]);
});

it("ends though Pi started again meanwhile", async () => {
	const s = await w.session("Across");
	await w.cut(s);
	process.env.RAM4_SERVER_ACCESS_LOAN_MS = "12000";
	await lend(s);
	const lentAt = Date.now();
	await w.restart();
	assert.equal(await w.may(s), true);
	assert.ok(Date.now() - lentAt < 12_000, "the restart took longer than the loan");
	await eventually("it ended", async () => !(await w.may(s)), 15_000);
	assert.ok(Date.now() - lentAt >= 11_900);
});

it("ends as Pi starts, when it was off at its hour", async () => {
	const s = await w.session("Slept");
	await w.cut(s);
	process.env.RAM4_SERVER_ACCESS_LOAN_MS = "4000";
	await lend(s);
	const over = Date.now() + 4_000;
	await w.stop();
	assert.ok(Date.now() < over, "Pi stopped after the loan's end");
	await pause(over - Date.now() + 200);
	await w.restart();
	await eventually("it ended", async () => !(await w.may(s)), 5_000);
	const { log, agents } = await w.view();
	assert.equal(agents.find(({ session }) => session === s)?.chosen, "cut");
	assert.deepEqual([log[0]?.act, log[0]?.name], ["loanOver", "Slept"]);
});
