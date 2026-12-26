import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { type Context, BACKGROUND_CONTEXT as context, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { NodeExecutionEnv } from "@earendil-works/pi-roam/v1/server";
import type { MachineHost } from "@earendil-works/pi-roam/v1/server/environments";
import { Monitor, PACE, type Pace } from "../monitor.ts";
import { eventually } from "./world.ts";

const PLACE = "place" as WorkspaceId;
const id = (name: string) => name as MachineId;
const FAST: Pace = {
	...{ every: 0.02, turns: 5, quietMs: 60, keepMs: 400, lingerMs: 40, firstMs: 300, silentMs: 150 },
	...{ againMs: 50, longestMs: 100, noticeMs: 10 },
};
const TURN = (cpu: number) =>
	`@turn\nos Linux\ncores 2\nup 10 1\nstat cpu  ${cpu} 0 0 ${cpu} 0 0 0 0\nMemTotal: 1000000\nMemAvailable: 600000\n@end\n`;

type Hear = (text: string) => void;
/** What each machine does when its program starts; none: it tells its turns and ends. */
let does: Record<string, ((hear: Hear, signal: AbortSignal) => Promise<unknown>) | "unreachable" | "never" | "windows">;
let started: string[];
let running: Set<AbortSignal>;
let lines: string[];
let monitor: Monitor;
const loose: unknown[] = [];
const onLoose = (error: unknown) => loose.push(error);
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const reach = async (_place: WorkspaceId, machine: MachineId): Promise<MachineHost | undefined> => {
	const how = does[machine];
	if (how === "unreachable") throw new Error("refused");
	if (how === "never") return new Promise(() => {});
	const exec = async (argv: string[], { onOutput }: { onOutput: (...args: unknown[]) => void }, context: Context) => {
		const signal = context.abortSignal!;
		started.push(`${machine} ${argv.at(-3)}`);
		running.add(signal);
		signal.addEventListener("abort", () => running.delete(signal));
		const hear: Hear = (text) => onOutput(text, context, { stream: "stdout" });
		if (typeof how === "function") await how(hear, signal);
		else
			for (let turn = 1; turn <= Number(argv.at(-3)); turn++) {
				hear(TURN(started.length * 100 + turn));
				await pause(10);
			}
		running.delete(signal);
		return { ok: true, value: { exitCode: 0 } };
	};
	return { env: { exec }, home: "/", platform: how === "windows" ? "windows" : "posix" } as unknown as MachineHost;
};

beforeEach(() => {
	does = {};
	started = [];
	running = new Set();
	lines = [];
	monitor = new Monitor(reach, (line) => lines.push(line), FAST);
	process.on("unhandledRejection", onLoose);
});
afterEach(async () => {
	monitor.close();
	await pause(50);
	process.off("unhandledRejection", onLoose);
	assert.deepEqual(loose.splice(0), []);
	assert.equal(running.size, 0, "nothing runs once closed");
});

it("one program a machine, whoever looks, and one after another", async () => {
	let told = 0;
	monitor.listen(() => told++);
	const [one, other] = [{}, {}];
	monitor.look(one, PLACE, [id("a"), id("b")]);
	monitor.look(other, PLACE, [id("a")]);
	await eventually("both", () => monitor.view(id("a")).now?.cpu === 50 && monitor.view(id("b")).now?.cpu === 50);
	assert.equal(running.size, 2);
	assert.deepEqual(started.slice(0, 2), ["a 5", "b 5"]);
	await eventually("the next ones", () => started.filter((each) => each === "a 5").length >= 3);
	assert.equal(monitor.view(id("a")).state, "on", "no blink from one program to the next");
	assert.ok(told > 0);
	monitor.look(one, PLACE, []);
	await pause(80);
	assert.equal(monitor.view(id("a")).state, "on", "the other still looks");
	assert.equal(monitor.view(id("b")).now, null);
});

it("nobody looking: once in a while, and after a time not even that", async () => {
	const looker = {};
	monitor.look(looker, PLACE, [id("a")]);
	await eventually("it tells", () => monitor.view(id("a")).now !== null);
	monitor.look(looker, PLACE, []);
	await pause(60);
	const { state, now } = monitor.view(id("a"));
	assert.deepEqual([state, now, running.size], ["waiting", null, 0], "what it had isn't told as of now");
	started = [];
	await pause(250);
	assert.ok(started.length >= 2 && started.length <= 5, `${started.length} measures`);
	assert.ok(started.every((each) => each === "a 1"));
	await pause(300);
	started = [];
	await pause(300);
	assert.deepEqual(started, [], "forgotten");
	// Looked at again, at once.
	monitor.look(looker, PLACE, [id("a")]);
	await eventually("again", () => monitor.view(id("a")).now !== null, 1);
});

it("one that is off, hangs or goes silent says since when, and holds up nobody", async () => {
	const from = Date.now();
	const silent = async (hear: Hear, signal: AbortSignal) => {
		hear(TURN(1));
		await new Promise((resolve) => signal.addEventListener("abort", resolve));
	};
	does = { off: "unreachable", hangs: "never", silent, windows: "windows" };
	monitor.look({}, PLACE, ["off", "hangs", "good", "silent", "windows"].map(id));
	await eventually("the good one", () => monitor.view(id("good")).now, 0.25);
	await eventually("the others", () =>
		["off", "hangs", "silent"].every((each) => monitor.view(id(each)).state === "off"),
	);
	assert.equal(monitor.view(id("windows")).state, "cannot");
	assert.equal(monitor.view(id("good")).state, "on");
	for (const each of ["off", "hangs", "silent"]) {
		const { now, since, short } = monitor.view(id(each));
		assert.deepEqual([now, short], [null, []]);
		assert.ok(since >= from && since <= Date.now(), `${each} ${since - from}`);
	}
	const { since } = monitor.view(id("off"));
	await pause(200);
	assert.equal(monitor.view(id("off")).since, since, "since the first time, not the last try");
	assert.equal(lines.filter((line) => line === "off off").length, 1, "said once, not at each try");
	does.off = async (hear) => {
		hear(TURN(1));
		await pause(400);
	};
	await eventually("back", () => monitor.view(id("off")).state === "on");
	assert.ok(lines.includes("off on"));
});

it("a machine that floods or tells nonsense is cut, and nothing else breaks", async () => {
	does = {
		flood: async (hear, signal) => {
			while (!signal.aborted) {
				hear("x".repeat(50_000));
				await pause(1);
			}
		},
		many: async (hear) => hear(TURN(1).repeat(500)),
		nonsense: async (hear) => hear("@turn\nos Linux\nMemTotal: potato\n@end\n"),
		mute: async () => undefined,
	};
	monitor.look({}, PLACE, ["flood", "many", "nonsense", "mute", "good"].map(id));
	await eventually("cut", () => ["flood", "many", "mute"].every((each) => monitor.view(id(each)).state === "off"));
	assert.equal(monitor.view(id("nonsense")).state, "cannot");
	assert.equal(monitor.view(id("good")).state, "on");
});

it("on this machine: closing ends its program", { skip: process.platform === "win32" }, async () => {
	const env = new NodeExecutionEnv({ cwd: "/" });
	const real = new Monitor(
		async () => ({ env, home: "/", platform: "posix" }) as unknown as MachineHost,
		() => {},
		{ ...PACE, every: 1 },
	);
	real.look({}, PLACE, [id("this")]);
	await eventually("its CPU", () => real.view(id("this")).now?.cpu != null);
	const alive = async () => {
		let output = "";
		const onOutput = (text: string) => {
			output += text;
		};
		await env.exec(["ps", "-eo", "stat,args"], { onOutput }, context);
		return output.split("\n").filter((line) => line.endsWith("machine-usage 100 1 60"));
	};
	assert.ok((await alive()).length >= 1);
	real.close();
	await pause(500);
	assert.deepEqual(await alive(), []);
});
