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
		"claude-code": "notInstalled",
		codex: "signedOut",
		opencode: "ready",
		antigravity: "notInstalled",
	});
	assert.deepEqual(new Set(Object.values(statuses(prober, "down"))), new Set(["offline"]));
	assert.deepEqual(statuses(prober, "slow"), {});
	assert.deepEqual(
		prober
			.models(OPENCODE)
			.map(({ model }) => model)
			.sort(),
		["nan/y", "opencode/x", "opencode/z"],
	);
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
	assert.deepEqual(
		prober.models(OPENCODE).map(({ model }) => model),
		["opencode/x"],
	);
	// Two askers at once are one question.
	up = true;
	await Promise.all([prober.probe([machine("a")], [OPENCODE], true), prober.probe([machine("a")], [OPENCODE], true)]);
	assert.equal(asked, 3);
});

const info = (model: string) => ({ model, name: model, reasoning: false, contextWindow: 1, cost: {} });
// Pi's providers and the harnesses, each a provider thing; the harnesses without models are listed still.
const rows = [
	{ provider: "p", name: "Anthropic", providerName: "Anthropic", models: [info("claude-x")] },
	{ provider: "h1", name: "Claude Code", providerName: "Claude Code", models: [] },
	{ provider: "o", name: "OpenCode", providerName: "OpenCode", models: [info("opencode/x"), info("nan/y")] },
	{ provider: "c", name: "Mi Codex", providerName: "Codex", models: [info("gpt-6-luna")] },
	{ provider: "g", name: "Antigravity", providerName: "Antigravity", models: [] },
] as unknown as ProviderRows[];
const there = (harness: string, status: string, models: string[] = []) => ({
	harness,
	status,
	detail: "",
	version: "",
	models,
});
const machines = [
	{
		machine: "a",
		name: "oracle",
		at: 1,
		harnesses: [there("opencode", "ready", ["opencode/x"]), there("codex", "signedOut")],
	},
	{
		machine: "b",
		name: "patio",
		at: 1,
		harnesses: [there("opencode", "ready", ["opencode/x", "nan/y"]), there("codex", "ready", ["gpt-6-luna"])],
	},
] as unknown as MachineHarnesses[];
/** The model ids a stop lists where `where` is. */
const offered = (where: Parameters<typeof scopedRows>[1], stop: string) => {
	const at = stopsOf(rows).find(({ id }) => id === stop);
	return scopedRows(rows, where)
		.filter((row) => at !== undefined && isAt(row, at))
		.flatMap(({ models }) => models.map(({ model }) => String(model)));
};

test("the rail lists each provider, Pi's own first, the harnesses after and a filter keeps one kind", () => {
	const onA = { machine: "a", machines };
	assert.deepEqual(
		stopsOf(rows).map(({ name }) => name),
		["Anthropic", "Claude Code", "Mi Codex", "OpenCode", "Antigravity"],
	);
	assert.deepEqual(
		stopsOf(rows, "pi").map(({ name }) => name),
		["Anthropic"],
	);
	assert.deepEqual(
		stopsOf(rows, "codex").map(({ name }) => name),
		["Mi Codex"],
	);
	assert.equal(stopsOf(rows, "codex")[0]!.harness, "codex");
	assert.deepEqual(offered(onA, "o"), ["opencode/x"]);
	assert.deepEqual(offered(onA, "c"), []);
	assert.equal(thereOf(onA, "codex")?.status, "signedOut");
	assert.deepEqual(offered(onA, "p"), ["claude-x"]);
	assert.deepEqual(offered({ machine: "b", machines }, "c"), ["gpt-6-luna"]);
	// The choice made stays its harness's, also where the machine lacks it.
	assert.equal(stopFor(rows, "c"), "codex");
	assert.equal(stopFor(rows, "p"), "p");
});

test("where no machine is chosen all is offered, with the machines that have it", () => {
	const anywhere = { machine: undefined, machines };
	assert.deepEqual(offered(anywhere, "o"), ["opencode/x", "nan/y"]);
	const row = (group: string) => scopedRows(rows, anywhere).find((each) => each.group === group)!;
	assert.equal(row("o/opencode").on?.get("opencode/x"), "oracle, patio");
	assert.equal(row("o/nan").on?.get("nan/y"), "patio");
	assert.deepEqual(offered(undefined, "o"), ["opencode/x", "nan/y"]);
	// Not asked yet: nothing is hidden for it.
	assert.deepEqual(offered({ machine: "new", machines }, "o"), ["opencode/x", "nan/y"]);
});
