// What each machine has: asked apart, kept, and what the picker makes of it.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ProviderRows } from "@earendil-works/pi-roam/v1/providers";
import type { Runs } from "../cli/ask.ts";
import type { MachineHarnesses } from "../contract.ts";
import { CODEX, OPENCODE } from "../harnesses.ts";
import { companyOf, makerOf, runnerOf, runsIn } from "../picker/companies.ts";
import { listedProviders } from "../picker/model-list.ts";
import { offeredModel } from "../picker/model-offer.ts";
import { scopedRows, stopsOf, thereOf } from "../picker/picker-scope.ts";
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
	const hung = new Promise<void>((resolve) => {
		release = resolve;
	});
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
	{ provider: "h1", name: "Claude Code", providerName: "Claude Code", models: [info("claude-opus-5")] },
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
/** The model ids a company lists where `where` is. */
const offered = (where: Parameters<typeof scopedRows>[1], company: string) =>
	scopedRows(rows, where)
		.filter((row) => row.company.key === company)
		.flatMap(({ models }) => models.map(({ model }) => String(model)));

test("each company is one rail stop, and a harness's models go to their maker", () => {
	const names = stopsOf(scopedRows(rows)).map(({ name }) => name);
	assert.deepEqual(names, ["Anthropic", "OpenAI", "Others"], "Pi's own first, each once, Others last");
	assert.deepEqual(
		scopedRows(rows)
			.filter((row) => row.company.key === "anthropic")
			.map((row) => row.runner.label),
		["Pi", "Claude Code"],
	);
	assert.equal(companyOf(rows[1]!, "claude-opus-5").name, "Anthropic");
	assert.equal(companyOf(rows[3]!, "gpt-6-luna").name, "OpenAI");
	assert.equal(companyOf(rows[2]!, "opencode/x").key, "others");
});

test("the maker of a model is read from its id, or 'Others' when the id doesn't say", () => {
	assert.equal(makerOf("claude-opus-5-5-high").name, "Anthropic");
	assert.equal(makerOf("gemini-4-neon-high").name, "Google");
	assert.equal(makerOf("openai/gpt-6.3-astra-fast").name, "OpenAI");
	assert.equal(makerOf("nan/qwen3.6").name, "Alibaba");
	assert.equal(makerOf("opencode/x").key, "others");
});

test("the Harness filter keeps one runner, and a company with none of its rows leaves the rail", () => {
	const all = scopedRows(rows);
	assert.deepEqual(
		stopsOf(all, "claude-code").map(({ name }) => name),
		["Anthropic"],
	);
	assert.deepEqual(
		stopsOf(all, "codex").map(({ name }) => name),
		["OpenAI"],
	);
	assert.deepEqual(
		stopsOf(all, "pi").map(({ name }) => name),
		["Anthropic"],
		"only Pi's own rows",
	);
	assert.ok(runsIn(runnerOf(rows[1]!), "all") && runsIn(runnerOf(rows[1]!), "claude-code"));
	assert.ok(!runsIn(runnerOf(rows[1]!), "pi"));
});

test("what the session's machine has is what its companies list, and a harness it lacks lists nothing", () => {
	const onA = { machine: "a", machines };
	assert.deepEqual(
		offered(onA, "anthropic"),
		["claude-x", "claude-opus-5"],
		"Claude Code has no entry here: all offered",
	);
	assert.deepEqual(offered(onA, "others"), ["opencode/x"]);
	assert.deepEqual(offered(onA, "openai"), [], "Codex is signed out there");
	assert.equal(thereOf(onA, "codex")?.status, "signedOut");
	assert.deepEqual(offered({ machine: "b", machines }, "openai"), ["gpt-6-luna"]);
});

test("where no machine is chosen all is offered, with the machines that have it", () => {
	const anywhere = { machine: undefined, machines };
	assert.deepEqual(offered(anywhere, "others"), ["opencode/x", "nan/y"]);
	const row = (provider: string) => scopedRows(rows, anywhere).find((each) => each.provider === provider)!;
	assert.equal(row("o").on?.get("opencode/x"), "oracle, patio");
	assert.equal(row("o").on?.get("nan/y"), "patio");
	assert.deepEqual(offered(undefined, "others"), ["opencode/x", "nan/y"]);
	// Not asked yet: nothing is hidden for it.
	assert.deepEqual(offered({ machine: "new", machines }, "others"), ["opencode/x", "nan/y"]);
});

test("a choice made earlier resolves to the same model and says what runs it", () => {
	const found = offeredModel(rows, { provider: "h1", model: "claude-opus-5", thinking: "off" } as never);
	assert.equal(found?.runner.label, "Claude Code");
	assert.equal(found?.company.name, "Anthropic");
	assert.equal(offeredModel(rows, { provider: "p", model: "claude-x", thinking: "off" } as never)?.runner.label, "Pi");
});

test("a model keeps its key whatever runs it, so favorites and a saved choice still find it", () => {
	const [anthropic] = listedProviders(scopedRows(rows).filter((row) => row.company.key === "anthropic"));
	assert.equal(anthropic!.models.find(({ info }) => info.model === "claude-x")!.key, "p\nclaude-x");
	const claude = listedProviders(scopedRows(rows))
		.flatMap((group) => group.models)
		.find(({ info }) => info.model === "claude-opus-5");
	assert.equal(claude?.key, "h1\nclaude-opus-5");
	assert.equal(claude?.providerLabel, "Claude Code");
});

test("a company's models are grouped by its key, so a pair stays one row", () => {
	const pair = [
		{
			provider: "n",
			name: "nan",
			providerName: "Compatible endpoint",
			models: [info("kimi-k3"), info("kimi-k3-fast")],
		},
	] as unknown as ProviderRows[];
	assert.deepEqual(
		scopedRows(pair).map((row) => row.models.map(({ model }) => model)),
		[["kimi-k3", "kimi-k3-fast"]],
	);
	assert.deepEqual(
		listedProviders(scopedRows(pair)).flatMap((group) => group.models.map(({ info }) => info.model)),
		["kimi-k3"],
	);
});
