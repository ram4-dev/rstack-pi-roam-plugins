// Turned off and on, as its person does in Plugins: never worse than without it, and nobody is locked out.
import assert from "node:assert/strict";
import { after, it } from "node:test";
import { until } from "@earendil-works/pi-roam/v1";
import { Machines } from "@earendil-works/pi-roam/v1/environments";
import { bash, eventually, world } from "./world.ts";

it("comes turned off; turned off again: what was taken stays taken, its person keeps the machine, and new ones are as Pi makes them", async () => {
	const w = await world([], true);
	after(() => w.close());
	assert.equal(await w.may(await w.session("Before")), true);
	await w.switch(true);
	const s = await w.session("Taken", [bash(`echo x > ${w.file("off")}`), "ok"]);
	await w.access((access, ctx) => access.setNew({ newOnes: "chosen" }, ctx));
	await w.cut(s);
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
	// Taken out for good, its person first gives it back to all, and nothing of it is left.
	await w.access((access, ctx) => access.giveAll({}, ctx));
	await w.switch(false);
	assert.deepEqual([await w.may(s), await w.may(born)], [true, true]);
});
