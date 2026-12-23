// Who may do what with spaces: made below one hub, deleted only empty, and what a guest of one sees of the rest.
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type PiRoamPrincipal,
	ThingsList,
	until,
	viewer,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { DocumentKind } from "@earendil-works/pi-roam/v1/markdown-documents";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	owner,
	type PagePerson,
	person,
	refused,
	type TestServer,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { Hub, LookKind, MainSpace, Space, Spaces } from "../contract.ts";
import { ROOT } from "./real.ts";

let t: TestServer;
let me: PagePerson;
let root: WorkspaceId;
before(async () => {
	t = await testServer({ plugins: [ROOT] }, context);
	me = await owner(t, context);
	root = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
});
after(() => t.close(context));

const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => t.host.root(fn, context);
const as = <T>(who: PagePerson, fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
	t.host.root(fn, context, { principal: who });
const create = (who: PagePerson, name: string) =>
	as(who, async (ctx) => (await (await ctx.get(Spaces, {})).create({ name, icon: "home", color: "blue" }, ctx)).space);
const remove = (who: PagePerson, space: WorkspaceId) =>
	as(who, async (ctx) => (await ctx.get(Spaces, {})).remove({ space }, ctx));
const mayCreate = (who: PagePerson) => as(who, async (ctx) => (await ctx.get(Spaces, {})).mayCreate({}, ctx));
const childrenOf = (who: PagePerson, workspace: WorkspaceId) =>
	as(who, async (ctx) => {
		const watch = await (await ctx.get(Workspace, { workspace })).children.watch(ctx);
		await watch.stop();
		return watch.value.rows;
	});
const hubs = async () => (await childrenOf(me, root)).filter((row) => row.kind === Hub.name);
const archive = (parent: WorkspaceId, workspace: WorkspaceId, archived: boolean) =>
	asServer(async (ctx) =>
		withTicks(await ctx.get(Workspace, { workspace: parent }), "move")!.archiveWorkspace(
			{ workspace, archived },
			ctx,
		),
	);
const inside = (workspace: WorkspaceId, who = me) =>
	asServer(async (ctx) => {
		const by = { kind: "person", person: who.person } as const;
		const args = { workspace, name: "Una", input: { model: null, shared: false }, by };
		return (await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, args, ctx)).workspace;
	});

it("installs making nothing, and makes one hub however many ask at once", async () => {
	assert.deepEqual(await hubs(), []);
	const made = await Promise.all(["Casa", "Trabajo", "Estudio"].map((name) => create(me, name)));
	const [hub, ...more] = await hubs();
	assert.ok(hub);
	assert.deepEqual(more, []);
	assert.deepEqual((await childrenOf(me, hub.workspace)).map((row) => row.workspace).sort(), [...made].sort());
	// Nobody makes one by hand, where it would be no space of the switcher's.
	const makes = await as(me, async (ctx) =>
		withTicks(await ctx.get(Workspace, { workspace: root }), "present")!.makes.value.map(String),
	);
	assert.ok(!makes.includes(Space.name) && !makes.includes(Hub.name));
	// The hub archived by hand comes back with what it held: never a second one.
	await archive(root, hub.workspace, true);
	const fourth = await create(me, "Cuarto");
	assert.deepEqual(
		(await hubs()).map((row) => row.workspace),
		[hub.workspace],
	);
	assert.equal((await childrenOf(me, hub.workspace)).length, 4);
	await remove(me, fourth);
});

it("keeps a space's look, and shows it in its row", async () => {
	const space = await create(me, "Aspecto");
	const hub = (await hubs())[0]!.workspace;
	await as(me, async (ctx) => {
		const { list } = await ctx.get(ThingsList, { workspace: space, kind: LookKind.name, from: "here" });
		const thing = idOf(LookKind, (await until(list, (all) => all.rows.length > 0, ctx)).rows[0]!)!;
		const look = await ctx.get(LookKind.contract, { workspace: space, thing });
		await withTicks(look, "edit")!.set({ icon: "book", color: "teal" }, ctx);
		assert.equal(withTicks(look, "read")!.icon.value, "book");
	});
	const row = (await childrenOf(me, hub)).find((each) => each.workspace === space);
	assert.ok(row?.presence.kind === "present");
	assert.deepEqual(row.presence.summary, { icon: "book", color: "teal" });
	await remove(me, space);
});

it("deletes a space only with nothing in it", async () => {
	const space = await create(me, "Con cosas");
	const hub = (await hubs())[0]!.workspace;
	const session = await inside(space);
	await refused(remove(me, space), "invalid", "notEmpty");
	await archive(space, session, true);
	await refused(remove(me, space), "invalid", "notEmpty");
	await asServer(async (ctx) =>
		withTicks(await ctx.get(Workspace, { workspace: space }), "move")!.removeWorkspace({ workspace: session }, ctx),
	);
	const note = await asServer(async (ctx) => {
		const by = { kind: "person", person: me.person } as const;
		return (
			await makeThing(
				await ctx.get(Things, {}),
				DocumentKind,
				{ workspace: space, name: "Nota", input: {}, by },
				ctx,
			)
		).thing;
	});
	await refused(remove(me, space), "invalid", "notEmpty");
	await asServer(async (ctx) =>
		withTicks(await ctx.get(Workspace, { workspace: space }), "move")!.removeThing({ thing: note }, ctx),
	);
	await remove(me, space);
	assert.ok(!(await childrenOf(me, hub)).some((row) => row.workspace === space));
	await refused(remove(me, space), "invalid", "gone");
	await refused(remove(me, hub), "invalid", "gone");
});

it("shows a guest their space alone, and leaves them no more than their role gives", async () => {
	const casa = await create(me, "De Ana");
	const other = await create(me, "Ajeno");
	const hub = (await hubs())[0]!.workspace;
	const ana = await person(t, { name: "Ana", in: [casa] }, context);
	const leo = await person(t, { name: "Leo", in: [casa], role: viewer }, context);
	for (const who of [ana, leo]) {
		assert.deepEqual(
			(await childrenOf(who, root)).map((row) => row.workspace),
			[hub],
		);
		assert.deepEqual(
			(await childrenOf(who, hub)).map((row) => row.workspace),
			[casa],
		);
		await assert.rejects(childrenOf(who, other));
		assert.equal(await mayCreate(who), false);
		await refused(create(who, "Propio"), "forbidden", "mayNot");
		await refused(remove(who, casa), "forbidden", "mayNot");
	}
	const can = (who: PagePerson) =>
		as(who, async (ctx) => withTicks(await ctx.get(Workspace, { workspace: casa }), "rename") !== undefined);
	assert.equal(await can(ana), true, "an Editor of it edits it");
	assert.equal(await can(leo), false);
	// An Editor of the hub makes and deletes, without being let in on Root; what is private to someone still counts.
	const eva = await person(t, { name: "Eva", in: [hub] }, context);
	assert.equal(await mayCreate(eva), true);
	const own = await create(eva, "De Eva");
	await inside(own, me);
	await refused(remove(eva, own), "invalid", "notEmpty");
});

it("keeps the main space's look apart from Root, for those let in on Root", async () => {
	const main = <T>(
		who: PagePerson,
		fn: (ref: Awaited<ReturnType<typeof get>>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>,
	) => as(who, async (ctx) => fn(await get(ctx), ctx));
	const get = (ctx: Ctx<PiRoamPrincipal>) => ctx.get(MainSpace, {});
	const name = async () => asServer(async (ctx) => (await ctx.get(Workspace, { workspace: root })).info.value.name);
	const before = await name();
	assert.deepEqual(await main(me, (ref, ctx) => ref.read({}, ctx)), { name: "", icon: "home", color: "blue" });
	await main(me, (ref, ctx) => ref.set({ name: " General ", icon: "stars", color: "teal" }, ctx));
	const look = { name: "General", icon: "stars", color: "teal" };
	assert.deepEqual(await main(me, (ref, ctx) => ref.read({}, ctx)), look);
	assert.ok((await main(me, async (ref) => ref.changed.value)) > 0);
	assert.equal(await name(), before);
	const casa = await create(me, "De Zoe");
	const zoe = await person(t, { name: "Zoe", in: [casa] }, context);
	assert.equal(await main(zoe, (ref, ctx) => ref.read({}, ctx)), null);
	await refused(
		main(zoe, (ref, ctx) => ref.set(look, ctx)),
		"forbidden",
		"mayNot",
	);
	const ver = await person(t, { name: "Vera", in: [root], role: viewer }, context);
	assert.deepEqual(await main(ver, (ref, ctx) => ref.read({}, ctx)), look);
	await refused(
		main(ver, (ref, ctx) => ref.set(look, ctx)),
		"forbidden",
		"mayNot",
	);
});
