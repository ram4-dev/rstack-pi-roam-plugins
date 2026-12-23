// What happens to a Pi with data: this plugin installed under a crew at work, its captain moved into a workspace while
// it works, and everything a captain does from there on; with the real Captains.
import assert from "node:assert/strict";
import { cp, rm } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { owner, TEST_MODEL_PROVIDER, testServer } from "@earendil-works/pi-roam/v1/testing";
import { Spaces } from "../contract.ts";
import { busyUntil, NO_REAL, pi, ROOT, realPlugins } from "./real.ts";

const soon = async (what: string, ready: () => Promise<boolean>) => {
	for (const end = Date.now() + 40_000; !(await ready()); await new Promise((done) => setTimeout(done, 100)))
		if (Date.now() > end) throw new Error(`still waiting for ${what}`);
};

it("is installed on a Pi with data and takes a captain at work into a workspace", { skip: NO_REAL }, async () => {
	const real = await realPlugins();
	let t = await testServer(
		{ plugins: [real.captains, real.working, TEST_MODEL_PROVIDER], bases: "installed" },
		context,
	);
	try {
		const as = await owner(t, context);
		const w = await pi(() => t, as, context);
		const crewWork = busyUntil(real.at, "crew", "Informe: 12 pruebas pasan.");
		const crewModel = await w.modelOf("Crew", crewWork.script);
		const plot = await w.captain(w.root, "Plot Manager");
		const { id } = await plot.lead((work, ctx) => work.issue({ title: "Login" }, ctx));
		const start = (name: string, call: string, model: object) =>
			plot.lead((work, ctx) => work.start({ name, brief: "Trabaja.", issue: id, call, model }, ctx));
		const { session: worker } = await start("Worker", "1", crewModel);
		const working = async () =>
			(await plot.lead((work, ctx) => work.listCrew({}, ctx))).find((row) => row.session === worker)?.state;
		await soon("the crew at work", async () => (await working()) === "working");
		const loose = await w.session(w.root, "Suelta");

		const install = () =>
			cp(ROOT, join(t.userRoot, "pi-workspaces"), {
				recursive: true,
				filter: (path) => !/\/(node_modules|\.git)(\/|$)/.test(path),
			});
		// Installed as `pi-roam plugin install` and an apply do: nothing moves, nothing is made.
		await install();
		// An apply ends once every session's worker has the new plugins, and one at work waits for its turn's step: the
		// server and the pages have them before that.
		let applied = false;
		const applying = t.apply(context).then((result) => {
			applied = true;
			return result;
		});
		await soon("the server's part", async () =>
			w.asPerson(as, async (ctx) => (await ctx.get(Spaces, {})) !== undefined).catch(() => false),
		);
		assert.equal(applied, false, "the crew is still at work");
		assert.deepEqual(await w.path(worker), [w.root, plot.home, worker]);
		assert.equal(await working(), "working");

		const casa = await w.space("Casa");
		const trabajo = await w.space("Trabajo", "code", "violet");
		const hub = (await w.path(casa))[1]!;
		assert.equal((await w.path(trabajo))[1], hub, "one hub");

		// Moved at work: the crew goes on, and its report reaches its captain, which wakes.
		await w.move(w.root, plot.home, trabajo);
		await w.move(w.root, loose, casa);
		assert.deepEqual(await w.path(worker), [w.root, hub, trabajo, plot.home, worker]);
		assert.deepEqual(await w.path(loose), [w.root, hub, casa, loose]);
		assert.equal(await working(), "working", "the move stops nothing");
		crewWork.done();
		await applying;
		const { reports, issues } = await plot.book((book) => book.reports.length === 1);
		assert.deepEqual(
			reports.map(({ session, outcome, text }) => ({ session, outcome, text })),
			[{ session: worker, outcome: "answered", text: "Informe: 12 pruebas pasan." }],
		);
		assert.equal(issues[0]?.title, "Login");
		await soon("the captain's answer to the report", async () => (await w.answers(plot.session)).length > 0);

		// From there: another crew session, in the captain's place; and a captain made in a workspace leads its own.
		const { session: second } = await start("Segundo", "2", w.plain);
		assert.deepEqual((await w.path(second)).slice(0, -1), [w.root, hub, trabajo, plot.home]);
		await plot.book((book) => book.reports.some((report) => report.session === second));
		const hogar = await w.captain(casa, "Hogar", w.plain, "Cuida la casa.");
		assert.deepEqual(await w.path(hogar.session), [w.root, hub, casa, hogar.home, hogar.session]);
		await soon("its first answer", async () => (await w.answers(hogar.session)).length > 0);
		const { session: helper } = await hogar.lead((work, ctx) =>
			work.start({ name: "Compras", brief: "Anota.", call: "1", model: w.plain }, ctx),
		);
		await hogar.book((book) => book.reports.some((report) => report.session === helper));

		// Archived at work, it waits; restored and reached, it goes on and reports.
		const pausedWork = busyUntil(real.at, "paused", "Sigo después del archivo.");
		const { session: paused } = await start("Pausa", "3", await w.modelOf("Paused", pausedWork.script));
		await soon("the third at work", async () =>
			(await plot.lead((work, ctx) => work.listCrew({}, ctx))).some(
				(row) => row.session === paused && row.state === "working",
			),
		);
		await w.archive(hub, trabajo, true);
		await assert.rejects(w.path(paused));
		await w.archive(hub, trabajo, false);
		pausedWork.done();
		// Pi starts a restored session's worker once somebody reaches the session: a person opening it, its captain.
		await w.answers(paused);
		const back = await plot.book((book) => book.reports.some((report) => report.session === paused));
		assert.deepEqual(
			back.reports.filter((report) => report.session === paused).map(({ outcome }) => outcome),
			["answered"],
		);

		const known = t.errors.filter((error) => !JSON.stringify(error).includes("delivery_failed"));
		assert.deepEqual(known, [], "but what was on its way to the archived sessions");

		// A restart later, all of it is where it was.
		t = await t.restart(context);
		assert.deepEqual(await w.path(second), [w.root, hub, trabajo, plot.home, second]);
		assert.equal((await plot.book()).reports.length, 3);
		assert.equal((await plot.lead((work, ctx) => work.listCrew({}, ctx))).length, 3);

		// Taken away, everything stays where it is and goes on; installed again, the spaces are there as they were.
		await rm(join(t.userRoot, "pi-workspaces"), { recursive: true });
		t = await t.restart(context);
		assert.deepEqual(await w.path(second), [w.root, hub, trabajo, plot.home, second]);
		const { session: without } = await start("Sin el plugin", "4", w.plain);
		await plot.book((book) => book.reports.some((report) => report.session === without));
		await install();
		t = await t.restart(context);
		assert.equal((await w.path(await w.space("Estudio")))[1], hub);
		assert.deepEqual(t.errors, []);
	} finally {
		await t.close(context);
		await real.remove();
	}
});
