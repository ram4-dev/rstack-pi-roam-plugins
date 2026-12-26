// A captain with a balancer beside it: it is asked where each crew session goes, and nothing is left when it refuses.
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	epochNow,
	type PiRoamPrincipal,
	type Reference,
	until,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { AgentConversation, ROOT_MAIN, SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { callAnswer } from "@earendil-works/pi-roam/v1/testing";
import { LogbookKind } from "../contract.ts";
import { OwedDesk } from "../owed-contract.ts";
import {
	as,
	asServer,
	captain,
	close,
	crew,
	folder,
	locationOf,
	machine,
	machines,
	one,
	open,
	owner,
	t,
} from "./world.ts";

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

it("keeps from a stopped collie what became of those that wait, until somebody writes to it", async () => {
	placer.says = "queue";
	const who = await captain("Halted", "Go.", [callAnswer("bash", { command: "sleep 300" }), "ok"]);
	const control = <T>(fn: (own: Reference<typeof SessionControl>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
		asServer(async (ctx) => fn(await ctx.get(SessionControl, { session: who.captain }), ctx));
	const rests = async (state: "working" | "idle") => {
		for (let tries = 0; (await control((own, ctx) => own.answer({}, ctx))).state !== state; tries++) {
			assert.ok(tries < 300, state);
			await new Promise((resolve) => setTimeout(resolve, 100));
		}
		await new Promise((resolve) => setTimeout(resolve, 700));
	};
	const heard = async () => {
		const { items } = await t.host.root(
			async (ctx) => {
				const held = await ctx.get(AgentConversation, { session: who.captain, conversation: ROOT_MAIN });
				return withTicks(held, "read")!.entries({ limit: 100, order: "ascending" }, ctx);
			},
			context,
			{ principal: owner },
		);
		return items.map((item) => JSON.stringify(item)).filter((item) => item.includes("waited for a machine"));
	};
	const look = () =>
		asServer(async (ctx) =>
			(await ctx.get(OwedDesk, { thing: who.logbook })).look({ home: who.home, now: epochNow() }, ctx),
		);
	await rests("working");
	const ids: string[] = [];
	for (const name of ["Uno", "Dos"]) {
		const { queued } = await as(who, (book, ctx) => book.startOrWait({ name, brief: "Work.", call: name }, ctx));
		ids.push(queued!.id);
	}
	await control((own, ctx) => own.stop({}, ctx));
	await rests("idle");
	for (const id of ids)
		await asServer(async (ctx) => {
			const book = await ctx.get(LogbookKind.contract, { workspace: who.home, thing: who.logbook });
			await withTicks(book, "work")!.waitingNews(
				{ id, news: { kind: "ended", how: "cancelled", why: "full" } },
				ctx,
			);
		});
	await look();
	await rests("idle");
	assert.equal((await heard()).length, 0);
	const author = { kind: "person", person: owner.person, name: "Ana" } as const;
	await control((own, ctx) => own.send({ text: "Go on.", author, requestId: "go" }, ctx));
	await rests("idle");
	await look();
	await rests("idle");
	const [text, ...more] = await heard();
	assert.match(text!, /Uno[\s\S]*Dos/);
	assert.equal(more.length, 0);
	await look();
	await rests("idle");
	assert.equal((await heard()).length, 1);
});
