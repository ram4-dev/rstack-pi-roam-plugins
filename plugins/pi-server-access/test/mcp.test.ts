// An MCP server that is a program on Pi's machine is a door for whoever may use it.
import assert from "node:assert/strict";
import { cp, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { type SessionId, withTicks } from "@earendil-works/pi-roam/v1";
import { McpServerKind } from "@earendil-works/pi-roam/v1/mcp";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import { eventually, ROOT, script, told, type World, world } from "./world.ts";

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

const configure = (held: Awaited<ReturnType<typeof holdServer>>) => withTicks(held, "configure");
const holdServer = (ctx: Parameters<Parameters<World["asServer"]>[0]>[0]) =>
	ctx.get(McpServerKind.contract, { workspace: w.pi, thing: "" as never });
