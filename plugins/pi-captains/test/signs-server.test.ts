// A session of the flock that stops showing signs, on a real server with real processes: one killed at work, one that
// says nothing new, one that ends with no report; and one in a long command, which is none of them. The hours go by in
// what `look` is told the time is.
import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { cp, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	epochNow,
	epochPlus,
	type SessionId,
	until,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, ROOT_MAIN } from "@earendil-works/pi-roam/v1/sessions";
import { callAnswer, ids, testModelProvider } from "@earendil-works/pi-roam/v1/testing";
import { LogbookKind } from "../contract.ts";
import { OwedDesk } from "../owed-contract.ts";
import { as, asServer, close, crew, folder, one, open, owner, restart, t } from "./world.ts";

let beside: string;
beforeEach(async () => {
	beside = await realpath(await mkdtemp(join(tmpdir(), "captains-stall-")));
	await cp(fileURLToPath(new URL("./stall/", import.meta.url)), join(beside, "stall"), { recursive: true });
	await open([join(beside, "stall")]);
});
afterEach(async () => {
	await close();
	await rm(beside, { recursive: true, force: true });
});

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const when = async (ready: () => Promise<boolean> | boolean, what: string) => {
	for (let tries = 0; !(await ready()); tries++) {
		assert.ok(tries < 300, what);
		await pause(100);
	}
};
let calls = 0;
/** Starts one whose model answers by `script`. */
async function starts(name: string, script: string[]): Promise<SessionId> {
	const pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
	const provider = await testModelProvider(t, { workspace: pi, by: owner, script, name }, context);
	const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
	return as(
		one,
		async (book, ctx) => (await book.start({ name, brief: "Work.", model, call: `signs-${++calls}` }, ctx)).session,
	);
}
/** In a command that ends once `free` is called. */
async function inCommand(name: string) {
	const [began, go] = [join(folder, `${name}-began`), join(folder, `${name}-go`)];
	const command = `touch "${began}"; while [ ! -e "${go}" ]; do sleep 0.1; done`;
	const session = await starts(name, [callAnswer("bash", { command }), "Done at last."]);
	await when(() => existsSync(began), "it works");
	await when(async () => (await stateOf(session)) === "working", "it shows as working");
	return { session, free: () => writeFileSync(go, "") };
}
const stateOf = async (session: SessionId) => (await crew(one)).find((each) => each.session === session)?.state;
const look = (minutes: number) =>
	asServer(async (ctx) =>
		(await ctx.get(OwedDesk, { thing: one.logbook })).look(
			{ home: one.home, now: epochPlus(epochNow(), minutes * 60_000) },
			ctx,
		),
	);
/** What the collie was told of sessions with no signs. */
const told = async () => {
	await pause(700);
	const { items } = await t.host.root(
		async (ctx) => {
			const held = await ctx.get(AgentConversation, { session: one.captain, conversation: ROOT_MAIN });
			return withTicks(held, "read")!.entries({ limit: 100, order: "ascending" }, ctx);
		},
		context,
		{ principal: owner },
	);
	return items.map((item) => JSON.stringify(item)).filter((item) => item.includes("No signs from"));
};
const reports = () =>
	asServer(async (ctx) => {
		const book = await ctx.get(LogbookKind.contract, { workspace: one.home, thing: one.logbook });
		return (await until(withTicks(book, "read")!.book, () => true, ctx)).reports;
	});
/** Kills its process, as a crash does. */
async function kill(session: SessionId) {
	const worker = (await t.workers(context))[session];
	assert.ok(worker !== undefined && "pid" in worker);
	process.kill(worker.pid, "SIGKILL");
	await when(async () => (await t.workers(context))[session]?.status !== "running", "it is gone");
	// Pi's own recovery would have come by then, had anybody held it.
	await pause(3_000);
}

it("tells once of one whose process fell at work, and reading it sets it going again", async () => {
	const { session, free } = await inCommand("Fallen");
	await kill(session);
	assert.equal(await stateOf(session), "working", "as Pi goes on showing it");
	assert.equal((await t.workers(context))[session], undefined, "and nothing starts it");
	await look(0);
	assert.equal((await told()).length, 0, "it may come back by itself");
	await look(6);
	const [text, ...more] = await told();
	assert.match(text!, /Fallen[\s\S]*its process is down[\s\S]*running bash[\s\S]*Last sign/);
	assert.equal(more.length, 0);
	for (const minutes of [7, 70, 600]) await look(minutes);
	assert.equal((await told()).length, 1);
	assert.equal((await reports()).length, 0);
	free();
	await as(one, (book, ctx) => book.readCrew({ session }, ctx));
	await when(async () => (await reports()).length === 1, "it goes on, and reports");
	assert.match((await reports())[0]!.text, /Done at last/);
	await look(10);
	assert.equal((await told()).length, 1);
});

it("takes a long command for work, whatever it lasts, also after a restart of Pi", async () => {
	const { session, free } = await inCommand("Long");
	for (const minutes of [61, 300, 900]) await look(minutes);
	assert.equal((await told()).length, 0);
	await restart();
	await when(async () => (await t.workers(context))[session]?.status === "running", "Pi starts it again");
	await look(61);
	await look(70);
	assert.equal((await told()).length, 0);
	free();
	await when(async () => (await reports()).length === 1, "it reports");
	await look(3);
	assert.equal((await told()).length, 0);
});

it("tells once of one at work with nothing new", async () => {
	const session = await starts("Still", ["STALL"]);
	await when(async () => (await stateOf(session)) === "working", "it works");
	await pause(500);
	await look(59);
	assert.equal((await told()).length, 0);
	for (const minutes of [62, 63, 300]) await look(minutes);
	const [text, ...more] = await told();
	assert.match(text!, /Still[\s\S]*with nothing new, and no command running/);
	assert.equal(more.length, 0);
});

it("tells once of one that ended without a report, and nothing of those that reported", async () => {
	const [silent, fine] = [await starts("Silent", [" "]), await starts("Fine", ["Done."])];
	await when(async () => (await reports()).length === 1, "one reports");
	await when(async () => (await stateOf(silent)) === "idle", "the other rests");
	await look(30);
	assert.equal((await told()).length, 0);
	await look(61);
	const [text, ...more] = await told();
	assert.match(text!, /Silent[\s\S]*sent no report/);
	assert.doesNotMatch(text!, new RegExp(fine));
	assert.equal(more.length, 0);
	await look(300);
	assert.equal((await told()).length, 1);
});

it("tells nothing where its owner turned it off", async () => {
	const { session } = await inCommand("Off");
	await t.host.root(
		async (ctx) =>
			withTicks(await ctx.get(LogbookKind.contract, { workspace: one.home, thing: one.logbook }), "edit")!.setOwed(
				{ silent: 0 },
				ctx,
			),
		context,
		{ principal: owner },
	);
	await kill(session);
	await look(0);
	assert.equal(await look(600), null);
	assert.equal((await told()).length, 0);
});
