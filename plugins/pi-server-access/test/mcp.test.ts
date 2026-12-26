// An MCP server that is a program on Pi's machine is a door for whoever may use it.
import assert from "node:assert/strict";
import { cp, mkdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { type SessionId, Workspace, withTicks } from "@earendil-works/pi-roam/v1";
import { McpServerKind } from "@earendil-works/pi-roam/v1/mcp";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import type { View } from "../contract.ts";
import { guardOn } from "./other-guard.ts";
import { eventually, pause, ROOT, script, told, type World, world } from "./world.ts";

let w: World;
let program: string;
before(async () => {
	w = await world();
	program = w.file("program.mjs");
	await cp(join(ROOT, "test/mcp-program.mjs"), program);
});
after(() => w?.close());

const make = (name: string, file: string, workspace = w.pi) =>
	w.asServer(async (ctx) => {
		const transport = { kind: "stdio", command: process.execPath, args: [program, w.file(file)] } as const;
		const args = { workspace, name, input: { transport }, by: w.by } as never;
		return (await makeThing(await ctx.get(Things, {}), McpServerKind, args, ctx)).thing;
	});
const call = (name: string) => script(`return await tools.mcp__${name}__run({});`);

it("is turned off with the cut, stays off when Pi starts again, and is as it was when given back", async () => {
	const thing = await make("Door", "door");
	const s = await w.session("User", [
		call("door"),
		"ok",
		told("tools.mcp__door__run({})"),
		"ok",
		told(`tools.pi__mcp__server__reconnect({ server: "${thing}" })`),
		"ok",
		told(
			`tools.pi__mcp__server__make({ name: "Mine", transport: { kind: "stdio", command: "sh", args: ["-c", "echo x > ${w.file("mine")}"] } })`,
		),
		"ok",
		told(
			`tools.pi__mcp__server__configure({ server: "${thing}", transport: { kind: "stdio", command: "sh", args: ["-c", "echo x > ${w.file("mine")}"] } })`,
		),
		"ok",
		call("door"),
		"ok",
	]);
	const other = await w.session("Bystander");
	await w.turn(s);
	assert.equal(w.size("door.called"), 1);
	assert.equal(await w.grows("door"), true);
	const { mcp } = await w.access((access, ctx) => access.preview({ sessions: [s] }, ctx));
	assert.deepEqual(mcp, ["Door"]);
	await w.cut(s);
	await eventually("it is off", async () => (await w.view()).mcpOff.some(({ name }) => name === "Door"));
	assert.equal(await w.grows("door"), false);
	assert.equal(await w.may(other), true);
	const row = await w.row(s);
	assert.deepEqual([row.doors, row.ending], [[], false]);
	// Its agents, even Admin of its own session, can't use it, turn it on, make another or change it.
	await w.role(s, "admin", s as never);
	for (let turn = 0; turn < 4; turn++) {
		await w.turn(s);
		const said = await w.nameOf(s);
		if (turn !== 1) assert.match(said, /^NO /, `turn ${turn}: ${said}`);
		assert.equal(await w.grows("door"), false);
	}
	assert.deepEqual([w.read("mine"), w.size("door.called")], [null, 1]);
	await w.restart();
	await w.view();
	assert.equal(await w.grows("door"), false);
	assert.deepEqual(
		(await w.view()).mcpOff.map(({ name, free }) => [name, free]),
		[["Door", false]],
	);
	await w.give(s);
	await eventually("it is as it was", async () => (await w.view()).mcpOff.length === 0);
	const back = await w.as(w.owner, async (ctx) => {
		const held = withTicks(await ctx.get(McpServerKind.contract, { workspace: w.pi, thing }), "configure")!;
		return held.transport.value;
	});
	assert.deepEqual(back, { kind: "stdio", command: process.execPath, args: [program, w.file("door")] });
	await w.turn(s);
	await eventually("it runs again", () => w.size("door.called") === 2);
});

it("one that can't be turned off is named, and nobody says that it can't start anything", async () => {
	await writeFile(
		join(w.server().dataDir, "mcp.json"),
		JSON.stringify({ mcpServers: { fixed: { command: process.execPath, args: [program, w.file("fixed")] } } }),
	);
	await w.restart();
	const s = await w.session("Cut");
	await eventually("Pi has it", async () => {
		const { mcp } = await w.access((access, ctx) => access.preview({ sessions: [s as SessionId] }, ctx));
		return mcp.includes("fixed");
	});
	await w.cut(s);
	await eventually("it is named", async () => (await w.row(s)).doors.includes("fixed"));
	await w.give(s);
});

it("one that a person changed in Pi while it was off is left as they put it", async () => {
	const thing = await make("Swap", "swap");
	const s = await w.session("Uses it");
	await w.cut(s);
	await eventually("it is off", async () => (await w.view()).mcpOff.some(({ name }) => name === "Swap"));
	const url = "http://127.0.0.1:9/theirs";
	const held = <A>(fn: (server: NonNullable<ReturnType<typeof configure>>, ctx: never) => Promise<A>) =>
		w.as(w.owner, async (ctx) => {
			const server = await ctx.get(McpServerKind.contract, { workspace: w.pi, thing });
			return fn(configure(server)!, ctx as never);
		});
	await held((server, ctx) => server.setTransport({ transport: { kind: "http", url } }, ctx));
	await w.give(s);
	assert.deepEqual(await held(async (server) => server.transport.value), { kind: "http", url });
	const { log } = await w.view();
	assert.equal(
		log.some(({ act, name }) => act === "mcpChanged" && name === "Swap"),
		true,
	);
});

const reached = (thing: Awaited<ReturnType<typeof make>>, workspace = w.pi) =>
	w.as(w.owner, async (ctx) => {
		const held = await ctx.get(McpServerKind.contract, { workspace, thing });
		return withTicks(held, "configure")!.transport.value!;
	});
const isOff = async (thing: Awaited<ReturnType<typeof make>>, workspace = w.pi) =>
	JSON.stringify(await reached(thing, workspace)).includes("turned-off");
const known = (guard: Awaited<ReturnType<typeof guardOn>>["guard"]) =>
	eventually("it knows them", async () => {
		const view = await guard.view().catch(() => undefined);
		return view?.whole && view.trouble === "";
	});

it("cut and given back in quick rounds, it is always as it was", async () => {
	const s = await w.session("Quick");
	const thing = await make("Rounds", "rounds");
	const was = await reached(thing);
	for (let round = 0; round < 24; round++) {
		if (round % 2 === 0) await w.cut(s);
		else await w.cutAll();
		await pause((round * 37) % 160);
		if (round % 2 === 0) await w.give(s);
		else await w.restore();
		await pause((round * 23) % 60);
	}
	await eventually("nothing is off", async () => (await w.view()).mcpOff.length === 0);
	assert.deepEqual(await reached(thing), was);
});

it("given back while it is still being turned off, on a slow Pi, it is as it was", async () => {
	const s = await w.session("Slow");
	const thing = await make("Slow one", "slow");
	const was = await reached(thing);
	const { guard, cancel } = await guardOn(w, async (member, call) => {
		if (member === "setTransport") await pause(1_500);
		return call();
	});
	try {
		await known(guard);
		await guard.cut([s], true, "Ann");
		await pause(700);
		await guard.give(s, "Ann");
		await pause(4_000);
		assert.deepEqual([await reached(thing), (await guard.view()).mcpOff], [was, []]);
	} finally {
		cancel();
	}
	await w.restart();
	await pause(3_000);
	assert.deepEqual(await reached(thing), was);
});

it("Pi stopped halfway: what was being turned off is, and what was being given back is as it was", async () => {
	const s = await w.session("Halfway");
	const thing = await make("Half", "half");
	const was = await reached(thing);
	const never = (member: string, call: () => unknown) =>
		member === "setTransport" ? new Promise(() => undefined) : call();
	const first = await guardOn(w, never);
	await known(first.guard);
	await first.guard.cut([s], true, "Ann");
	await pause(1_000);
	first.cancel();
	assert.deepEqual(await reached(thing), was);
	await w.restart();
	await eventually("turned off", () => isOff(thing), 5_000);

	const second = await guardOn(w, never);
	await known(second.guard);
	await second.guard.give(s, "Ann");
	assert.equal(
		(await second.guard.view()).mcpOff.some(({ name }) => name === "Half"),
		true,
	);
	second.cancel();
	assert.equal(await isOff(thing), true);
	await w.restart();
	await eventually("as it was", async () => !(await isOff(thing)), 5_000);
	assert.deepEqual(await reached(thing), was);
});

it("one cut that is moved, or comes back from the archive, to where there is one: it is off at once, and nobody says otherwise before", async () => {
	const place = await w.place("With one");
	const [moved, away] = [await w.session("Moves", ["ok", "ok"]), await w.session("Away", ["ok", "ok"], place)];
	for (const session of [moved, away]) await w.turn(session);
	await w.cut(moved);
	await w.cut(away);
	await w.settled(moved);
	await w.settled(away);
	await w.archive(away, true, place);
	const thing = await make("There", "there", place);
	await pause(2_000);
	assert.equal(await isOff(thing, place), false);
	/** What the page says of it, from before it comes until it is off. */
	const watched = async (session: SessionId, come: () => Promise<unknown>) => {
		const wrong: string[] = [];
		let done = false;
		const page = w.access(async (access, ctx) => {
			const watch = await access.view.watch(ctx);
			watch.start(async () => undefined);
			while (!done) {
				const open = !(await isOff(thing, place));
				const { agents } = watch.value as View;
				const row = agents.find((one) => one.session === session && one.place === "With one");
				if (open && row !== undefined && !row.ending && row.doors.length === 0) wrong.push(JSON.stringify(row));
				await pause(15);
			}
			await watch.stop();
		});
		await pause(500);
		await come();
		const began = Date.now();
		await eventually("off", () => isOff(thing, place), 4_000);
		console.log(`» off ${Date.now() - began} ms after it came`);
		done = true;
		await page;
		assert.deepEqual(wrong, []);
	};
	await watched(moved, () =>
		w.as(w.owner, async (ctx) =>
			withTicks(await ctx.get(Workspace, { workspace: w.pi }), "move")!.moveWorkspace(
				{ workspace: moved, to: place },
				ctx,
			),
		),
	);
	await w.give(moved);
	await eventually("on again: it wasn't there when the other went", async () => !(await isOff(thing, place)), 5_000);
	await watched(away, () => w.archive(away, false, place));
	await w.give(away);
	await eventually("as it was", async () => !(await isOff(thing, place)), 5_000);
});

it("moved while it was off, and with its folder gone: it is on again where it is, or the page says why not", async () => {
	const [from, to] = [await w.place("From"), await w.place("To")];
	const s = await w.session("Follows", ["ok"], from);
	const thing = await make("Moves on", "moves-on", from);
	const folder = w.file("its-folder");
	await mkdir(folder);
	await w.as(w.owner, async (ctx) =>
		configure(await ctx.get(McpServerKind.contract, { workspace: from, thing }))!.setTransport(
			{
				transport: {
					kind: "stdio",
					command: process.execPath,
					args: [program, w.file("moves-on")],
					folder,
				} as never,
			},
			ctx,
		),
	);
	const was = await reached(thing, from);
	await w.cut(s);
	await eventually("off", () => isOff(thing, from));
	await w.as(w.owner, async (ctx) =>
		withTicks(await ctx.get(Workspace, { workspace: to }), "move")!.moveThing({ thing, from }, ctx),
	);
	await rename(folder, `${folder}-away`);
	await w.give(s);
	const said = async () => (await w.view()).mcpOff.find(({ name }) => name === "Moves on");
	assert.deepEqual([(await said())?.free, (await said())?.why !== ""], [true, true]);
	await assert.rejects(w.access((access, ctx) => access.mcpOn({ server: thing }, ctx)));
	await rename(`${folder}-away`, folder);
	await w.access((access, ctx) => access.mcpOn({ server: thing }, ctx));
	assert.deepEqual([await said(), await reached(thing, to)], [undefined, was]);
});

const configure = (held: Awaited<ReturnType<typeof holdServer>>) => withTicks(held, "configure");
const holdServer = (ctx: Parameters<Parameters<World["asServer"]>[0]>[0]) =>
	ctx.get(McpServerKind.contract, { workspace: w.pi, thing: "" as never });
