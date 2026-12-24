// The picker on page stand-ins: every harness is always there; in a session, why one can't be used on its machine and
// only what that machine has; on the start screen, everything with its machines.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, ordered } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { ProviderRows } from "@earendil-works/pi-roam/v1/providers";
import { AgentKind, ConversationSetting, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import {
	type PageStandIns,
	pageStandIns,
	type StandIn,
	standIn,
	standInRows,
	standInValue,
} from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { useState } from "react";
import { HarnessesHere, type MachineHarnesses } from "../contract.ts";
import { ModelPickerView } from "../picker/model-picker.tsx";
import web from "../web.tsx";

const pi = ids.workspace("pi");
const session = ids.workspace("s1");
const agent = ids.thing("a1", AgentKind);
const there = (harness: string, status: string, models: string[] = []) => ({
	harness,
	status,
	detail: "",
	version: "",
	models,
});
const MACHINES = [
	{
		machine: "m1",
		name: "oficina",
		at: 1,
		harnesses: [
			there("claude-code", "notInstalled"),
			there("codex", "signedOut"),
			there("opencode", "ready", ["opencode/x"]),
			there("antigravity", "offline"),
		],
	},
	{
		machine: "m2",
		name: "patio",
		at: 1,
		harnesses: [
			there("opencode", "ready", ["opencode/x", "opencode/y"]),
			there("codex", "ready", ["gpt-t", "gpt-t-fast"]),
		],
	},
] as unknown as MachineHarnesses[];
const info = (model: string) => ({
	model,
	name: model,
	reasoning: false,
	contextWindow: 1,
	cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
});
const MODELS = [
	{ provider: "p1", name: "Anthropic", providerName: "Anthropic", models: [info("claude-x")] },
	{ provider: "p2", name: "OpenCode", providerName: "OpenCode", models: [info("opencode/x"), info("opencode/y")] },
	{ provider: "p3", name: "Codex", providerName: "Codex", models: [info("gpt-t"), info("gpt-t-fast")] },
	{ provider: "p4", name: "Claude Code", providerName: "Claude Code", models: [info("claude-y")] },
	{ provider: "p5", name: "Antigravity", providerName: "Antigravity", models: [] },
] as unknown as ProviderRows[];

let page: PageStandIns;
let checks = 0;
let picked: unknown[] = [];

/** The picker over a choice of its own, as a form holds it; `start` is the choice it starts with. */
function Held({ at, start }: { readonly at: typeof pi | undefined; readonly start: ModelChoice }) {
	const [value, setValue] = useState<ModelChoice | null>(start);
	const onChange = (next: ModelChoice) => {
		picked.push(next);
		setValue(next);
	};
	return (
		<ModelPickerView
			models={MODELS}
			value={value}
			onChange={onChange}
			variant="ghost"
			{...(at === undefined ? {} : { addProvidersAt: at })}
		/>
	);
}
afterEach(() => page.close(context));

async function open(
	at: typeof pi | undefined,
	language = "en",
	start: ModelChoice = { provider: "p1", model: "claude-x", thinking: "off" } as never,
): Promise<void> {
	checks = 0;
	picked = [];
	const machines = standInValue(MACHINES as never);
	const settings = standInRows(
		"settings",
		ordered(ConversationSetting, { key: ["conversation"], order: ["conversation"] }),
		[],
	);
	const here: StandIn = {
		serve: (host) =>
			host.serve(
				HarnessesHere,
				(_params, _principal, _admitted, self) => ({
					machines: machines.watch(self) as never,
					check: async () => {
						checks++;
						return null;
					},
				}),
				{ admit: () => constant(allow({})) },
			),
	};
	page = await pageStandIns(
		{
			tree: {
				workspace: pi,
				kind: ids.kind("pi.things.pi"),
				name: "Root",
				children: [
					{
						workspace: session,
						kind: SessionWorkspace.name,
						name: "S",
						things: [{ thing: agent, kind: AgentKind.name, name: "Agent", ticks: ["read"] }],
					},
				],
			} as never,
			serve: [
				here,
				settings,
				standIn(AgentKind, (({ self }: { self: never }) => ({
					// Every list of its is empty: one source serves them.
					...Object.fromEntries(
						["settings", "conversations", "subagents", "archivedSubagents"].map((name) => [
							name,
							settings.list(self, name).value,
						]),
					),
					model: constant(null),
					location: constant({ machine: "m1", folder: "/w" }),
					main: constant("1"),
				})) as never),
			],
			builtIns: ["things", "transcript", "mentions", "preferences"],
			facets: [{ name: "ram4.antigravity", facet: web }],
			language,
			allowWarnings: "the picker alone reads less than a whole page",
		},
		context,
	);
	page.render(<Held at={at} start={start} />);
	await waitFor(() => assert.ok(document.querySelector("[data-providers-model-trigger]") !== null));
	await page.user.click(document.querySelector<HTMLElement>("[data-providers-model-trigger]")!);
}
const stop = (id: string) => document.querySelector<HTMLElement>(`[data-providers-stop="${id}"]`);
const stops = () =>
	[...document.querySelectorAll("[data-providers-stop]")].slice(1).map((button) => button.getAttribute("aria-label"));
/** Each listed model as its name, what runs it, and where its machines are when they are told. */
const models = () =>
	[...document.querySelectorAll("[data-providers-model]")].map((row) =>
		[...row.querySelectorAll(":scope > span")].map((part) => part.textContent).join(" | "),
	);
const note = () => document.querySelector("[data-harness-note]")?.textContent ?? "";
const trigger = () => document.querySelector("[data-providers-model-trigger]")?.getAttribute("aria-label") ?? "";
/** The Harness filter: open it, then pick the option `id`. */
async function filterTo(id: string) {
	// The page gives its pointer back once the list has closed; a press before that finds it off.
	await waitFor(() =>
		assert.notEqual(getComputedStyle(document.querySelector("[data-harness-filter]")!).pointerEvents, "none"),
	);
	await page.user.click(document.querySelector<HTMLElement>("[data-harness-filter]")!);
	// The list that is open: a closed one stays mounted, with its own options.
	const open = `[data-harness-options]:not([data-closed]) [data-harness-option="${id}"]`;
	await waitFor(() => assert.ok(document.querySelector(open) !== null));
	await new Promise((done) => setTimeout(done, 300));
	await page.user.click(document.querySelector<HTMLElement>(open)!);
	// The list closes, and gives the page its pointer back, before the next press.
	await waitFor(() => assert.ok(document.querySelector("[data-harness-options]:not([data-closed])") === null));
	await new Promise((done) => setTimeout(done, 300));
}
const options = () =>
	[...document.querySelectorAll("[data-harness-options]:not([data-closed]) [data-harness-option]")].map(
		(option) => option.textContent,
	);

it("in a session: the companies its machine has, each harness with its status in the filter, and a harness it lacks says why", async () => {
	await open(session, "es");
	await waitFor(() => assert.deepEqual(stops(), ["Anthropic", "Otros"]));
	assert.ok(checks > 0);
	assert.deepEqual(models(), ["claude-x | Pi"]);
	await filterTo("claude-code");
	await waitFor(() => assert.equal(note(), "Claude Code: no instalado en oficina."));
	assert.deepEqual(models(), [], "it lists nothing it lacks, and says so");
	assert.deepEqual(stops(), [], "its rail is empty");
	await filterTo("codex");
	await waitFor(() =>
		assert.match(note(), /falta iniciar sesión en oficina\. Ejecuta allí: codex login --device-auth/),
	);
	await filterTo("pi");
	await waitFor(() => assert.equal(note(), ""));
	assert.deepEqual(stops(), ["Anthropic"]);
	await filterTo("all");
	assert.deepEqual(picked, [], "browsing chooses nothing");
});

it("the Harness filter names each harness with its status where it isn't ready", async () => {
	await open(session, "es");
	await page.user.click(document.querySelector<HTMLElement>("[data-harness-filter]")!);
	await waitFor(() => assert.ok(options().length === 6));
	assert.deepEqual(options(), [
		"Todos los harness",
		"Solo los de Pi",
		"Claude Code · no instalado",
		"Codex · falta iniciar sesión",
		"OpenCode",
		"Antigravity · sin conexión",
	]);
});

it("on the start screen: each company once, a model by two paths in two rows, each saying what runs it", async () => {
	await open(pi);
	assert.deepEqual(stops(), ["Anthropic", "OpenAI", "Others"]);
	await page.user.click(stop("anthropic")!);
	await waitFor(() => assert.deepEqual(models().sort(), ["claude-x | Pi", "claude-y | Claude Code"]));
	await page.user.click(stop("others")!);
	await waitFor(() =>
		assert.deepEqual(models().sort(), ["opencode/x | OpenCode · oficina, patio", "opencode/y | OpenCode · patio"]),
	);
	await filterTo("claude-code");
	await waitFor(() => assert.deepEqual(stops(), ["Anthropic"]));
	await page.user.click(stop("anthropic")!);
	await waitFor(() => assert.deepEqual(models(), ["claude-y | Claude Code"]));
	await filterTo("claude-code");
	await waitFor(() => assert.deepEqual(models(), ["claude-y | Claude Code"]));
});

it("a choice saved through a harness is shown with what runs it, and checked in its company", async () => {
	await open(pi, "en", { provider: "p4", model: "claude-y", thinking: "off" } as never);
	await waitFor(() => assert.match(trigger(), /Claude Code/));
	await waitFor(() =>
		assert.equal(document.querySelector("[data-chosen]")?.getAttribute("data-providers-model"), "claude-y"),
	);
});

it("search covers every company at once, and a favorite, Fast and Alt+1 keep working", async () => {
	await open(undefined, "en");
	await page.user.click(stop("openai")!);
	await waitFor(() => assert.deepEqual(models(), ["gpt-t | Codex"], "the pair is one row"));
	await page.user.click(document.querySelector<HTMLElement>("[data-providers-star]")!);
	assert.deepEqual(picked, [], "a star chooses nothing");
	await page.user.click(stop("favorites")!);
	await waitFor(() => assert.deepEqual(models(), ["gpt-t | Codex"]));
	await page.user.type(document.querySelector<HTMLElement>("[data-providers-search]")!, "opencode");
	await waitFor(() => assert.deepEqual(models().sort(), ["opencode/x | OpenCode", "opencode/y | OpenCode"]));
	await page.user.clear(document.querySelector<HTMLElement>("[data-providers-search]")!);
	await waitFor(() => assert.equal(models().length, 1));
	await page.user.keyboard("{Alt>}[Digit1]{/Alt}");
	await waitFor(() => assert.deepEqual(picked.at(-1), { provider: "p3", model: "gpt-t", thinking: "off" }));
	await waitFor(() => assert.ok(document.querySelector("[data-providers-models]") === null));
	await page.user.click(document.querySelector<HTMLElement>("[data-providers-model-trigger]")!);
	await waitFor(() => assert.ok(document.querySelector("[data-speed=standard]") !== null));
	await page.user.click(document.querySelector<HTMLElement>("[data-speed] button:last-child")!);
	await waitFor(() => assert.deepEqual(picked.at(-1), { provider: "p3", model: "gpt-t-fast", thinking: "off" }));
	await waitFor(() => assert.ok(document.querySelector("[data-speed=fast]") !== null));
	assert.deepEqual(models(), ["gpt-t | Codex"], "its row is the pair's");
});

it("a search respects the Harness filter", async () => {
	await open(pi, "en");
	await filterTo("opencode");
	await page.user.type(document.querySelector<HTMLElement>("[data-providers-search]")!, "x");
	await waitFor(() => assert.deepEqual(models(), ["opencode/x | OpenCode · oficina, patio"]));
});
