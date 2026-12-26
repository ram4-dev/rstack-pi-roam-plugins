// Runs on a real server with real sessions: what each does, once, and what stands in its way.
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, Workspace, withTicks } from "@earendil-works/pi-roam/v1";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { person } from "@earendil-works/pi-roam/v1/testing";
import type { Card } from "../contract.ts";
import { stamp } from "../schedule.ts";
import { Store } from "../store.ts";
import { MINUTE, type World, world, zone } from "./world.ts";

let w: World;
beforeEach(async () => {
	w = await world();
});
afterEach(() => w.close());

const ended = (card: Card) => card.runs.length > 0 && !["waiting", "starting", "running"].includes(card.runs[0]!.state);
const answers = (session: string) =>
	w.asServer(async (ctx) =>
		(await ctx.get(SessionControl, { session: session as never })).answer({ entries: 100 }, ctx),
	);

it("writes to a session once, as the automation, and keeps its answer", async () => {
	const session = await w.session("Finance");
	const auto = await w.automation({ act: { kind: "message", to: session, toName: "Finance", text: "Any news?" } });
	await w.past(auto, 90 * MINUTE);
	await w.poke();
	const card = await w.card(auto, ended, "the run");
	assert.equal(card.runs.length, 1);
	const [run] = card.runs;
	assert.equal(run!.state, "done");
	assert.equal(run!.text, "Done.");
	assert.equal(run!.session, session);
	assert.ok(card.next[0]! > Date.now());
	const read = await answers(session);
	assert.equal(read.answers.length, 1);
	assert.deepEqual(read.answers[0]!.author, { kind: "plugin", plugin: "ram4.automations", name: "Auto" });
});

it("wakes a captain by its place, also after the captain was moved", async () => {
	const { place, session } = await w.captain("Mobile");
	const other = await w.captain("Infra");
	const auto = await w.automation(
		{ act: { kind: "message", to: place, toName: "Mobile", text: "Look at the CI." } },
		place,
	);
	// Any place takes it: here, inside another captain's.
	await w.as(w.owner, async (ctx) => {
		const pi = withTicks(await ctx.get(Workspace, { workspace: w.pi }), "move")!;
		await pi.moveWorkspace({ workspace: place, to: other.place } as never, ctx);
	});
	await w.past(auto, 90 * MINUTE);
	await w.poke();
	const card = await w.card(auto, ended, "the run", place);
	assert.equal(card.runs[0]!.state, "done");
	assert.equal(card.runs[0]!.session, session);
});

// A Mac is asked who it is by a program: here a slow one, so the first automation comes before the answer.
it(
	"runs one made before it is noted which Pi this is: that Pi is no copy",
	{
		skip: process.platform === "darwin" ? false : "only a Mac's identity can be made slow",
	},
	async () => {
		await w.close();
		const bin = await mkdtemp(join(tmpdir(), "slow-"));
		const { PATH } = process.env;
		try {
			await writeFile(join(bin, "ioreg"), '#!/bin/sh\nsleep 2\necho \'"IOPlatformUUID" = "SLOW"\'\n', {
				mode: 0o755,
			});
			process.env.PATH = `${bin}:${PATH}`;
			w = await world([]);
			await w.automation({ act: { kind: "session", name: "Deps", brief: "Go." } });
			const known = () => w.asServer(async (ctx) => (await ctx.get(Store, {})).now({}, ctx));
			while (!(await known()).held && (await known()).identity === "")
				await new Promise((resolve) => setTimeout(resolve, 50));
			assert.equal((await known()).held, false);
		} finally {
			process.env.PATH = PATH;
			await rm(bin, { recursive: true, force: true });
		}
	},
);

it("makes up once for all that fell while Pi was off, or not at all", async () => {
	const session = await w.session("S");
	const act = { kind: "message", to: session, toName: "S", text: "Hi" } as const;
	const once = await w.automation({ act });
	const skip = await w.automation({ act, missed: "skip" });
	const every = { kind: "every", minutes: 5, from: 0, zone } as const;
	await w.past(once, 300 * MINUTE, { plan: { when: every } });
	await w.past(skip, 300 * MINUTE, { plan: { when: every, missed: "skip" } });
	await w.restart();
	assert.equal((await w.card(once, ended, "the one made up for")).runs.length, 1);
	const missed = await w.card(skip, ended, "the one let go");
	assert.deepEqual(
		missed.runs.map(({ state, note }) => [state, note]),
		[["missed", "off"]],
	);
	assert.equal((await answers(session)).answers.length, 1);
	// Again: nothing more is owed.
	await w.restart();
	await w.poke();
	assert.equal((await w.card(once, ended, "still one")).runs.length, 1);
	assert.equal((await answers(session)).answers.length, 1);
});

it("doesn't send again what it was sending as Pi stopped", async () => {
	const session = await w.session("S");
	const auto = await w.automation({ act: { kind: "message", to: session, toName: "S", text: "Hi" } });
	await w.past(auto, 90 * MINUTE);
	await w.poke();
	const { runs } = await w.card(auto, ended, "the run");
	// The cut came after the session had taken it, before that was written.
	const { Store } = await import("../store.ts");
	await w.asServer(async (ctx) => (await ctx.get(Store, {})).reopen({ id: runs[0]!.id }, ctx));
	await w.restart();
	const card = await w.card(auto, (card) => card.runs[0]!.state === "running" || ended(card), "taken up again");
	assert.equal(card.runs.length, 1);
	assert.equal((await answers(session)).answers.length, 1);
});

it("opens a session, found again and not opened twice after a cut", async () => {
	const auto = await w.automation({ act: { kind: "session", name: "Deps", brief: "Update them." } });
	await w.past(auto, 90 * MINUTE);
	await w.poke();
	const { runs } = await w.card(auto, ended, "the run");
	assert.equal(runs[0]!.state, "done");
	const named = async () => (await w.childrenOf(w.pi)).filter(({ name }) => name.startsWith("Deps · "));
	assert.equal((await named()).length, 1);
	const { Store } = await import("../store.ts");
	await w.asServer(async (ctx) => (await ctx.get(Store, {})).reopen({ id: runs[0]!.id, forget: true }, ctx));
	await w.restart();
	await w.card(auto, (card) => card.runs[0]!.session !== null, "its session again");
	assert.equal((await named()).length, 1);
});

it("opens a captain's session in its crew, and waits while the crew is full", { timeout: 120_000 }, async () => {
	const { place, session } = await w.captain("Mobile");
	await w.session("Crew 1", place);
	const row = await w.thingAt(place, { name: "ram4.captains.logbook" });
	await w.setCrewLimit(place, row, 1);
	const auto = await w.automation({ act: { kind: "session", name: "Check", brief: "Look." } }, place);
	const at = stamp(Date.now() - 60 * MINUTE, zone).slice(0, 16);
	await w.past(auto, 90 * MINUTE, {
		plan: { when: { kind: "once", at, zone } },
		owner: { kind: "captain", session, name: "Mobile" },
	});
	// As if it had come due forty minutes ago and waited since.
	const { Store } = await import("../store.ts");
	await w.asServer(async (ctx) => (await ctx.get(Store, {})).fall({ now: Date.now() - 40 * MINUTE }, ctx));
	await w.poke();
	const waiting = await w.card(auto, (card) => card.runs[0]?.note === "room", "no room", place);
	assert.equal(waiting.runs[0]!.state, "waiting");
	assert.match(waiting.runs[0]!.text, /flock is full: 1 of 1/);
	const count = async () => (await w.childrenOf(place)).filter(({ name }) => name.startsWith("Check · ")).length;
	assert.equal(await count(), 0);
	// Its owner is told that it waits, once.
	while ((await w.inbox()).length === 0) await new Promise((resolve) => setTimeout(resolve, 200));
	await w.setCrewLimit(place, row, 2);
	const card = await w.asServer(async () => w.card(auto, ended, "the run", place));
	assert.equal(card.runs[0]!.state, "done");
	assert.equal(await count(), 1);
	assert.equal((await w.inbox()).length, 1);
});

it("skips while the run before goes on, or holds one back", async () => {
	const { Store } = await import("../store.ts");
	const session = await w.session("S");
	const act = { kind: "message", to: session, toName: "S", text: "Hi" } as const;
	for (const overlap of ["skip", "wait"] as const) {
		const auto = await w.automation({ act, overlap });
		const fall = (now: number) => w.asServer(async (ctx) => (await ctx.get(Store, {})).fall({ now }, ctx));
		const start = Date.now();
		// Three in a row, none of them ended: only the store is asked, so nothing begins them.
		for (const hours of [1, 2, 3]) await fall(start + hours * 60 * MINUTE);
		const states = (await w.card(auto, ({ runs }) => runs.length >= 3, "three")).runs.map(({ state }) => state);
		assert.equal(states.filter((state) => state === "skipped").length, 2, overlap);
	}
});

it("pauses itself, saying why, once its owner may not write there", async () => {
	const session = await w.session("S");
	const ann = await person(w.server(), { name: "Ann" }, context);
	const auto = await w.automation({ act: { kind: "message", to: session, toName: "S", text: "Hi" } });
	await w.past(auto, 90 * MINUTE, { owner: { kind: "person", person: ann.person } });
	await w.poke();
	const card = await w.card(auto, ({ state }) => state === "stopped", "the pause");
	assert.equal(card.note, "access");
	assert.deepEqual(card.next, []);
	assert.equal((await answers(session)).answers.length, 0);
});

it("pauses itself when whom it writes to is archived", async () => {
	const session = await w.session("S");
	const auto = await w.automation({ act: { kind: "message", to: session, toName: "S", text: "Hi" } });
	await w.as(w.owner, async (ctx) => {
		const pi = withTicks(await ctx.get(Workspace, { workspace: w.pi }), "move")!;
		await pi.archiveWorkspace({ workspace: session, archived: true }, ctx);
	});
	await w.past(auto, 90 * MINUTE);
	await w.poke();
	assert.equal((await w.card(auto, ({ state }) => state === "stopped", "the pause")).note, "gone");
});

it("runs nothing in a copy until a person says so, and makes up for nothing then", async () => {
	const session = await w.session("S");
	const auto = await w.automation({ act: { kind: "message", to: session, toName: "S", text: "Hi" } });
	// What a backup restored elsewhere lacks.
	await rm(join(w.server().dataDir, "automations-pi.json"));
	await w.restart();
	await w.past(auto, 90 * MINUTE);
	await w.poke();
	await new Promise((resolve) => setTimeout(resolve, 1_500));
	assert.equal((await w.card(auto, () => true, "it")).runs.length, 0);
	await assert.rejects(
		w.edit(auto, (edit, ctx) => edit.tryNow({}, ctx)),
		/nothing runs/,
	);
	// A restart asks again.
	await w.restart();
	await w.desk((edit, ctx) => edit.confirmHere({}, ctx));
	const card = await w.card(auto, ended, "what it missed");
	assert.deepEqual(
		card.runs.map(({ state, note }) => [state, note]),
		[["missed", "held"]],
	);
	assert.ok(card.next[0]! > Date.now());
	assert.equal((await answers(session)).answers.length, 0);
	await w.edit(auto, (edit, ctx) => edit.tryNow({}, ctx));
	assert.equal((await w.card(auto, (card) => card.runs.length === 2 && ended(card), "a try")).runs[0]!.state, "done");
});

it("holds everything while all are paused", async () => {
	const session = await w.session("S");
	const auto = await w.automation({ act: { kind: "message", to: session, toName: "S", text: "Hi" } });
	await w.desk((edit, ctx) => edit.pauseAll({ on: true }, ctx));
	await new Promise((resolve) => setTimeout(resolve, 300));
	await w.past(auto, 90 * MINUTE);
	await w.poke();
	await new Promise((resolve) => setTimeout(resolve, 1_000));
	assert.equal((await w.card(auto, () => true, "it")).runs.length, 0);
	await w.desk((edit, ctx) => edit.pauseAll({ on: false }, ctx));
	assert.equal((await w.card(auto, ended, "noted")).runs[0]!.state, "missed");
});

it("refuses less than five minutes, on the server", async () => {
	const session = await w.session("S");
	const act = { kind: "message", to: session, toName: "S", text: "Hi" } as const;
	for (const when of [
		{ kind: "every", minutes: 4, from: 0, zone },
		{ kind: "cron", expression: "*/4 * * * *", zone },
		{ kind: "cron", expression: "0,58 * * * *", zone },
	] as const)
		await assert.rejects(w.automation({ act, when }), /at least 5 minutes/);
	const auto = await w.automation({ act, when: { kind: "cron", expression: "*/5 * * * *", zone } });
	const {
		next: _next,
		runs: _runs,
		owner: _owner,
		state: _state,
		note: _note,
		...plan
	} = await w.card(auto, () => true, "it");
	await assert.rejects(
		w.edit(auto, (edit, ctx) => edit.change({ ...plan, when: { kind: "cron", expression: "* * * * *", zone } }, ctx)),
		/at least 5 minutes/,
	);
});
