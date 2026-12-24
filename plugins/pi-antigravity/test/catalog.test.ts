// The rail over OpenCode's real catalog (pi-ai's shipped ids for it, `fixtures/opencode-catalog.json`) with the models
// of Pi's own providers and the harnesses: each company once, no two marks alike, the order, and what falls in "Others".
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { ProviderRows } from "@earendil-works/pi-roam/v1/providers";
import { initialsOf, logoKindOf, makerOf } from "../picker/companies.ts";
import { type Stop, scopedRows, stopsOf } from "../picker/picker-scope.ts";

const catalog = JSON.parse(readFileSync(new URL("./fixtures/opencode-catalog.json", import.meta.url), "utf8")) as {
	models: { id: string; name: string }[];
};
const info = (model: string, name = model) => ({
	model,
	name,
	reasoning: true,
	contextWindow: 1,
	cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
});

/** The ids of OpenCode's catalog no maker's pattern names: the ones "Others" takes. */
const OTHERS_IN_CATALOG = [
	"opencode-go/beam-contributor",
	"opencode-go/iceman-contributor-free",
	"opencode-go/jev-1.14",
	"opencode-go/jev-1.16",
	"opencode-go/muse-ember-1.1",
	"opencode-go/subq-savant-1.4-free",
	"opencode/big-pickle",
	"opencode/flint-v1.1-free",
	"opencode/iceman-free",
	"opencode/jev-1.13",
	"opencode/jev-1.13-free",
	"opencode/jev-1.14",
	"opencode/jev-1.16",
	"opencode/muse-ember-1.0",
	"opencode/muse-ember-1.1",
	"opencode/muse-ember-1.1-free",
	"opencode/muse-spark-1.2",
	"opencode/muse-spark-1.3",
	"opencode/muse-wonder-1.0",
	"opencode/subq-savant-1.4-free",
];

const rows = [
	{ provider: "p1", name: "Anthropic", providerName: "Anthropic", models: [info("claude-sonnet-5-6")] },
	{ provider: "r", name: "Radius", providerName: "Radius", models: [info("gpt-6-sol"), info("qwen3.6")] },
	{ provider: "n", name: "nan", providerName: "Compatible endpoint", models: [info("glm5.4")] },
	{ provider: "h1", name: "Claude Code", providerName: "Claude Code", models: [info("opus"), info("sonnet")] },
	{ provider: "c", name: "Codex", providerName: "Codex", models: [info("gpt-5.5")] },
	{
		provider: "o",
		name: "OpenCode",
		providerName: "OpenCode",
		models: catalog.models.map(({ id, name }) => info(id, name)),
	},
] as unknown as ProviderRows[];

/** What a stop's mark is: its logo's kind, Pi's own provider when it has none, or its initials. */
const markOf = (stop: Stop) =>
	logoKindOf(stop.id) ?? (stop.own ? `provider:${stop.provider}` : `initials:${initialsOf(stop.name)}`);

test("OpenCode's catalog: what falls in Others is what no maker's id names", () => {
	const others = catalog.models.filter(({ id }) => makerOf(id).key === "others").map(({ id }) => id);
	assert.equal(catalog.models.length, 136);
	assert.deepEqual(others, OTHERS_IN_CATALOG);
	console.log(`OpenCode catalog: ${catalog.models.length} models, ${others.length} in Others`);
});

test("the rail of that catalog has each company once, and no two marks alike", () => {
	const stops = stopsOf(scopedRows(rows));
	console.log(`rail: ${stops.length} stops: ${stops.map(({ name }) => name).join(", ")}`);
	assert.equal(new Set(stops.map(({ id }) => id)).size, stops.length, "each company once");
	const marks = stops.map(markOf);
	assert.equal(new Set(marks).size, marks.length, `marks alike: ${marks.join(" ")}`);
	console.log("marks:", stops.map((stop) => `${stop.name}=${markOf(stop)}`).join("  "));
});

test("Pi's companies first, those that come only through a harness next, Others last", () => {
	const stops = stopsOf(scopedRows(rows));
	const names = stops.map(({ name }) => name);
	assert.equal(names[0], "Anthropic");
	assert.equal(names.at(-1), "Others");
	const own = stops.filter(({ own }) => own).map(({ name }) => name);
	const harnessOnly = stops.filter(({ own, id }) => !own && id !== "others").map(({ name }) => name);
	// Radius offers its GPT models under Radius: OpenAI comes here only through Codex.
	assert.deepEqual(own, ["Anthropic", "nan", "Radius"]);
	assert.ok(harnessOnly.includes("OpenAI") && harnessOnly.includes("Google") && harnessOnly.includes("Moonshot"));
});

test("a company with a logo shows it, whoever offers its models; Pi's own providers keep theirs", () => {
	const stops = stopsOf(scopedRows(rows));
	const anthropic = stops.find(({ id }) => id === "anthropic")!;
	assert.equal(logoKindOf(anthropic.id), "pi.providers.anthropic");
	assert.equal(logoKindOf("google"), "pi.providers.google");
	assert.equal(logoKindOf("moonshot"), "pi.providers.moonshotai");
	assert.equal(logoKindOf("tencent"), undefined, "no logo: initials");
	assert.equal(initialsOf("MiniMax"), "MM");
	assert.equal(initialsOf("Moonshot"), "Mo");
});
