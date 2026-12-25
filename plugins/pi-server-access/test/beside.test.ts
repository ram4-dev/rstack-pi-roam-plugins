// With the real Collies and Balancer of this repository.
import assert from "node:assert/strict";
import { cp, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { idOf, type SessionId, ThingsList, until, type WorkspaceId, withTicks } from "@earendil-works/pi-roam/v1";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { agentOf, copyPlugin, eventually, ROOT, type World, world } from "./world.ts";

const beside = (name: string) => join(ROOT, "..", name);
// Their own packages type them, not this one.
const { Captain, LogbookKind } = await import(beside("pi-captains/contract.ts"));
const { BalancerKind } = await import(beside("pi-balancer/contract.ts"));
const { shared, TestMachine } = await import(beside("pi-captains/test/machines/contract.ts"));

type Say = Record<string, (args: object, ctx: object) => Promise<Record<string, string>>>;

let w: World;
let folder: string;
let shop: string;
type Collie = { readonly home: WorkspaceId; readonly session: SessionId; readonly book: never };
let collie: Collie;

before(async () => {
	folder = await realpath(await mkdtemp(join(tmpdir(), "sb-")));
	shared.captainsTestMachines = { home: folder, how: new Map() };
	await cp(beside("pi-captains/test/machines"), join(folder, "test-machines"), { recursive: true });
	for (const name of ["pi-captains", "pi-balancer"]) await copyPlugin(beside(name), join(folder, name));
	w = await world(["test-machines", "pi-captains", "pi-balancer"].map((name) => join(folder, name)));
	const by = { kind: "person", person: w.owner.person } as const;
	shop = await w.asServer(async (ctx) => {
		const made = { workspace: w.pi, name: "Shop", input: {}, by } as never;
		return (await makeThing(await ctx.get(Things, {}), TestMachine, made, ctx)).thing as string;
	});
	shared.captainsTestMachines.how.set(shop, "works");
	const model = await w.model("Collie", ["ok"]);
	collie = await w.asServer(async (ctx) => {
		const input = { mission: "", model, machine: shop, folder } as never;
		const made = { workspace: w.pi, name: "Collie", input, by } as never;
		const { workspace: home } = await makeWorkspace(await ctx.get(Things, {}), Captain as never, made, ctx);
		const { list } = await ctx.get(ThingsList, { workspace: home, kind: LogbookKind.name, from: "" });
		const book = idOf(LogbookKind, (await until(list, (all) => all.rows.length > 0, ctx)).rows[0]!) as never;
		const held = (await ctx.get(LogbookKind.contract, { workspace: home, thing: book })) as never;
		const read = withTicks(held, "read" as never) as never as { book: never };
		const now = await until(read.book as never, (all: { captain: SessionId | null }) => all.captain !== null, ctx);
		return { home, session: (now as { captain: SessionId }).captain, book };
	});
});
after(async () => {
	await w?.close();
	await rm(folder, { recursive: true, force: true });
});

let calls = 0;
/** The collie opens a session of its flock, by its own tool. */
const start = (machine = shop): Promise<SessionId> =>
	w.as(agentOf(collie.session), async (ctx) => {
		const held = (await ctx.get(LogbookKind.contract, { workspace: collie.session, thing: collie.book })) as never;
		const work = withTicks(held, "work" as never) as never as Say;
		const call = `c${calls++}`;
		return (await work.start!({ name: `Sheep ${call}`, brief: "Work.", call, machine }, ctx)).session as SessionId;
	});

it("a collie that administered Pi loses that and the machine, and still leads its flock elsewhere", async () => {
	await w.role(collie.session, "admin");
	await w.access((access, ctx) => access.cutAll({ lower: true }, ctx));
	const row = await w.row(collie.session);
	assert.deepEqual([row.may, row.admin, row.wasAdmin, row.trouble], [false, false, true, ""]);
	const sheep = await start();
	await eventually("born without it", async () => !(await w.may(sheep)));
	// Collies lets it open one on this machine too: that one can't run a command there.
	const here = await start(w.device);
	await eventually("born without it", async () => !(await w.may(here)));
	await w.access((access, ctx) => access.restore({}, ctx));
	assert.equal(await w.may(sheep), true);
	assert.equal((await w.row(collie.session)).admin, true);
});

it("what a collie without it opens has none either, though new ones do", async () => {
	await w.cut(collie.session);
	const sheep = await start();
	await eventually("born without it", async () => !(await w.may(sheep)));
	assert.equal(await w.may(await w.session("Else")), true);
	await w.access((access, ctx) => access.giveAll({}, ctx));
});

it("Balancer opens where it did, and what it opens is born without it", async () => {
	await w.access((access, ctx) => access.setNew({ newOnes: "chosen" }, ctx));
	const asker = await w.session("Asker");
	const place = await w.place("Work");
	await w.role(asker, "editor", place);
	const thing = await w.asServer(async (ctx) => {
		const { list } = await ctx.get(ThingsList, { workspace: w.pi, kind: BalancerKind.name, from: "" });
		return idOf(BalancerKind, (await until(list, (all) => all.rows.length > 0, ctx)).rows[0]!) as never;
	});
	const balancer = async (at: string, tick: string, ctx: Parameters<Parameters<World["asServer"]>[0]>[0]) =>
		withTicks(
			(await ctx.get(BalancerKind.contract, { workspace: at, thing })) as never,
			tick as never,
		) as never as Say;
	await w.as(w.owner, async (ctx) =>
		(await balancer(w.pi, "edit", ctx)).setMachine!({ machine: shop, rule: { receives: "on" } }, ctx),
	);
	const answer = await w.as(agentOf(asker), async (ctx) =>
		(await balancer(asker, "use", ctx)).open!({ workspace: place, name: "Placed" }, ctx),
	);
	assert.equal(answer.opened, "yes", JSON.stringify(answer));
	assert.equal(answer.machine === shop || answer.machine === "Shop", true, JSON.stringify(answer));
	await eventually("born without it", async () => !(await w.may(answer.session as SessionId)));
	await w.access((access, ctx) => access.giveAll({}, ctx));
});
