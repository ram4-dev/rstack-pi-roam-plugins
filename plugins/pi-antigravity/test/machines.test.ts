// What each machine has: asked apart, kept, and what the picker makes of it.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ProviderRows } from "@earendil-works/pi-roam/v1/providers";
import type { Runs } from "../cli/ask.ts";
import type { MachineHarnesses } from "../contract.ts";
import { CODEX, HARNESSES, OPENCODE } from "../harnesses.ts";
import { isAt, scopedRows, stopFor, stopsOf, thereOf } from "../picker/picker-scope.ts";
import { Prober } from "../prober.ts";

const machine = (id: string) => ({ machine: id, workspace: "w" }) as never;
/** A machine that has OpenCode with `models` and, signed out, Codex; nothing else. */
const has = (models: readonly string[]): Runs => ({
	exec: async (command, { onOutput }, context) => {
		const program = command[4];
		const say = (text: string) => onOutput(text, context, { stream: "stdout" });
		if (program === "opencode") say(`@version opencode v2.6.6\n@signed yes\n@models\n${models.join("\n")}\n`);
		else if (program === "codex") say("@version codex-cli 0.180.0\n@signed no\n");
		else {
			onOutput("pi-harness: missing\n", context, { stream: "stderr" });
			return { ok: true, value: { exitCode: 127 } };
		}
		return { ok: true, value: { exitCode: 0 } };
	},
});
const statuses = (prober: Prober, id: string) =>
	Object.fromEntries(prober.there(id as never).harnesses.map(({ harness, status }) => [harness, status]));

test("machines are asked at once, and one that hangs or fails holds no other", async () => {
	let release = () => {};
	const hung = new Promise<void>((resolve) => (release = resolve));
	const prober = new Prober(async ({ machine }) => {
		if (machine === ("down" as never)) throw new Error("connection refused");
		if (machine === ("slow" as never)) await hung;
		return has(machine === ("a" as never) ? ["opencode/x", "nan/y"] : ["opencode/x", "opencode/z"]);
	});
	let changes = 0;
	const stop = prober.listen(() => changes++);
	const all = prober.probe([machine("a"), machine("slow"), machine("down"), machine("b")]);
	await new Promise((resolve) => setTimeout(resolve, 50));
	assert.equal(changes, 12);
	assert.deepEqual(statuses(prober, "a"), {
		"claude-code": "notInstalled", codex: "signedOut", opencode: "ready", antigravity: "notInstalled",
	});
	assert.deepEqual(new Set(Object.values(statuses(prober, "down"))), new Set(["offline"]));
	assert.deepEqual(statuses(prober, "slow"), {});
	assert.deepEqual(prober.models(OPENCODE).map(({ model }) => model).sort(), ["nan/y", "opencode/x", "opencode/z"]);
	assert.deepEqual(prober.models(CODEX), []);
	release();
	await all;
	assert.equal(changes, 16);
	stop();
});

test("an answer serves until it is old, and a machine gone keeps its models known", async () => {
	let [asked, up] = [0, true];
	const prober = new Prober(async () => {
		asked++;
		if (!up) throw new Error("gone");
		return has(["opencode/x"]);
	});
	await prober.probe([machine("a")]);
	await prober.probe([machine("a")]);
	assert.equal(asked, 1);
	up = false;
	await prober.probe([machine("a")], [OPENCODE], true);
	assert.equal(asked, 2);
	assert.equal(statuses(prober, "a").opencode, "offline");
	assert.deepEqual(prober.models(OPENCODE).map(({ model }) => model), ["opencode/x"]);
	// Two askers at once are one question.
	up = true;
	await Promise.all([prober.probe([machine("a")], [OPENCODE], true), prober.probe([machine("a")], [OPENCODE], true)]);
	assert.equal(asked, 3);
});

const info = (model: string) => ({ model, name: model, reasoning: false, contextWindow: 1, cost: {} });
const rows = [
	{ provider: "p", name: "Anthropic", providerName: "Anthropic", models: [info("claude-x")] },
	{ provider: "o", name: "OpenCode", providerName: "OpenCode", models: [info("opencode/x"), info("nan/y")] },
	{ provider: "c", name: "Mi Codex", providerName: "Codex", models: [info("gpt-6-luna")] },
	{ provider: "g", name: "Antigravity", providerName: "Antigravity", models: [] },
] as unknown as ProviderRows[];
const there = (harness: string, status: string, models: string[] = []) => ({ harness, status, detail: "", version: "", models });
const machines = [
	{ machine: "a", name: "oracle", at: 1, harnesses: [there("opencode", "ready", ["opencode/x"]), there("codex", "signedOut")] },
	{ machine: "b", name: "patio", at: 1, harnesses: [there("opencode", "ready", ["opencode/x", "nan/y"]), there("codex", "ready", ["gpt-6-luna"])] },
] as unknown as MachineHarnesses[];
const offered = (where: Parameters<typeof scopedRows>[1], harness: string) =>
	scopedRows(rows, where)
		.filter((row) => isAt(row, stopsOf(scopedRows(rows, where)).find(({ id }) => id === harness)!))
		.flatMap(({ models }) => models.map(({ model }) => String(model)));

test("the picker lists every harness always, and only what the session's machine has", () => {
	const onA = { machine: "a", machines };
	const names = stopsOf(scopedRows(rows, onA)).map(({ name }) => name);
	assert.deepEqual(names, ["Anthropic", "Claude Code", "Codex", "OpenCode", "Antigravity"]);
	assert.equal(HARNESSES.length, 4);
	assert.deepEqual(offered(onA, "opencode"), ["opencode/x"]);
	assert.deepEqual(offered(onA, "codex"), []);
	assert.equal(thereOf(onA, "codex")?.status, "signedOut");
	assert.deepEqual(offered(onA, "p"), ["claude-x"]);
	assert.deepEqual(offered({ machine: "b", machines }, "codex"), ["gpt-6-luna"]);
	// The choice made stays its harness's, also where the machine lacks it.
	assert.equal(stopFor(rows, "c"), "codex");
	assert.equal(stopFor(rows, "p"), "p");
});

test("where no machine is chosen all is offered, with the machines that have it", () => {
	const anywhere = { machine: undefined, machines };
	assert.deepEqual(offered(anywhere, "opencode"), ["opencode/x", "nan/y"]);
	const row = (group: string) => scopedRows(rows, anywhere).find((each) => each.group === group)!;
	assert.equal(row("o/opencode").on?.get("opencode/x"), "oracle, patio");
	assert.equal(row("o/nan").on?.get("nan/y"), "patio");
	assert.deepEqual(offered(undefined, "opencode"), ["opencode/x", "nan/y"]);
	// Not asked yet: nothing is hidden for it.
	assert.deepEqual(offered({ machine: "new", machines }, "opencode"), ["opencode/x", "nan/y"]);
});
