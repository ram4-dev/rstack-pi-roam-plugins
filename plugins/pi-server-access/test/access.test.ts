// What the owner's page promises, on real agents: what is taken stays taken, what runs is ended, and what can't be
// ended is told.
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { Request, ShareList, until as untilOf, withTicks } from "@earendil-works/pi-roam/v1";
import { SessionTerminals } from "../terminals.ts";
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
	await w.settled(s);
	for (const name of ["front", "terminal", "loose"]) assert.equal(await w.grows(name), false, name);
	assert.equal(w.read("next"), null);
	const row = await w.row(s);
	assert.deepEqual([row.left, row.trouble, row.working], [[], "", false]);
});

it("ends only what its agents surely started: what may be a person's is shown, and ended when asked", async () => {
	const s = await w.session("Four", [
		bash(`setsid nohup sh -c 'trap "" TERM; ${w.loop("own")}' >/dev/null 2>&1 &`),
		"ok",
		// As a person's own would be: without the mark, in the session's folder and out of it.
		bash(`env -u RAM4_PI_SESSION setsid nohup sh -c '${w.loop("inside")}' >/dev/null 2>&1 &`),
		"ok",
		bash(`cd /; env -u RAM4_PI_SESSION setsid nohup sh -c '${w.loop("outside")}' >/dev/null 2>&1 &`),
		"ok",
	]);
	for (let turn = 0; turn < 3; turn++) await w.turn(s);
	// A terminal that the person opened in that session.
	await w.as(w.owner, async (ctx) => {
		const { rows } = await untilOf((await ctx.get(SessionTerminals, { session: s })).terminals, () => true, ctx);
		assert.equal(rows.length, 0);
		const held = await ctx.get(SessionTerminals, { session: s });
		await held.open({ at: { machine: w.device as never }, name: "mine", size: { cols: 80, rows: 24 } }, ctx);
	});
	await eventually("all", () => w.size("own") && w.size("inside") && w.size("outside"));
	await w.cut(s);
	await w.settled(s);
	assert.equal(await w.grows("own"), false);
	assert.equal(await w.grows("inside"), true);
	assert.equal(await w.grows("outside"), true);
	const { loose, agents } = await w.view();
	const row = agents.find(({ session }) => session === s)!;
	assert.deepEqual(
		row.left.map(({ kind, name, sure }) => [kind, name, sure]),
		[["terminal", "mine", false]],
	);
	const strays = loose.filter(({ kind, name }) => kind === "program" && name.startsWith("sh"));
	assert.equal(strays.length, 2, JSON.stringify(loose));
	for (const { id } of [...strays, ...row.left]) await w.access((access, ctx) => access.end({ id }, ctx));
	assert.deepEqual([await w.grows("inside"), await w.grows("outside")], [false, false]);
	const after = await w.view();
	assert.equal(
		after.loose.some(({ id }) => strays.some((stray) => stray.id === id)),
		false,
	);
	assert.deepEqual(after.agents.find(({ session }) => session === s)!.left, []);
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
	// Cutting one tells which others it could have opened, and takes it from them too if asked.
	const other = await w.place("Other team");
	const [older, maker] = [await w.session("Older", ["ok"], other), await w.session("Second maker", ["ok"], other)];
	await w.role(maker, "editor", other);
	const child = await w.session("Its child", ["ok"], other);
	await eventually("known", async () => (await w.view()).agents.some(({ session }) => session === child));
	const { opened } = await w.access((access, ctx) => access.preview({ sessions: [maker] }, ctx));
	assert.deepEqual(opened, [{ session: child, name: "Its child" }]);
	await w.access((access, ctx) => access.cut({ sessions: [maker, child], lower: false }, ctx));
	assert.deepEqual([await w.may(maker), await w.may(child), await w.may(older)], [false, false, true]);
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

it("stays so when Pi starts again, and undone leaves exactly what there was before", async () => {
	await w.restart();
	const during = await w.view();
	assert.equal(during.everyone.at > 0, true);
	assert.deepEqual([during.newOnes, during.agents.filter(({ may }) => may).length], ["chosen", 0]);
	await w.access((access, ctx) => access.restore({}, ctx));
	const after = await w.view();
	assert.deepEqual([after.newOnes, after.everyone.at], ["all", 0]);
	const had = (name: string) => after.agents.find((agent) => agent.name === name)!;
	// Cut one by one before, and those a cut one could have opened.
	for (const name of ["Three", "Four", "Boss", "Maker", "Heir"]) assert.equal(had(name).may, false, name);
	for (const name of ["One", "Two", "Before", "Free", "Away", "New 3", "Chief"])
		assert.equal(had(name).may, true, name);
	assert.deepEqual([had("Chief").admin, had("Boss").admin, had("Boss").wasAdmin], [true, false, true]);
	assert.equal(await w.may(await w.session("Fresh")), true);
	await w.access((access, ctx) => access.giveAll({}, ctx));
	assert.deepEqual(
		(await w.view()).agents.filter(({ may }) => !may),
		[],
	);
	assert.deepEqual(w.server().errors, []);
});

it("gives no more than there was: kept out some other way, a role of its own, a loan, the archive, a choice meanwhile", async () => {
	const [out, own, lent, away, picked, born] = [
		await w.session("Out"),
		await w.session("Own"),
		await w.session("Lent"),
		await w.session("Gone"),
		await w.session("Picked"),
		"Born",
	];
	const thing = w.device as never;
	const set = (session: typeof out, role: "none" | "editor") =>
		w.share(w.owner, w.pi, (share, ctx) => share.setRole({ party: { kind: "agent", session }, role, thing }, ctx));
	await set(out, "none");
	await set(own, "editor");
	await w.cut(lent);
	await w.access((access, ctx) => access.lend({ session: lent }, ctx));
	const until = (await w.row(lent)).until;
	await w.cut(picked);
	await w.access((access, ctx) => access.cutAll({ lower: true }, ctx));
	const first = (await w.view()).everyone.at;
	// A second time, what there was before the first is still what counts.
	await w.access((access, ctx) => access.cutAll({ lower: true }, ctx));
	await w.access((access, ctx) => access.give({ session: picked, admin: false }, ctx));
	await assert.rejects(w.access((access, ctx) => access.setNew({ newOnes: "all" }, ctx)));
	await assert.rejects(w.access((access, ctx) => access.giveAll({}, ctx)));
	const fresh = await w.session(born);
	await eventually("born without it", async () => !(await w.may(fresh)));
	await w.archive(away, true);
	assert.equal((await w.view()).everyone.at, first);
	await w.access((access, ctx) => access.restore({}, ctx));
	assert.deepEqual(await Promise.all([out, own, lent, picked, fresh].map((session) => w.may(session))), [
		false,
		true,
		true,
		true,
		true,
	]);
	const row = await w.row(lent);
	assert.deepEqual([row.chosen, row.until], ["lent", until]);
	const role = await w.share(w.owner, w.pi, async (_share, ctx) => {
		const { list } = await ctx.get(ShareList, { workspace: w.pi, thing });
		const { rows } = await untilOf(list, () => true, ctx);
		return rows.find(({ party }) => party.kind === "agent" && party.session === own)?.set;
	});
	assert.equal(role, "editor");
	await w.archive(away, false);
	await eventually("back with it", () => w.may(away));
	await pause(500);
	assert.equal(await w.may(out), false);
});

it("only an owner holds it", async () => {
	const { person } = await import("@earendil-works/pi-roam/v1/testing");
	const { BACKGROUND_CONTEXT } = await import("@earendil-works/pi-roam/v1");
	const kim = await person(w.server(), { name: "Kim", in: [w.pi], role: "admin" }, BACKGROUND_CONTEXT);
	await assert.rejects(w.access((access, ctx) => access.cutAll({ lower: false }, ctx), kim));
});
