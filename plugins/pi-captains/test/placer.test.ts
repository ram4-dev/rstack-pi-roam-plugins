// A captain with a balancer beside it: it is asked where each crew session goes, and nothing is left when it refuses.
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { until, withTicks } from "@earendil-works/pi-roam/v1";
import { LogbookKind } from "../contract.ts";
import { as, asServer, close, crew, folder, locationOf, machine, machines, one, open } from "./world.ts";

let copies: string;
const placer = { says: "off" as unknown, asked: [] as { role?: string; repo?: string; captain: string }[] };
(globalThis as { captainsTestPlacer?: unknown }).captainsTestPlacer = placer;

beforeEach(async () => {
	copies = await mkdtemp(join(tmpdir(), "captains-placer-"));
	await cp(fileURLToPath(new URL("./placer/", import.meta.url)), join(copies, "placer"), { recursive: true });
	await open([join(copies, "placer")]);
});
afterEach(async () => {
	await close();
	await rm(copies, { recursive: true, force: true });
});

it("asks it, says where and why, goes on without one not set up, and makes nothing when there is no room", async () => {
	const start = (call: string, issue?: number) =>
		as(one, (book, ctx) =>
			book.start(
				{
					name: call,
					brief: "Work.",
					call,
					role: "worker",
					repo: "acme/tienda",
					...(issue === undefined ? {} : { issue }),
				},
				ctx,
			),
		);
	assert.deepEqual(Object.keys(await start("1")), ["session"]);
	await machine("taller");
	await mkdir(join(folder, "repo"));
	placer.says = { machine: machines.get("taller")!, folder: join(folder, "repo") };
	const { session, placed } = await start("2");
	assert.deepEqual(placed, {
		machine: "Chosen",
		why: "it was free",
		discarded: [{ machine: "Other", why: "excluded" }],
	});
	assert.equal((await locationOf(session))?.folder, join(folder, "repo"));
	// It decides, whatever the crew size says; that one is for where there is none.
	await asServer(async (ctx) => {
		const book = await ctx.get(LogbookKind.contract, { workspace: one.home, thing: one.logbook });
		await withTicks(book, "edit")!.setLimit({ limit: 1 }, ctx);
	});
	assert.ok((await start("over")).placed);
	placer.says = "off";
	await assert.rejects(start("alone"), /its limit/);
	const { role, repo, captain } = placer.asked.at(-1)!;
	assert.deepEqual({ role, repo, captain }, { role: "worker", repo: "acme/tienda", captain: one.captain });
	placer.says = "full";
	const { id } = await as(one, (book, ctx) => book.issue({ title: "Login" }, ctx));
	await assert.rejects(start("3", id), /no machine can take it now/);
	assert.equal((await crew(one)).length, 3);
	// The issue stays as it was.
	const held = await asServer(async (ctx) => {
		const book = await ctx.get(LogbookKind.contract, { workspace: one.home, thing: one.logbook });
		return (await until(withTicks(book, "read")!.book, () => true, ctx)).issues;
	});
	assert.deepEqual(
		held.map(({ status, session }) => ({ status, session })),
		[{ status: "todo", session: null }],
	);
});
