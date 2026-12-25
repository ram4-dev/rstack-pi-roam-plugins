// How many there are changes nothing: Pi hands its sessions by pages of 50, and a cut must reach them all.
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { bash, eventually, pause, type World, world } from "./world.ts";

let w: World;
before(async () => {
	w = await world();
});
after(async () => {
	delete process.env.RAM4_SERVER_ACCESS_LOAN_MS;
	await w?.close();
});

let there = 0;
/** Two of each lot are in the archive while it is cut. */
for (const count of [10, 50, 51, 120, 300])
	it(`with ${count} sessions, some in the archive: cuts all, those that come after, and gives all back`, async () => {
		const made = await w.many(`S${count}`, count - there);
		there = count;
		const away = made.slice(0, 2);
		for (const session of away) await w.archive(session, true);
		const live = count - (made.length === 1 ? 1 : 2);
		await eventually("all are known", async () => (await w.view()).agents.length === live);

		const began = Date.now();
		await w.access((access, ctx) => access.cutAll({ lower: true }, ctx));
		const took = Date.now() - began;
		const rows = (await w.sessions()) as never[];
		assert.equal(rows.length, live);
		assert.equal((await Promise.all(rows.map((session) => w.may(session)))).filter(Boolean).length, 0);
		console.log(`» ${count}: cut in ${took} ms`);
		assert.ok(took < 15_000);
		const during = await w.view();
		assert.deepEqual(
			[during.whole, during.everyone.missing, during.agents.length, during.agents.filter(({ may }) => may).length],
			[true, [], live, 0],
		);

		// Out of the archive while it lasts, and new: without it before they run anything.
		for (const session of away) await w.archive(session, false);
		const born = await w.session(`New ${count}`, [bash(`echo x > ${w.file(`new${count}`)}`), "ok"]);
		await w.turn(born);
		assert.equal(w.read(`new${count}`), null);
		await eventually(
			"back without it",
			async () => !(await Promise.all(away.map((one) => w.may(one)))).some(Boolean),
		);

		// A loan ends as well, however many there are.
		process.env.RAM4_SERVER_ACCESS_LOAN_MS = "2500";
		await w.access((access, ctx) => access.lend({ session: born }, ctx));
		assert.equal(await w.may(born), true);
		await eventually("the loan ended", async () => !(await w.may(born)), 6_000);

		await w.access((access, ctx) => access.restore({}, ctx));
		await pause(300);
		const back = (await w.sessions()) as never[];
		assert.equal((await Promise.all(back.map((session) => w.may(session)))).filter(Boolean).length, back.length);
		await w.archive(born, true);
	});
