// What doesn't end, or doesn't answer, holds up nobody's cut, and is told.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { after, before, it } from "node:test";
import {
	type Context,
	BACKGROUND_CONTEXT as context,
	type SessionId,
	Workspace,
	withCancel,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { MARK } from "../contract.ts";
import { Guard } from "../guard.ts";
import { Processes } from "../processes.ts";
import { everyoneWords } from "../state.ts";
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
	const cutting = w.access((access, ctx) => access.cutAll({ lower: true }, ctx));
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
	await w.access((access, ctx) => access.restore({}, ctx));
});

it("those that Pi doesn't answer for are told, tried again, and nobody says that it is cut for everyone", async () => {
	const runtime = (await w.server().host.registry(ServerRuntime, context)).value;
	const stuck = new Set<string>(await w.many("Stuck", 3));
	let hangs = true;
	// A Pi whose Share never answers for some.
	const host = {
		root: (fn: (ctx: object) => Promise<unknown>, at: Context, options: object) =>
			runtime.host.root(
				(ctx) =>
					fn(
						new Proxy(ctx, {
							get: (target, key) => {
								const value = Reflect.get(target, key);
								if (key !== "get") return typeof value === "function" ? value.bind(target) : value;
								return async (contract: { name?: string }, params: object) => {
									const held = await (target.get as (...args: unknown[]) => Promise<object>)(contract, params);
									if (contract !== (Workspace as unknown)) return held;
									return new Proxy(held, {
										get: (of, name) => {
											const member = Reflect.get(of, name);
											if (name !== "setRole") return typeof member === "function" ? member.bind(of) : member;
											return (args: { party: { session: string } }, own: unknown) =>
												hangs && stuck.has(args.party.session)
													? new Promise(() => undefined)
													: (member as (...all: unknown[]) => unknown).call(of, args, own);
										},
									});
								};
							},
						}) as object,
					),
				at,
				options,
			),
	};
	const guard = new Guard(
		() => new Proxy(runtime, { get: (of, key) => (key === "host" ? host : Reflect.get(of, key)) }),
	);
	const { context: own, cancel } = withCancel(context);
	void runtime.host.root((root) => guard.run(root), own).catch(() => undefined);
	try {
		await eventually("it knows them", async () => (await guard.view().catch(() => undefined))?.whole);
		const cutting = guard.cutAll(true, { person: w.owner.person, name: "Ann" });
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
