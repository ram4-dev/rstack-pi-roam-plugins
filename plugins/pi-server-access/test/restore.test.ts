// It gives back what one had when it was cut, no less and no more, and only when a person presses.
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import {
	AllPeople,
	BACKGROUND_CONTEXT,
	type SessionId,
	ShareList,
	until,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { person } from "@earendil-works/pi-roam/v1/testing";
import { eventually, pause, T, told, type World, world } from "./world.ts";

let w: World;
before(async () => {
	w = await world();
});
after(() => w?.close());
/** Longer than what looks after everything takes to go round. */
const ROUND_MS = 16_500;
const mays = (sessions: readonly SessionId[]) => Promise.all(sessions.map((session) => w.may(session)));
/** One that is made and settled: Pi archives no other. */
const settled = async (name: string, workspace = w.pi) => {
	const session = await w.session(name, ["ok", "ok"], workspace);
	await w.turn(session);
	return session;
};
const rowOnMachine = (session: SessionId) =>
	w.as(w.owner, async (ctx) => {
		const { list } = await ctx.get(ShareList, { workspace: w.pi, thing: w.device as never });
		const { rows } = await until(list, () => true, ctx);
		return rows.find(({ party }) => party.kind === "agent" && party.session === session)?.set;
	});

it("one kept out in Pi is never let in: not by itself, not by giving back, not after it was given back", async () => {
	const out = await w.session("Out");
	await w.inPi(out, "none");
	const other = await w.session("Other");
	await w.cut(other);
	await pause(ROUND_MS);
	assert.equal(await w.may(out), false);
	await w.give(other);
	await w.inPi(other, "none");
	await w.session("Stir");
	await pause(ROUND_MS);
	assert.deepEqual(await mays([out, other]), [false, false]);
	await w.cutAll();
	await w.cutAll();
	assert.equal((await w.row(out)).how, "denied");
	await assert.rejects(w.give(out));
	await w.restore();
	await pause(ROUND_MS);
	assert.deepEqual(await mays([out, other]), [false, false]);
	await w.inPi(other, "unset");
});

it("each has again its own role, its Admin role and nothing else; twice cut, the first note counts", async () => {
	const [own, boss, plain] = [await w.session("Own"), await w.session("Boss"), await w.session("Plain")];
	await w.inPi(own, "editor");
	await w.role(boss, "admin");
	await w.cutAll(false);
	assert.deepEqual((await w.view()).everyone.missing, ["Boss"]);
	await w.cutAll();
	await w.cutAll();
	const during = await w.view();
	assert.deepEqual([during.everyone.missing, during.everyone.admins], [[], ["Boss"]]);
	assert.deepEqual(await mays([own, boss, plain]), [false, false, false]);
	await w.restore();
	assert.deepEqual(await mays([own, boss, plain]), [true, true, true]);
	assert.equal(await rowOnMachine(own), "editor");
	assert.equal(await rowOnMachine(plain), undefined);
	assert.equal((await w.row(boss)).admin, true);
	assert.equal(
		(await w.view()).agents.every(({ how }) => how === "free"),
		true,
	);
	// One by one, the same.
	await w.cut(boss, true);
	assert.deepEqual([(await w.row(boss)).admin, await w.may(boss)], [false, false]);
	await w.give(boss);
	assert.equal((await w.row(boss)).admin, true);
	await w.cut(boss, true);
});

it("what is given in Pi while all are cut is taken again and logged, and not given back: each has what it had", async () => {
	const [let_, raised, seen] = [await w.session("Let in"), await w.session("Raised"), await w.session("Seen")];
	await w.role(raised, "admin");
	await w.cutAll();
	await w.inPi(let_, "editor");
	await eventually("taken again", async () => !(await w.may(let_)));
	await w.role(seen, "admin");
	await eventually("told", async () => (await w.row(seen)).trouble === "admin");
	await w.restore();
	assert.deepEqual([await w.may(let_), await rowOnMachine(let_)], [true, undefined]);
	const { log, agents } = await w.view();
	assert.equal(agents.find(({ session }) => session === raised)?.admin, true);
	for (const [act, name] of [
		["cutAgain", "Let in"],
		["changed", "Seen"],
		["adminBack", "Raised"],
	])
		assert.equal(
			log.some((row) => row.act === act && row.name === name),
			true,
			act,
		);
	await w.cut(seen, true);
	await w.cut(raised, true);
});

it("one opened by a cut one stays without it, though who opened it went to the archive", async () => {
	const place = await w.place("Team");
	const opens = told(`tools.pi__sessions__session__make({ workspace: ${JSON.stringify(place)}, name: "Child" })`);
	const mother = await w.session("Mother", ["ok", opens, "ok"], place);
	await w.role(mother, "editor", place);
	await w.turn(mother);
	await w.cut(mother);
	await w.cutAll();
	await w.turn(mother);
	const find = async () => (await w.view()).agents.find(({ name }) => name === "Child");
	await eventually("the child", find);
	const child = (await find())!;
	assert.equal(child.may, false);
	await w.archive(mother, true, place);
	await w.restore();
	await pause(ROUND_MS);
	const row = (await find())!;
	assert.deepEqual([row.may, row.how, row.opener !== ""], [false, "heir", true]);
	// Its person may give it back, and that holds while others are cut, after a restart too.
	await w.give(child.session);
	await w.restart();
	await pause(ROUND_MS);
	assert.equal(await w.may(child.session), true);
});

it("the archive loses nothing, and says what it left: before, during and again", async () => {
	const [old, boss, during] = [await settled("Old"), await settled("Old boss"), await settled("During")];
	await w.role(boss, "admin");
	await w.archive(old, true);
	await w.archive(boss, true);
	await w.cutAll();
	await w.archive(old, false);
	await eventually("cut as it comes back", async () => !(await w.may(old)));
	await w.archive(boss, false);
	await eventually("told that it isn't cut", async () => (await w.view()).everyone.missing.includes("Old boss"));
	await w.cutAll();
	assert.deepEqual((await w.view()).everyone.admins, ["Old boss"]);
	const born = await settled("Born");
	for (const one of [old, boss, during, born]) await w.archive(one, true);
	assert.deepEqual([...(await w.view()).everyone.away].sort(), ["Born", "During", "Old", "Old boss"]);
	await w.restore();
	for (const one of [old, boss, during, born]) await w.archive(one, false);
	await pause(ROUND_MS);
	// Nothing is given by itself: each says why, and its button gives all it had.
	assert.deepEqual(await mays([old, boss, during, born]), [false, false, false, false]);
	assert.deepEqual([(await w.row(old)).how, (await w.row(boss)).lowered], ["away", true]);
	for (const one of [old, boss, during, born]) await w.give(one);
	assert.deepEqual(await mays([old, boss, during, born]), [true, true, true, true]);
	assert.equal((await w.row(boss)).admin, true);
	await w.cut(boss, true);
});

it("given back and cut by hand while all are cut, it stays cut", async () => {
	const [a, b] = [await w.session("A"), await w.session("B")];
	await w.cutAll();
	await w.give(a);
	await w.give(b);
	assert.equal((await w.row(b)).how, "given");
	await pause(ROUND_MS);
	assert.deepEqual(await mays([a, b]), [true, true]);
	await w.cut(a);
	await w.restore();
	assert.deepEqual(await mays([a, b]), [false, true]);
	await w.give(a);
});

it("kept out in Pi before, whoever lets it in while all are cut: it is kept out when all is given back", async () => {
	const all = [await w.session("Denied"), await w.session("Denied, role"), await w.session("Denied, Admin")];
	for (const one of all) await w.inPi(one, "none");
	await w.cutAll();
	assert.equal((await w.row(all[0]!)).how, "denied");
	for (const [at, role] of (["unset", "editor", "admin"] as const).entries()) await w.inPi(all[at]!, role);
	await eventually("cut", async () => !(await mays(all)).some(Boolean));
	await w.restore();
	await pause(ROUND_MS);
	assert.deepEqual(await mays(all), [false, false, false]);
	// What its person says afterwards stands.
	await w.inPi(all[0]!, "unset");
	await pause(ROUND_MS);
	assert.equal(await w.may(all[0]!), true);
});

it("one born while all are cut is as Pi makes it, whatever it was given meanwhile, and one kept out meanwhile stays so", async () => {
	const place = await w.place("Nursery");
	await w.cutAll();
	const [born, raised] = [await w.session("Born", ["ok"], place), await w.session("Born, raised", ["ok"], place)];
	await eventually("cut", async () => !(await mays([born, raised])).some(Boolean));
	await w.inPi(raised, "editor");
	await eventually("cut again", async () => !(await w.may(raised)));
	await w.restore();
	assert.deepEqual(await mays([born, raised]), [true, true]);
	assert.equal(await rowOnMachine(raised), undefined);
});

it("cut by hand while all are cut, one that still had it stays cut when all is given back", async () => {
	const boss = await w.session("Still in");
	await w.role(boss, "admin");
	await w.cutAll(false);
	assert.equal((await w.view()).everyone.missing.includes("Still in"), true);
	await w.cut(boss, true);
	assert.equal((await w.view()).everyone.stay.includes("Still in"), true);
	await w.restore();
	assert.deepEqual([await w.may(boss), (await w.row(boss)).how], [false, "one"]);
	await w.give(boss);
	assert.deepEqual([await w.may(boss), (await w.row(boss)).admin], [true, true]);
	await w.cut(boss, true);
});

it("moved while all are cut, it is given back all the same", async () => {
	const place = await w.place("Elsewhere");
	const [a, b] = [await w.session("Moved"), await w.session("Moved, cut")];
	await w.cut(b);
	await w.cutAll();
	for (const workspace of [a, b])
		await w.as(w.owner, async (ctx) =>
			withTicks(await ctx.get(Workspace, { workspace: w.pi }), "move")!.moveWorkspace({ workspace, to: place }, ctx),
		);
	await pause(1_000);
	assert.deepEqual(await mays([a, b]), [false, false]);
	await w.restore();
	assert.deepEqual(await mays([a, b]), [true, false]);
	await w.give(b);
});

it("two owners at once, and Pi stopped in the middle: given back, all is as it was", async () => {
	const kim = await person(w.server(), { name: "Kim", in: [w.pi], role: "admin" }, BACKGROUND_CONTEXT);
	await w.as(w.owner, async (ctx) =>
		(await ctx.get(AllPeople, {})).setOwner({ person: kim.person, owner: true }, ctx),
	);
	const all: SessionId[] = [];
	for (let n = 0; n < 12; n++) all.push(await w.session(`S${n}`));
	await w.cut(all[0]!);
	await w.inPi(all[1]!, "none");
	await w.role(all[2]!, "admin");
	const was = await mays(all);
	const byKim = (what: "cutAll" | "restore") =>
		w.access(
			(access, ctx) => (what === "cutAll" ? access.cutAll({ lower: true }, ctx) : access.restore({}, ctx)),
			kim,
		);
	for (let round = 0; round < 3; round++) {
		await Promise.allSettled([
			w.cutAll(),
			byKim("cutAll"),
			w.restore(),
			byKim("cutAll"),
			byKim("restore"),
			w.restore(),
		]);
		await w.restore();
		assert.deepEqual(await mays(all), was, `round ${round}`);
		assert.equal((await w.row(all[2]!)).admin, true);
	}
	for (const [what, ms] of [
		["cutAll", 60],
		["cutAll", 160],
		["restore", 4],
		["restore", 12],
		["restore", 25],
	] as const) {
		if (what === "restore") await w.cutAll();
		void w[what]().catch(() => undefined);
		await pause(ms);
		await w.stop();
		await w.restart();
		await w.view();
		await w.restore();
		// Pi stopped before the role was taken along: pressed or not, it has it.
		assert.deepEqual(await mays(all), was, `${what}, stopped after ${ms} ms`);
		assert.equal((await w.row(all[2]!)).admin, true, `${what}, stopped after ${ms} ms`);
	}
	assert.deepEqual(w.server().errors, []);
});

it("an agent that gives another its access back gets nowhere", async () => {
	const helped = `(await tools.pi__things__workspace__workspaces({})).find((row) => row.name === "Helped").workspace`;
	const at = `workspace: ${JSON.stringify(w.pi)}, thing: ${JSON.stringify(w.device)}`;
	const boss = await w.session("Accomplice", [
		told(`${T}unset_role({ party: { kind: "agent", session: ${helped} }, ${at} })`),
		"ok",
		told(`${T}set_role({ party: { kind: "agent", session: ${helped} }, role: "editor", ${at} })`),
		"ok",
	]);
	const other = await w.session("Helped");
	await w.role(boss, "admin");
	await w.cut(other);
	for (let turn = 0; turn < 2; turn++) {
		await w.turn(boss);
		assert.match(await w.nameOf(boss), /^YES /);
		await eventually("taken again", async () => !(await w.may(other)), 5_000);
	}
	assert.equal(
		(await w.view()).log.some(({ act, name }) => act === "cutAgain" && name === "Helped"),
		true,
	);
	await w.give(other);
	assert.equal(await rowOnMachine(other), undefined);
});
