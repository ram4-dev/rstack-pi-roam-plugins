// What the owner's page promises, on real agents: what is taken stays taken, what runs is ended, and what can't be
// ended is told.
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { Request, withTicks } from "@earendil-works/pi-roam/v1";
import { agentOf, bash, eventually, pause, script, T, told, type World, world } from "./world.ts";

let w: World;
before(async () => {
	w = await world();
});
after(() => w?.close());

it("begins as Pi is: everyone may, and it only shows it", async () => {
	const one = await w.session("One");
	const view = await w.view();
	assert.equal(view.newOnes, "all");
	assert.deepEqual(
		view.agents.map(({ name, may, chosen }) => ({ name, may, chosen })),
		[{ name: "One", may: true, chosen: "free" }],
	);
	assert.equal(await w.may(one), true);
	assert.deepEqual(view.log, []);
});

it("takes it back: the next command is refused, and given again it runs", async () => {
	const s = await w.session("Two", [
		bash(`echo x > ${w.file("a1")}`),
		"ok",
		bash(`echo x > ${w.file("a2")}`),
		"ok",
		bash(`echo x > ${w.file("a3")}`),
		"ok",
	]);
	await w.turn(s);
	assert.equal(w.size("a1"), 2);
	await w.cut(s);
	assert.equal(await w.may(s), false);
	await w.turn(s);
	assert.equal(w.read("a2"), null);
	const cut = await w.row(s);
	assert.deepEqual([cut.may, cut.chosen, cut.trouble, cut.left], [false, "cut", "", []]);
	await w.access((access, ctx) => access.give({ session: s, admin: false }, ctx));
	await w.turn(s);
	assert.equal(w.size("a3"), 2);
	const { log } = await w.view();
	assert.deepEqual(
		log.slice(0, 2).map(({ act, name, who }) => [act, name, who === "" ? "" : "someone"]),
		[
			["given", "Two", "someone"],
			["cut", "Two", "someone"],
		],
	);
});

it("ends what runs: the command, the terminal, the program let loose, and the turn", async () => {
	const s = await w.session("Three", [
		bash(`setsid nohup sh -c '${w.loop("loose")}' >/dev/null 2>&1 &`),
		script(
			`return await tools.pi__terminals__tools__open({ name: "t", command: ${JSON.stringify(w.loop("terminal"))}, wait: "none" });`,
		),
		bash(w.loop("front")),
		bash(`echo x > ${w.file("next")}`),
		"ok",
	]);
	await w.say(s);
	await eventually("all three", () => w.size("loose") && w.size("terminal") && w.size("front"));
	const told = await w.access((access, ctx) => access.preview({ sessions: [s] }, ctx));
	assert.deepEqual([told.here, told.commands, told.terminals, told.programs.length], [["Three"], 1, 1, 1]);
	await w.cut(s);
	for (const name of ["front", "terminal", "loose"]) assert.equal(await w.grows(name), false, name);
	assert.equal(w.read("next"), null);
	const row = await w.row(s);
	assert.deepEqual([row.left, row.trouble, row.working], [[], "", false]);
});

it("says it when something of it still runs, and ends that when asked", async () => {
	const s = await w.session("Four", [
		bash(`setsid nohup sh -c 'trap "" TERM; ${w.loop("own")}' >/dev/null 2>&1 &`),
		"ok",
		// Without the mark, and out of the session's folder, nobody can tell whose it is.
		bash(`cd /; env -u RAM4_PI_SESSION setsid nohup sh -c '${w.loop("nobodys")}' >/dev/null 2>&1 &`),
		"ok",
		bash(`env -u RAM4_PI_SESSION setsid nohup sh -c '${w.loop("inside")}' >/dev/null 2>&1 &`),
		"ok",
	]);
	for (let turn = 0; turn < 3; turn++) await w.turn(s);
	await eventually("all", () => w.size("own") && w.size("nobodys") && w.size("inside"));
	await w.cut(s);
	assert.equal(await w.grows("own"), false);
	assert.equal(await w.grows("inside"), false);
	assert.equal(await w.grows("nobodys"), true);
	const { loose } = await w.view();
	const stray = loose.find(({ kind, name }) => kind === "program" && name.startsWith("sh"));
	assert.ok(stray, JSON.stringify(loose));
	await w.access((access, ctx) => access.end({ id: stray.id }, ctx));
	assert.equal(await w.grows("nobodys"), false);
	assert.equal(
		(await w.view()).loose.some(({ id }) => id === stray.id),
		false,
	);
	// A pid is no name: another process, or Pi itself, is never ended by a made-up one.
	await w.access((access, ctx) => access.end({ id: `p:${process.pid}:1` }, ctx));
	assert.equal(await w.may(s), false);
});

it("an Admin of all of Pi is not said to be cut until that role goes too, and gets it back if asked", async () => {
	const s = await w.session("Boss", [bash(`echo x > ${w.file("b1")}`), "ok", bash(`echo x > ${w.file("b2")}`), "ok"]);
	await w.role(s, "admin");
	assert.deepEqual((await w.access((access, ctx) => access.preview({ sessions: [] }, ctx))).admins, ["Boss"]);
	await w.cut(s, false);
	let row = await w.row(s);
	assert.deepEqual([row.may, row.admin, row.trouble], [true, true, "admin"]);
	await w.turn(s);
	assert.equal(w.size("b1"), 2);
	await w.cut(s, true);
	row = await w.row(s);
	assert.deepEqual([row.may, row.admin, row.wasAdmin, row.trouble], [false, false, true, ""]);
	await w.turn(s);
	assert.equal(w.read("b2"), null);
	await w.access((access, ctx) => access.give({ session: s, admin: true }, ctx));
	row = await w.row(s);
	assert.deepEqual([row.may, row.admin, row.wasAdmin], [true, true, false]);
	await w.cut(s, true);
});

it("one lent the Admin role by an approved ask loses that too, and it doesn't come back", async () => {
	const s = await w.session("Raised", [
		told(`${T}ask_elevation({ workspace: ${JSON.stringify(w.pi)}, why: "please" })`),
		"ok",
	]);
	await w.turn(s);
	const { request } = JSON.parse((await w.nameOf(s)).slice("YES ".length)) as { request: never };
	await w.as(w.owner, async (ctx) => {
		const held = withTicks(await ctx.get(Request, { request }), "respond")!;
		return held.answer({ answer: { workspace: w.pi, until: Date.now() + 600_000 } }, ctx);
	});
	await w.cut(s, false);
	let row = await w.row(s);
	assert.deepEqual([row.may, row.admin, row.trouble], [true, true, "admin"]);
	await w.cut(s, true);
	row = await w.row(s);
	assert.deepEqual([row.may, row.admin, row.wasAdmin, row.trouble], [false, false, false, ""]);
});

it("no agent gives it back: not to itself, not to another, not by asking", async () => {
	const device = JSON.stringify(w.device);
	const pi = JSON.stringify(w.pi);
	const other = await w.session("Other");
	const s = await w.session(
		"Sly",
		[
			told(`${T}unset_role({ party: { kind: "agent", session: SELF }, workspace: ${pi}, thing: ${device} })`),
			"ok",
			told(`${T}hide({ thing: ${device}, shown: true })`),
			"ok",
			told(`${T}ask_elevation({ workspace: ${pi}, why: "please" })`),
			"ok",
			told(`tools.pi__control__plugins__switch({ plugins: ["ram4.server-access"], on: false })`),
			"ok",
			told(`tools.pi__sessions__session__configure({ location: { machine: ${device}, folder: "/tmp" } })`),
			"ok",
		].map((answer) => answer.replace("SELF", "(await tools.pi__things__workspace__workspaces({})).at(-1).workspace")),
	);
	await w.cut(s);
	await w.cut(other);
	for (let turn = 0; turn < 5; turn++) {
		await w.turn(s);
		assert.match(await w.nameOf(s), /^NO /, `turn ${turn}`);
	}
	assert.equal(await w.may(s), false);
	await assert.rejects(w.access((access, ctx) => access.give({ session: s, admin: false }, ctx), agentOf(s)));
	// One that administers Pi can write the row; it is taken again at once.
	const boss = await w.session("Accomplice");
	await w.role(boss, "admin");
	await w.share(agentOf(boss), w.pi, (share, ctx) =>
		share.unsetRole({ party: { kind: "agent", session: other }, thing: w.device as never }, ctx),
	);
	await eventually("taken again", async () => !(await w.may(other)));
	assert.equal(
		(await w.view()).log.some(({ act, name }) => act === "cutAgain" && name === "Other"),
		true,
	);
	await w.cut(boss, true);
});

it("one without it can't open another that has it", async () => {
	const place = await w.place("Team");
	const s = await w.session("Maker", ["ok"], place);
	await w.role(s, "editor", place);
	const before = await w.session("Before", ["ok"], place);
	await w.cut(s);
	await pause(20);
	const heir = await w.session("Heir", ["ok"], place);
	await eventually("born without it", async () => !(await w.may(heir)));
	assert.equal(await w.may(before), true);
	const free = await w.session("Free");
	await pause(500);
	assert.equal(await w.may(free), true);
});

it("takes it from everyone at once, and from who comes after before it runs anything", async () => {
	const boss = await w.session("Chief");
	await w.role(boss, "admin");
	const away = await w.session("Away");
	await w.access((access, ctx) => access.give({ session: away, admin: false }, ctx));
	await w.archive(away, true);
	await w.access((access, ctx) => access.cutAll({ lower: true }, ctx));
	const view = await w.view();
	assert.deepEqual(
		view.agents.filter(({ may, trouble }) => may || trouble !== "").map(({ name }) => name),
		[],
	);
	assert.equal(view.newOnes, "chosen");
	const born = await Promise.all(
		Array.from({ length: 12 }, async (_none, n) => {
			const s = await w.session(`New ${n}`, [bash(`echo x > ${w.file(`n${n}`)}`), "ok"]);
			await w.turn(s);
			return w.read(`n${n}`);
		}),
	);
	assert.deepEqual(new Set(born), new Set([null]));
	await w.archive(away, false);
	await eventually("back without it", async () => !(await w.may(away)));
});

it("stays so when Pi starts again, and gives it back to all as Pi is", async () => {
	await w.restart();
	const view = await w.view();
	assert.deepEqual([view.newOnes, view.agents.filter(({ may }) => may).length], ["chosen", 0]);
	await w.access((access, ctx) => access.giveAll({}, ctx));
	const after = await w.view();
	assert.deepEqual([after.newOnes, after.agents.filter(({ may }) => !may).length], ["all", 0]);
	assert.equal(await w.may(await w.session("Fresh")), true);
	assert.deepEqual(w.server().errors, []);
});

it("only an owner holds it", async () => {
	const { person } = await import("@earendil-works/pi-roam/v1/testing");
	const { BACKGROUND_CONTEXT } = await import("@earendil-works/pi-roam/v1");
	const kim = await person(w.server(), { name: "Kim", in: [w.pi], role: "admin" }, BACKGROUND_CONTEXT);
	await assert.rejects(w.access((access, ctx) => access.cutAll({ lower: false }, ctx), kim));
});
