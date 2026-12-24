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
	{ provider: "p4", name: "Claude Code", providerName: "Claude Code", models: [] },
	{ provider: "p5", name: "Antigravity", providerName: "Antigravity", models: [] },
] as unknown as ProviderRows[];

let page: PageStandIns;
let checks = 0;
let picked: unknown[] = [];

/** The picker over a choice of its own, as a form holds it. */
function Held({ at }: { readonly at: typeof pi | undefined }) {
	const [value, setValue] = useState<ModelChoice | null>({
		provider: "p1",
		model: "claude-x",
		thinking: "off",
	} as never);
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

async function open(at: typeof pi | undefined, language = "en"): Promise<void> {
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
	page.render(<Held at={at} />);
	await waitFor(() => assert.ok(document.querySelector("[data-providers-model-trigger]") !== null));
	await page.user.click(document.querySelector<HTMLElement>("[data-providers-model-trigger]")!);
	await waitFor(() => assert.ok(stop("p3") !== null));
}
const stop = (id: string) => document.querySelector<HTMLElement>(`[data-providers-stop="${id}"]`);
const stops = () =>
	[...document.querySelectorAll("[data-providers-stop]")].slice(1).map((button) => button.getAttribute("aria-label"));
const models = () =>
	[...document.querySelectorAll("[data-providers-model]")].map((row) =>
		[...row.querySelectorAll(":scope > span")].map((part) => part.textContent).join(" | "),
	);
const note = () => document.querySelector("[data-harness-note]")?.textContent ?? "";

it("in a session, says what its machine lacks and offers only what it has", async () => {
	await open(session, "es");
	await waitFor(() =>
		assert.deepEqual(stops(), [
			"Anthropic",
			"Claude Code · no instalado",
			"Codex · falta iniciar sesión",
			"OpenCode",
			"Antigravity · sin conexión",
		]),
	);
	assert.ok(checks > 0);
	assert.deepEqual(models(), ["claude-x"]);
	await page.user.click(stop("p4")!);
	await waitFor(() => assert.equal(note(), "Claude Code: no instalado en oficina."));
	assert.deepEqual(models(), []);
	await page.user.click(stop("p3")!);
	await waitFor(() =>
		assert.match(note(), /falta iniciar sesión en oficina\. Ejecuta allí: codex login --device-auth/),
	);
	await page.user.click(stop("p2")!);
	await waitFor(() => assert.deepEqual(models(), ["opencode/x"]));
	await page.user.selectOptions(document.querySelector<HTMLSelectElement>("[data-harness-filter]")!, "pi");
	await waitFor(() => assert.deepEqual(stops(), ["Anthropic"]));
	await page.user.selectOptions(document.querySelector<HTMLSelectElement>("[data-harness-filter]")!, "all");
	await waitFor(() => assert.equal(stops().length, 5));
	assert.equal(note(), "");
	assert.deepEqual(picked, [], "browsing chooses nothing");
});

it("on the start screen, offers everything with its machines", async () => {
	await open(pi);
	assert.deepEqual(stops(), ["Anthropic", "Claude Code", "Codex", "OpenCode", "Antigravity"]);
	await page.user.click(stop("p2")!);
	await waitFor(() => assert.deepEqual(models().sort(), ["opencode/x | oficina, patio", "opencode/y | patio"]));
	await page.user.click(stop("p4")!);
	await waitFor(() => assert.match(note(), /Claude Code is not installed on oficina\./));
});

it("in a form that tells no place: a search over every provider, a favorite, and Fast as the model's other half", async () => {
	await open(undefined);
	await page.user.click(stop("p3")!);
	await waitFor(() => assert.deepEqual(models(), ["gpt-t"], "the pair is one row"));
	await page.user.click(document.querySelector<HTMLElement>("[data-providers-star]")!);
	assert.deepEqual(picked, [], "a star chooses nothing");
	await page.user.click(stop("favorites")!);
	await waitFor(() => assert.deepEqual(models(), ["gpt-t | Codex"]));
	await page.user.type(document.querySelector<HTMLElement>("[data-providers-search]")!, "opencode");
	await waitFor(() => assert.deepEqual(models().sort(), ["opencode/x | opencode", "opencode/y | opencode"]));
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
	assert.deepEqual(models(), ["gpt-t"], "its row is the pair's");
});
