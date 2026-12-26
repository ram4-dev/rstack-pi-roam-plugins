// Pi stopped at each thing that is written, just before it and just after, while all are cut and while all is given back:
// what each had is never lost, and none gets more.
import assert from "node:assert/strict";
import { cp } from "node:fs/promises";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { type SessionId, ShareList, until, withTicks } from "@earendil-works/pi-roam/v1";
import { McpServerKind } from "@earendil-works/pi-roam/v1/mcp";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import { within } from "@earendil-works/pi-roam/v1/testing";
import type { View } from "../contract.ts";
import { guardOn } from "./other-guard.ts";
import { eventually, pause, ROOT, type World, world } from "./world.ts";

/** Each step takes seconds: one in so many, unless told. */
const STRIDE = Number(process.env.STRIDE ?? 4);

let w: World;
before(async () => {
	w = await world();
});
after(() => w?.close());

it("Pi stopped at every step", { timeout: 900_000 }, async () => {
	const names = ["Plain", "Own role", "Boss", "Denied"];
	const all: SessionId[] = [];
	for (const name of names) all.push(await w.session(name));
	const [, own, boss, denied] = all as [SessionId, SessionId, SessionId, SessionId];
	await w.inPi(own, "editor");
	await w.role(boss, "admin");
	await w.inPi(denied, "none");
	await cp(join(ROOT, "test/mcp-program.mjs"), w.file("program.mjs"));
	const thing = await w.asServer(async (ctx) => {
		const transport = { kind: "stdio", command: process.execPath, args: [w.file("program.mjs"), w.file("crash")] };
		const made = { workspace: w.pi, name: "Program", input: { transport }, by: w.by } as never;
		return (await makeThing(await ctx.get(Things, {}), McpServerKind, made, ctx)).thing;
	});
	/** The page, once it knows all and `ready`. */
	const page = (ready: (view: View) => boolean) =>
		w.access((access, ctx) =>
			until(
				access.view,
				(view) => view.ready && view.whole && view.agents.length === all.length && ready(view),
				within("the page", ctx),
			),
		);
	const has = async () => {
		const { agents } = await page(
			({ agents, mcpOff }) => mcpOff.length === 0 && agents.every(({ how }) => how === "free"),
		);
		return w.as(w.owner, async (ctx) => {
			const { list } = await ctx.get(ShareList, { workspace: w.pi, thing: w.device as never });
			const { rows } = await until(list, () => true, ctx);
			const held = withTicks(await ctx.get(McpServerKind.contract, { workspace: w.pi, thing }), "configure")!;
			const role = (one: SessionId) =>
				rows.find(({ party, rowHere }) => party.kind === "agent" && party.session === one && rowHere)?.set ?? "";
			const each = all.map(async (one, at) => {
				const { admin } = agents.find(({ session }) => session === one)!;
				return `${names[at]}: ${await w.may(one)} ${admin} ${role(one)}`;
			});
			return [...(await Promise.all(each)), JSON.stringify(held.transport.value)].join("\n");
		});
	};
	const was = await has();
	let steps = 0;
	const began = Date.now();
	for (const what of ["cut", "give"] as const)
		for (const when of ["before", "after"] as const)
			for (let at = 1; ; at += STRIDE) {
				let [counts, seen, dead] = [what === "cut", 0, false];
				// Never answered, until that Pi is gone.
				let gone = () => {};
				const never = new Promise((_resolve, reject) => {
					gone = () => reject(new Error("stopped"));
				});
				never.catch(() => undefined);
				const { guard, cancel } = await guardOn(w, async (_member, call) => {
					if (dead) return never;
					if (!counts || ++seen < at) return call();
					dead = true;
					if (when === "after") await call();
					return never;
				});
				await eventually("it knows them", async () => (await guard.view().catch(() => undefined))?.whole);
				const cutting = guard.cutAll(true, "Ann").catch(() => undefined);
				if (what === "give") {
					await cutting;
					await eventually("off", async () => (await guard.view()).mcpOff.length === 1);
					await pause(300);
					counts = true;
					void guard.restore("Ann").catch(() => undefined);
				}
				for (let quiet = 0, last = -1; !dead && quiet < 12; quiet++) {
					if (seen !== last) [quiet, last] = [0, seen];
					await pause(50);
				}
				const ended = !dead;
				counts = false;
				if (ended && what === "cut") await guard.restore("Ann");
				await pause(50);
				cancel();
				gone();
				await w.restart();
				// Only what a person pressed goes on by itself. One that administers Pi, whose role wasn't taken yet, is told.
				if (what === "cut" && (await page(() => true)).everyone.at > 0)
					await page(({ agents }) => agents.every(({ may, trouble }) => !may || trouble === "admin"));
				await w.restore();
				assert.equal(await has(), was, `${what}, ${when} step ${at}`);
				if (ended) break;
				steps++;
			}
	console.log(`» Pi stopped at ${steps} steps, in ${Date.now() - began} ms`);
	assert.ok(steps * STRIDE > 40);
});
