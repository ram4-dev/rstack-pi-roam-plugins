// What doesn't end, or doesn't answer, holds up nobody's cut, and is told.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { after, before, it } from "node:test";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import { MARK } from "../contract.ts";
import { Processes } from "../processes.ts";
import { everyoneWords, stateOf } from "../state.ts";
import { guardOn } from "./other-guard.ts";
import { bash, eventually, pause, type World, world } from "./world.ts";

let w: World;
before(async () => {
	w = await world();
});
after(() => w?.close());

it("a program that won't end holds up neither the cut of the others nor of those that come", async () => {
	const s = await w.session("Stubborn", [
		bash(`setsid nohup sh -c 'trap "" TERM; ${w.loop("stubborn")}' >/dev/null 2>&1 &`),
		bash(`trap "" TERM; ${w.loop("front")}`),
		"ok",
	]);
	const others = await w.many("Other", 5);
	await w.say(s);
	await eventually("it runs", () => w.size("stubborn") && w.size("front"));
	const began = Date.now();
	const cutting = w.cutAll();
	const late = await w.session("Late", [bash(`echo x > ${w.file("late")}`), "ok"]);
	await eventually(
		"all are without it",
		async () => !(await Promise.all([s, late, ...others].map((one) => w.may(one)))).some(Boolean),
		3_000,
	);
	console.log(`» all without it in ${Date.now() - began} ms`);
	await cutting;
	await w.turn(late);
	assert.equal(w.read("late"), null);
	await w.settled(s);
	assert.deepEqual([await w.grows("stubborn"), await w.grows("front")], [false, false]);
	await w.restore();
});

it("those that Pi doesn't answer for are told, tried again, and nobody says that it is cut for everyone", async () => {
	const stuck = new Set<string>(await w.many("Stuck", 3));
	let hangs = true;
	// A Pi whose Share never answers for some.
	const { guard, cancel } = await guardOn(w, (member, call, [args]) =>
		member === "setRole" && hangs && stuck.has((args as { party: { session: string } }).party.session)
			? new Promise(() => undefined)
			: call(),
	);
	try {
		await eventually("it knows them", async () => (await guard.view().catch(() => undefined))?.whole);
		const cutting = guard.cutAll(true, "Ann");
		// Meanwhile the others are cut, and the page says how many.
		await pause(1_500);
		const said = await guard.view();
		assert.deepEqual([...said.everyone.missing].sort(), ["Stuck 0", "Stuck 1", "Stuck 2"]);
		const t = ((name: string, ...why: unknown[]) => [name, ...why.slice(1)].join(" ")) as never;
		const all = said.agents.length;
		assert.equal(everyoneWords(said, 3, t), `everyoneSome ${all - 3} ${all}`);
		const late = await w.session("Meanwhile");
		await eventually("a new one is cut", async () => !(await w.may(late)), 3_000);
		await cutting;
		assert.equal((await guard.view()).everyone.missing.length, 3);
		hangs = false;
		await eventually("tried again", async () => (await guard.view()).everyone.missing.length === 0, 40_000);
		for (const session of stuck) assert.equal(await w.may(session as SessionId), false);
	} finally {
		cancel();
	}
});

it("one with a role of its own that couldn't be cut at first is tried again, and nobody is blamed for it", async () => {
	const own = await w.many("Own", 2);
	for (const session of own) await w.inPi(session, "editor");
	let hangs = true;
	const { guard, cancel } = await guardOn(w, (member, call, [args]) =>
		member === "setRole" && hangs && own.includes((args as { party: { session: SessionId } }).party.session)
			? new Promise(() => undefined)
			: call(),
	);
	const t = ((name: string) => name) as never;
	const rows = async () => (await guard.view()).agents.filter(({ session }) => own.includes(session));
	try {
		await eventually("it knows them", async () => (await guard.view().catch(() => undefined))?.whole);
		await guard.cutAll(true, "Ann");
		for (const row of await rows()) assert.deepEqual([row.may, stateOf(row, t).text], [true, "notCut"]);
		hangs = false;
		await eventually("tried again", async () => (await rows()).every(({ may, trouble }) => !may && trouble === ""));
		await guard.restore("Ann");
		for (const session of own) assert.equal(await w.may(session), true);
		// What was asked at first may still be written: until Pi answers, the page doesn't say that it is done.
		assert.deepEqual([...new Set((await rows()).map((row) => stateOf(row, t).text))], ["notGiven"]);
	} finally {
		cancel();
	}
});

it("a role that Pi writes long after it was asked is given back all the same", async () => {
	const [late] = await w.many("Long after", 1);
	let slow = true;
	const { guard, cancel } = await guardOn(w, async (member, call) => {
		if (member === "setRole" && slow) await pause(9_000);
		return call();
	});
	try {
		await eventually("it knows it", async () => (await guard.view().catch(() => undefined))?.whole);
		await guard.cut([late!], true, "Ann");
		slow = false;
		// The first is on its way still.
		await guard.give(late!, "Ann");
		await pause(2_000);
		assert.equal(await w.may(late!), true);
		assert.equal((await guard.view()).agents.find(({ session }) => session === late)?.how, "free");
	} finally {
		cancel();
	}
});

it("what a person starts from a Pi that an agent's command started is not taken for that agent's", async () => {
	const session = "01a2adc1-250c-713a-be8d-000000000000";
	/** Let loose, as a program that outlives what started it. */
	const loose = (mark: string) =>
		Number(
			execFileSync("sh", ["-c", "setsid sleep 60 >/dev/null 2>&1 & echo $!"], {
				env: { ...process.env, [MARK]: mark },
			}).toString(),
		);
	const [server, theirs, other] = [loose(session), loose(session), loose(`${session}1`)];
	try {
		await pause(200);
		const { of } = await new Processes().look(new Map(), server);
		assert.equal(of.has(session), false);
		assert.deepEqual(
			of.get(`${session}1`)?.map(({ pid, sure }) => [pid, sure]),
			[[other, true]],
		);
	} finally {
		for (const pid of [server, theirs, other]) process.kill(pid, "SIGKILL");
	}
});
