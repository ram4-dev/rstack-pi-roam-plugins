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
import { AgentConversation, ROOT_MAIN, SessionControl } from "@earendil-works/pi-roam/v1/sessions";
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
	// Cut off by a fall, a command is not run again by itself: the agent hears of it, and here it runs it anew.
	const run = callAnswer("bash", { command });
	const session = await starts(name, [run, run, run, "Done at last."]);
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
/** All that is in the collie's conversation. */
const given = async () => {
	await pause(700);
	const { items } = await t.host.root(
		async (ctx) => {
			const held = await ctx.get(AgentConversation, { session: one.captain, conversation: ROOT_MAIN });
			return withTicks(held, "read")!.entries({ limit: 100, order: "ascending" }, ctx);
		},
		context,
		{ principal: owner },
	);
	return items.map((item) => JSON.stringify(item));
};
/** What it was told of sessions with no signs. */
const told = async () => (await given()).filter((item) => item.includes("No signs from"));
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

const runs = async (session: SessionId) => (await t.workers(context))[session]?.status === "running";
const set = (times: { silent?: number; lift?: boolean }) =>
	t.host.root(
		async (ctx) =>
			withTicks(await ctx.get(LogbookKind.contract, { workspace: one.home, thing: one.logbook }), "edit")!.setOwed(
				times,
				ctx,
			),
		context,
		{ principal: owner },
	);

it("starts one that fell again, once, and tells what came of it", async () => {
	const { session, free } = await inCommand("Fallen");
	const entry = (await crew(one)).find((each) => each.session === session)!.lastEntryAt!;
	assert.ok(Math.abs(Date.now() - entry) < 60_000, "its newest entry is listed");
	await kill(session);
	assert.equal(await stateOf(session), "working", "as Pi goes on showing it");
	assert.equal((await t.workers(context))[session], undefined, "and nothing starts it");
	await look(0);
	assert.equal(await runs(session), false, "it may come back by itself");
	await look(6);
	assert.equal(await runs(session), true);
	assert.equal((await told()).length, 0, "not before it is known whether it stays up");
	await look(9);
	const [text, ...more] = await told();
	assert.match(
		text!,
		/Fallen[\s\S]*process went down[\s\S]*running bash[\s\S]*started again, and goes on with its work/,
	);
	assert.match(text!, /need do nothing/);
	assert.equal(more.length, 0);
	for (const minutes of [10, 30]) await look(minutes);
	assert.equal((await told()).length, 1);
	// Down again within the hour: it is left so, and told.
	await kill(session);
	await look(40);
	await look(46);
	assert.equal(await runs(session), false);
	const [, second, ...rest] = await told();
	assert.match(second!, /went down again[\s\S]*less than an hour before/);
	assert.equal(rest.length, 0);
	for (const minutes of [50, 200, 900]) await look(minutes);
	assert.equal((await told()).length, 2);
	assert.equal(await runs(session), false, "and stays so: it is the same fall");
	free();
	await as(one, (book, ctx) => book.readCrew({ session }, ctx));
	await when(async () => (await reports()).length === 1, "read, it goes on, and reports");
	assert.match((await reports())[0]!.text, /Done at last/);
});

it("starts several that fell together one at a time, and tells of all in one", async () => {
	const all: SessionId[] = [];
	for (const name of ["Una", "Dos", "Tres"]) all.push((await inCommand(name)).session);
	const pids = await t.workers(context);
	for (const session of all) {
		const worker = pids[session];
		assert.ok(worker !== undefined && "pid" in worker);
		process.kill(worker.pid, "SIGKILL");
	}
	await pause(4_000);
	const up = async () => (await Promise.all(all.map(runs))).filter(Boolean).length;
	assert.equal(await up(), 0);
	await look(0);
	const seen: number[] = [];
	for (const minutes of [6, 6.5, 7.1, 8.2]) {
		await look(minutes);
		seen.push(await up());
	}
	assert.deepEqual(seen, [1, 1, 2, 3]);
	await look(9);
	assert.equal((await told()).length, 0, "the last one has to show that it stays up");
	await look(10.5);
	const [text, ...more] = await told();
	assert.match(text!, /3 sessions/);
	assert.equal(text!.match(/started again, and goes on with its work/g)?.length, 3);
	assert.equal(more.length, 0);
	for (const minutes of [12, 30]) await look(minutes);
	assert.equal((await told()).length, 1);
});

it("says so where it falls again as it is started", async () => {
	const { session } = await inCommand("Twice");
	await kill(session);
	await look(0);
	await look(6);
	assert.equal(await runs(session), true);
	await kill(session);
	await look(9);
	const [text, ...more] = await told();
	assert.match(text!, /Twice[\s\S]*started again once, and is down again/);
	assert.equal(more.length, 0);
	for (const minutes of [15, 30, 300]) await look(minutes);
	assert.equal((await told()).length, 1);
	assert.equal(await runs(session), false);
});

it("says that one can't be started any more, and to go on in a new one", async () => {
	const { session } = await inCommand("Broken");
	await kill(session);
	const store = join(t.dataDir, "workers", session, "store.sqlite");
	assert.ok(existsSync(store));
	for (const end of ["-wal", "-shm"]) await rm(`${store}${end}`, { force: true });
	writeFileSync(store, "not a store any more ".repeat(1_000));
	await look(0);
	await look(6);
	await look(9);
	const [text, ...more] = await told();
	assert.match(text!, /Broken[\s\S]*(is down again|can't be opened)[\s\S]*go on in a new session/);
	assert.equal(more.length, 0);
	for (const minutes of [15, 40, 300]) await look(minutes);
	assert.equal((await told()).length, 1);
});

it("says that one doesn't answer only after a long while, and takes it back when it does", async () => {
	await close();
	process.env.RAM4_COLLIES_ANSWER_MS = "400";
	try {
		await open([join(beside, "stall")]);
		const { session } = await inCommand("Mute");
		await kill(session);
		await look(0);
		await look(6);
		await when(() => runs(session), "it is started");
		await pause(2_000);
		const worker = (await t.workers(context))[session];
		assert.ok(worker !== undefined && "pid" in worker);
		process.kill(worker.pid, "SIGSTOP");
		try {
			for (const minutes of [9, 12, 20]) await look(minutes);
			assert.equal((await told()).length, 0, "it is looked at again first");
			await look(23);
			assert.match((await told())[0]!, /Mute[\s\S]*not answered in 15 minutes[\s\S]*new session/);
		} finally {
			process.kill(worker.pid, "SIGCONT");
		}
		await pause(1_000);
		await look(29);
		const [, back, ...more] = await told();
		assert.match(back!, /Mute[\s\S]*It was only slow: it answers now/);
		assert.equal(more.length, 0);
		for (const minutes of [35, 50]) await look(minutes);
		assert.equal((await told()).length, 2);
	} finally {
		delete process.env.RAM4_COLLIES_ANSWER_MS;
	}
});

it("takes a slow answer for no failure", async () => {
	const { session } = await inCommand("Slow");
	await kill(session);
	await look(0);
	await look(6);
	await when(() => runs(session), "it is started");
	await pause(2_000);
	// As a server or a disk that stands still: it is alive, and answers nothing for longer than a machine may take.
	const pid = async () => {
		const worker = (await t.workers(context))[session];
		assert.ok(worker !== undefined && "pid" in worker);
		return worker.pid;
	};
	const slow = await pid();
	process.kill(slow, "SIGSTOP");
	const goesOn = setTimeout(() => process.kill(slow, "SIGCONT"), 18_000);
	try {
		await look(9);
	} finally {
		clearTimeout(goesOn);
		process.kill(slow, "SIGCONT");
	}
	const [text, ...more] = await told();
	assert.match(text!, /Slow[\s\S]*started again, and goes on with its work/);
	assert.doesNotMatch(text!, /new session/);
	assert.equal(more.length, 0);
});

it("only tells where starting them is turned off", async () => {
	const { session, free } = await inCommand("Left");
	await set({ lift: false });
	await kill(session);
	await look(0);
	await look(6);
	const [text] = await told();
	assert.match(text!, /Left[\s\S]*its process is down[\s\S]*running bash[\s\S]*Last sign/);
	assert.equal(await runs(session), false);
	for (const minutes of [7, 70, 600]) await look(minutes);
	assert.equal((await told()).length, 1);
	free();
});

it("starts one of a stopped collie too, and lets the collie be", async () => {
	// Its first run is a long command.
	await close();
	await open([join(beside, "stall")], [callAnswer("bash", { command: "sleep 300" }), "ok"]);
	const { session } = await inCommand("Alone");
	await asServer(async (ctx) => {
		const control = await ctx.get(SessionControl, { session: one.captain });
		const author = { kind: "person", person: owner.person, name: "Ana" } as const;
		await control.send({ text: "Hello.", author, requestId: "hello" }, ctx);
	});
	const own = () =>
		asServer(async (ctx) => (await (await ctx.get(SessionControl, { session: one.captain })).answer({}, ctx)).state);
	await when(async () => (await own()) === "working", "the collie works");
	await asServer(async (ctx) => (await ctx.get(SessionControl, { session: one.captain })).stop({}, ctx));
	await when(async () => (await own()) === "idle", "it is stopped");
	await pause(1_000);
	await kill(session);
	for (const minutes of [0, 6]) await look(minutes);
	assert.equal(await runs(session), true);
	for (const minutes of [9, 30]) await look(minutes);
	assert.equal((await told()).length, 0);
	await asServer(async (ctx) => {
		const author = { kind: "person", person: owner.person, name: "Ana" } as const;
		await (await ctx.get(SessionControl, { session: one.captain })).send(
			{ text: "Go on.", author, requestId: "go" },
			ctx,
		);
	});
	await when(async () => (await own()) === "idle", "it answered");
	await pause(1_000);
	await look(35);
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
	await set({ silent: 0 });
	await kill(session);
	await look(0);
	assert.equal(await look(600), null);
	assert.equal((await told()).length, 0);
});
