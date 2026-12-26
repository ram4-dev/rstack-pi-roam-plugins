// Turned off and on, as its person does in Plugins: never worse than without it, and nobody is locked out.
import assert from "node:assert/strict";
import { after, it } from "node:test";
import { until } from "@earendil-works/pi-roam/v1";
import { Machines } from "@earendil-works/pi-roam/v1/environments";
import { bash, eventually, pause, world } from "./world.ts";

it("comes turned off; turned off again, what was taken stays taken, its person keeps the machine, and new ones are as Pi makes them", async () => {
	const w = await world([], true);
	after(() => w.close());
	const before = await w.session("Before");
	assert.equal(await w.may(before), true);
	await w.switch(true);
	await pause(1_000);
	// Turning it on takes nothing from anybody.
	assert.equal(await w.may(before), true);
	const out = await w.session("Out");
	await w.inPi(out, "none");
	const s = await w.session("Taken", [bash(`echo x > ${w.file("off")}`), "ok"]);
	await w.cut(s);
	await w.cutAll();
	await w.switch(false);
	await w.turn(s);
	assert.equal(w.read("off"), null);
	assert.equal(await w.may(s), false);
	const access = await w.as(w.owner, async (ctx) => {
		const { machines } = await ctx.get(Machines, { workspace: s });
		return (await until(machines, (all) => all.rows.length > 0, ctx)).rows.find(({ machine }) => machine === w.device)
			?.access;
	});
	assert.equal(access, "use");
	const born = await w.session("Meanwhile");
	assert.equal(await w.may(born), true);
	await w.switch(true);
	await eventually("taken once it is on", async () => !(await w.may(born)));
	await w.restore();
	assert.deepEqual(await Promise.all([before, out, s, born].map((one) => w.may(one))), [true, false, false, true]);
	await w.give(s);
	// With nothing taken, nothing of it is left.
	await w.switch(false);
	assert.deepEqual(await Promise.all([before, out, s, born].map((one) => w.may(one))), [true, false, true, true]);
});
