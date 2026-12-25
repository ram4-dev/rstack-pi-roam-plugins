// A loan ends by itself: with Pi on, with Pi started again meanwhile, and with Pi off when its hour came.
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { loanLeft } from "../limits.ts";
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

it("one it opens has it no longer than it does", async () => {
	const place = await w.place("Lending");
	const s = await w.session("Opener", ["ok"], place);
	await w.role(s, "editor", place);
	await w.cut(s);
	process.env.RAM4_SERVER_ACCESS_LOAN_MS = "6000";
	await lend(s);
	const until = Date.now() + 6_000;
	const child = await w.session("Child", ["ok"], place);
	const grandchild = await w.session("Grandchild", ["ok"], place);
	await eventually("told as lent", async () => (await w.row(child)).chosen === "lent");
	assert.deepEqual([await w.may(child), await w.may(grandchild)], [true, true]);
	await eventually(
		"all ended",
		async () => !(await Promise.all([s, child, grandchild].map((one) => w.may(one)))).some(Boolean),
		until - Date.now() + 2_500,
	);
	assert.equal(
		(await w.view()).log.some(({ act, name }) => act === "heirLent" && name === "Child"),
		true,
	);
});

it("a clock set back gives no more of it", async () => {
	const s = await w.session("Clock");
	await w.cut(s);
	process.env.RAM4_SERVER_ACCESS_LOAN_MS = "4000";
	await lend(s);
	const real = Date.now;
	try {
		// Behind the loan's beginning, and then only a little behind.
		Date.now = () => real() - 3_000;
		await eventually("it ended", async () => !(await w.may(s)), 5_500);
	} finally {
		Date.now = real;
	}
	assert.equal(loanLeft({ since: 1_000, until: 5_000, spent: 0 }, 900), 0);
	assert.equal(loanLeft({ since: 1_000, until: 5_000, spent: 3_500 }, 1_100), 500);
	assert.equal(loanLeft({ since: 1_000, until: 5_000, spent: 0 }, 4_000), 1_000);
});
