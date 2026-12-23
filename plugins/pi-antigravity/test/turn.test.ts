// Turns on a machine: real processes of a stand-in CLI, started as Pi starts a harness's.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, test } from "node:test";
import { isRetryableAssistantError } from "@earendil-works/pi-ai/utils/retry";
import { BACKGROUND_CONTEXT, type Context } from "@earendil-works/pi-roam/v1";
import { createContextKey, withContextValue } from "@earendil-works/chord/context";
import { NodeExecutionEnv } from "@earendil-works/pi-roam/v1/server";
import type { ExecutionEnv, Message } from "@earendil-works/pi-roam/v1/worker";
import type { MachineProcess, MachineProcessStarter } from "@earendil-works/pi-roam/v1/worker/environments";
import { CLIS } from "../cli/all.ts";
import type { Allowed, TurnEvent } from "../cli/harness.ts";
import { handoffPrompt } from "../handoff.ts";
import { locationFor } from "../place.ts";
import { forgetChecks, partway, type Place, run, runTurn } from "../turn.ts";

const home = await mkdtemp(join(tmpdir(), "harness-home-"));
const work = join(home, "work");
await mkdir(work);
await mkdir(join(home, ".local/bin"), { recursive: true });
process.env.HOME = home;
process.env.PATH = "/usr/bin:/bin";
process.env.SECRET_OF_PI = "leak";
after(() => rm(home, { recursive: true, force: true }));

const READ: Allowed = { read: true, write: false, run: false };
const ALL: Allowed = { read: true, write: true, run: true };

/** A program on the test's machine: `turn` is what it does on a turn, a shell script. */
async function install(program: string, turn: string, { status = 0 } = {}): Promise<void> {
	const file = join(home, ".local/bin", program);
	await writeFile(
		file,
		`#!/bin/sh
case "$*" in
	*--version*) echo "codex-cli 0.180.0"; exit 0 ;;
	"exec --help") echo "--ignore-user-config --ignore-rules --ephemeral"; exit 0 ;;
	"login status") exit ${status} ;;
esac
env | sort > "${home}/env"; pwd > "${home}/pwd"; printf '%s\\n' "$@" > "${home}/args"; cat > "${home}/stdin"
${turn}
`,
	);
	await chmod(file, 0o755);
}

/** This device's starter, as the environments plugin's: pipes, its own process group. */
const start: MachineProcessStarter["start"] = async (env, { argv, onStdout, onStderr }, context): Promise<MachineProcess> => {
	carried.push(context.value(OwnKey) === true);
	const child = spawn(argv[0]!, argv.slice(1), { cwd: (env as { cwd: string }).cwd, detached: true });
	child.stdout.on("data", onStdout);
	child.stderr.on("data", (bytes) => onStderr?.(bytes));
	child.stdin.on("error", () => {});
	let closed = false;
	return {
		write: (data) => void child.stdin.write(data),
		closeStdin: () => void child.stdin.end(),
		close: () => {
			closed = true;
			try {
				process.kill(-child.pid!, "SIGKILL");
			} catch {
				// Ended already.
			}
		},
		exited: new Promise((resolve, reject) => {
			child.once("close", (code) => (closed || code === null ? reject(new Error("lost")) : resolve(code)));
		}),
	};
};

/** Marks the worker's context: whatever reaches the machine must carry it. */
const OwnKey = createContextKey<true>("test.own");
const own = withContextValue(OwnKey, true as const, BACKGROUND_CONTEXT);
const carried: boolean[] = [];
const real = new NodeExecutionEnv({ cwd: work });
const env = new Proxy(real, {
	get: (target, name) => {
		const value = Reflect.get(target, name);
		if (typeof value !== "function") return value;
		return (...args: unknown[]) => {
			carried.push((args.at(-1) as Context).value(OwnKey) === true);
			return value.apply(target, args);
		};
	},
}) as unknown as ExecutionEnv;
const place: Place = { machine: "m1", name: "oracle", folder: work, env, context: own };
const DONE = `echo '{"type":"item.completed","item":{"type":"agent_message","text":"ok"}}'; echo '{"type":"turn.completed","usage":{"output_tokens":2}}'`;
const TOOL = `echo '{"type":"item.started","item":{"type":"command_execution","command":"make"}}'`;

const turn = (allowed: Allowed | undefined, signal?: AbortSignal, events: TurnEvent[] = [], begin = start) =>
	runTurn(CLIS.codex, place, begin, { model: "m", prompt: "héllo", allowed }, (event) => events.push(event), signal);
const retried = (error: unknown) =>
	isRetryableAssistantError({ stopReason: "error", errorMessage: (error as Error).message } as never);

beforeEach(async () => {
	forgetChecks();
	await rm(join(home, ".local/bin"), { recursive: true, force: true });
	await mkdir(join(home, ".local/bin"));
});

test("a turn runs in the session's folder, with an environment of its own and the prompt on stdin", async () => {
	await install("codex", DONE);
	const events: TurnEvent[] = [];
	assert.deepEqual(await turn(ALL, undefined, events), { output: 2 });
	assert.deepEqual(events, [{ kind: "text", text: "ok" }]);
	assert.equal((await readFile(join(home, "pwd"), "utf8")).trim(), work);
	assert.equal(await readFile(join(home, "stdin"), "utf8"), "héllo");
	const env = await readFile(join(home, "env"), "utf8");
	assert.doesNotMatch(env, /SECRET_OF_PI/);
	assert.match(env, new RegExp(`^HOME=${home}$`, "m"));
	assert.match(env, new RegExp(`^PATH=${home}/.local/bin:${home}/.opencode/bin:`, "m"));
	assert.deepEqual(
		env.split("\n").flatMap((line) => /^(\w+)=/.exec(line)?.[1] ?? []).filter((name) => !["PWD", "_", "SHLVL", "OLDPWD"].includes(name)),
		["HOME", "LANG", "LOGNAME", "NO_COLOR", "PATH", "SHELL", "TERM", "TMPDIR", "USER"],
	);
});

test("everything done on the machine carries the worker's context, its cleanup too", async () => {
	await install("codex", DONE);
	carried.length = 0;
	await turn(undefined, new AbortController().signal);
	await new Promise((resolve) => setTimeout(resolve, 100));
	assert.ok(carried.length >= 4, String(carried.length));
	assert.ok(carried.every(Boolean));
});

test("a request without tools gets an empty folder, gone after it", async () => {
	await install("codex", `ls -A > "${home}/ls"; ${DONE}`);
	await turn(undefined);
	const cwd = (await readFile(join(home, "pwd"), "utf8")).trim();
	assert.notEqual(cwd, work);
	assert.equal(await readFile(join(home, "ls"), "utf8"), "");
	await new Promise((resolve) => setTimeout(resolve, 200));
	await assert.rejects(readdir(cwd));
});

test("says what is wrong and where, before starting anything", async () => {
	await assert.rejects(turn(READ), /^Error: Codex is not installed on oracle\.$/);
	await install("codex", DONE, { status: 1 });
	await assert.rejects(turn(READ), /^Error: Codex is not signed in on oracle: run `codex login --device-auth` there\.$/);
	const broken = { ...place, env: { exec: async () => ({ ok: false, error: new Error("connection lost") }) } as never };
	await assert.rejects(
		runTurn(CLIS.codex, broken, start, { model: "m", prompt: "", allowed: READ }, () => {}, undefined),
		/^Error: oracle can't be reached now, so Codex can't work there\.$/,
	);
});

test("a sign-in lost since the last check is what the turn says", async () => {
	await install("codex", DONE);
	await turn(READ);
	await install("codex", "echo 'token expired' >&2; exit 1", { status: 1 });
	await assert.rejects(turn(READ), /is not signed in on oracle/);
});

test("a turn that fails after tools ran is never run again by itself", async () => {
	await install("codex", `${TOOL}; echo '{"type":"turn.failed","error":{"message":"503 overloaded, connection lost"}}'; exit 1`);
	const error = await turn(ALL).catch((each: unknown) => each);
	assert.match(String(error), /stopped partway, after using tools\. Check what it changed/);
	assert.equal(retried(error), false);
	// Without a tool, a passing failure is Pi's to try again.
	await install("codex", `echo '{"type":"turn.failed","error":{"message":"503 overloaded"}}'; exit 1`);
	assert.equal(retried(await turn(ALL).catch((each: unknown) => each)), true);
	for (const why of ["timed out", "HTTP 429", "rate limit", "socket hang up", "fetch failed", "stream was interrupted", "terminated", "ECONNRESET", "Connection closed.", "provider returned error", "internal error", ""])
		assert.equal(retried(partway("Codex", why)), false, why);
	assert.match(partway("Codex", "the patch did not apply").message, /\(the patch did not apply\)/);
});

test("a machine lost while it may have been changing things stops the turn for good", async () => {
	const lost: MachineProcessStarter["start"] = async () => ({
		write: () => {}, closeStdin: () => {}, close: () => {}, exited: Promise.reject(new Error("connection closed")),
	});
	await install("codex", DONE);
	const error = await turn(ALL, undefined, [], lost).catch((each: unknown) => each);
	assert.match(String(error), /stopped partway/);
	assert.equal(retried(error), false);
	await assert.rejects(turn(READ, undefined, [], lost), /can't be reached now/);
});

test("stopping ends the whole process group", async () => {
	await install("codex", `${TOOL}; (sleep 1; echo alive > "${home}/late") & sleep 30`);
	const stop = new AbortController();
	const events: TurnEvent[] = [];
	const going = turn(ALL, stop.signal, events);
	setTimeout(() => stop.abort(), 500);
	const began = Date.now();
	await assert.rejects(going, { name: "AbortError" });
	assert.ok(Date.now() - began < 5_000);
	await new Promise((resolve) => setTimeout(resolve, 1_300));
	await assert.rejects(readFile(join(home, "late")));
});

test("lines are whole whatever the chunks, inside a character too", async () => {
	const bytes = Buffer.from('{"a":"ñandú 🥭"}\r\n{"b":"é"}');
	for (const size of [1, 2, 3, 5, 7]) {
		const lines: string[] = [];
		const ended = await run(
			async ({ onStdout, onStderr }) => {
				for (let at = 0; at < bytes.length; at += size) onStdout(bytes.subarray(at, at + size));
				onStderr(Buffer.from("err"));
				return { write: () => {}, closeStdin: () => {}, close: () => {}, exited: Promise.resolve(0) };
			},
			"",
			(line) => lines.push(line),
			undefined,
		);
		assert.deepEqual(lines.map((line) => JSON.parse(line)), [{ a: "ñandú 🥭" }, { b: "é" }]);
		assert.deepEqual(ended, { kind: "exited", code: 0, stderr: "err" });
	}
});

const says = (machine: string | undefined) =>
	[{ role: "system", content: "", timestamp: 0, ...(machine === undefined ? {} : { sections: { machine } }) }] as unknown as Message[];

test("the turn's machine is the one its messages name", () => {
	const at = (machine: string, folder: string) => ({ machine, folder }) as never;
	const names: Record<string, string> = { m1: "oracle", m2: "patio", m3: "oracle" };
	const nameOf = (machine: string) => names[machine];
	const locations = { 1: at("m1", "/w"), 2: at("m2", "/w"), 3: at("m2", "/x") } as never;
	assert.deepEqual(locationFor(says("Tools run on patio, in /w."), locations, nameOf, true), at("m2", "/w"));
	assert.deepEqual(locationFor(says("<machine>\nTools run on oracle, in /w.\n</machine>"), locations, nameOf, true), at("m1", "/w"));
	// Two machines of one name, or none known by name: refused, never guessed.
	assert.throws(
		() => locationFor(says("Tools run on oracle, in /w."), { 1: at("m1", "/w"), 2: at("m3", "/w") } as never, nameOf, true),
		/more than one machine/,
	);
	assert.throws(() => locationFor(says("Tools run on patio, in /w."), locations, () => undefined, true), /more than one machine/);
	assert.deepEqual(locationFor(says("Tools run on new, in /x."), locations, () => undefined, true), at("m2", "/x"));
	// The one there has another name: it isn't that one.
	assert.throws(() => locationFor(says("Tools run on ovh, in /x."), locations, nameOf, true), /choose where this session works/);
	assert.throws(() => locationFor(says("No machine is available here: commands cannot run."), locations, nameOf, true), /choose where/);
	assert.deepEqual(locationFor(says(undefined), locations, nameOf, false), at("m1", "/w"));
	assert.throws(() => locationFor(says(undefined), {} as never, nameOf, false), /choose where/);
});

const messages = [
	{ role: "system", content: "SYSTEM", timestamp: 0 },
	{ role: "user", content: "first", timestamp: 1 },
	{
		role: "assistant", provider: "openai", model: "gpt", timestamp: 2,
		content: [
			{ type: "thinking", thinking: "SECRET" },
			{ type: "text", text: "did it" },
			{ type: "toolCall", id: "1", name: "bash", arguments: { command: "ls" } },
		],
	},
	{ role: "toolResult", toolCallId: "1", toolName: "bash", content: [{ type: "text", text: "a.txt" }], isError: false, timestamp: 3 },
	{ role: "user", content: "second", timestamp: 4 },
] as unknown as Message[];

test("hands over the talk and the newest message once, without reasoning or Pi's prompt", () => {
	const prompt = handoffPrompt(messages, "/work");
	for (const text of ["first", "did it", '"command":"ls"', "a.txt", "newest message:\n\nsecond"]) assert.ok(prompt.includes(text), text);
	assert.equal(prompt.split("second").length, 2);
	assert.ok(!prompt.includes("SECRET") && !prompt.includes("SYSTEM"));
	assert.ok(handoffPrompt(messages.slice(0, -1), "/work").endsWith("Continue the work above where it stopped."));
	assert.ok(handoffPrompt(messages, undefined).startsWith("SYSTEM"));
	assert.match(handoffPrompt(messages, "/work", 10), /earlier entries left out/);
});
