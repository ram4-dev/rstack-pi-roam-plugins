// The picker on page stand-ins: every harness is always there; in a session, why one can't be used on its machine and
// only what that machine has; on the start screen, everything with its machines.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, allow, constant, ordered } from "@earendil-works/pi-roam/v1";
import type { ProviderRows } from "@earendil-works/pi-roam/v1/providers";
import { AgentKind, ConversationSetting, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn, standIn, standInRows, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { HarnessesHere, type MachineHarnesses } from "../contract.ts";
import { ModelPickerView } from "../picker/model-picker.tsx";
import web from "../web.tsx";

const pi = ids.workspace("pi");
const session = ids.workspace("s1");
const agent = ids.thing("a1", AgentKind);
const there = (harness: string, status: string, models: string[] = []) => ({ harness, status, detail: "", version: "", models });
const MACHINES = [
	{
		machine: "m1", name: "oficina", at: 1,
		harnesses: [
			there("claude-code", "notInstalled"), there("codex", "signedOut"),
			there("opencode", "ready", ["opencode/x"]), there("antigravity", "offline"),
		],
	},
	{ machine: "m2", name: "patio", at: 1, harnesses: [there("opencode", "ready", ["opencode/x", "opencode/y"]), there("codex", "ready", ["gpt-t"])] },
] as unknown as MachineHarnesses[];
const info = (model: string) => ({ model, name: model, reasoning: false, contextWindow: 1, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } });
const MODELS = [
	{ provider: "p1", name: "Anthropic", providerName: "Anthropic", models: [info("claude-x")] },
	{ provider: "p2", name: "OpenCode", providerName: "OpenCode", models: [info("opencode/x"), info("opencode/y")] },
	{ provider: "p3", name: "Codex", providerName: "Codex", models: [info("gpt-t")] },
] as unknown as ProviderRows[];

let page: PageStandIns;
let checks = 0;
afterEach(() => page.close(context));

async function open(at: typeof pi | undefined, language = "en"): Promise<HTMLSelectElement> {
	checks = 0;
	const machines = standInValue(MACHINES as never);
	const settings = standInRows("settings", ordered(ConversationSetting, { key: ["conversation"], order: ["conversation"] }), []);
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
				workspace: pi, kind: ids.kind("pi.things.pi"), name: "Root",
				children: [
					{
						workspace: session, kind: SessionWorkspace.name, name: "S",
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
						["settings", "conversations", "subagents", "archivedSubagents"].map((name) => [name, settings.list(self, name).value]),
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
	page.render(
		<ModelPickerView
			models={MODELS}
			value={{ provider: "p1", model: "claude-x", thinking: "off" } as never}
			onChange={() => {}}
			variant="ghost"
			{...(at === undefined ? {} : { addProvidersAt: at })}
		/>,
	);
	await waitFor(() => assert.ok(document.querySelector("[data-providers-model-trigger]") !== null));
	await page.user.click(document.querySelector<HTMLElement>("[data-providers-model-trigger]")!);
	return waitFor(() => {
		const select = document.querySelector<HTMLSelectElement>("[data-harness-choice]");
		assert.ok(select !== null);
		return select;
	});
}
const options = (select: HTMLSelectElement) => [...select.options].map((option) => option.textContent);
const models = () => [...document.querySelectorAll("[data-providers-model]")].map((row) => row.textContent);
const note = () => document.querySelector("[data-harness-note]")?.textContent ?? "";

it("in a session, says what its machine lacks and offers only what it has", async () => {
	const select = await open(session, "es");
	await waitFor(() =>
		assert.deepEqual(options(select), [
			"Pi", "Claude Code · no instalado", "Codex · falta iniciar sesión", "OpenCode", "Antigravity · sin conexión",
		]),
	);
	assert.ok(checks > 0);
	assert.equal(models().length, 1);
	await page.user.selectOptions(select, "claude-code");
	await waitFor(() => assert.equal(note(), "Claude Code: no instalado en oficina."));
	assert.deepEqual(models(), []);
	await page.user.selectOptions(select, "codex");
	await waitFor(() => assert.match(note(), /falta iniciar sesión en oficina\. Ejecuta allí: codex login --device-auth/));
	assert.deepEqual(models(), []);
	await page.user.selectOptions(select, "opencode");
	await waitFor(() => assert.deepEqual(models(), ["opencode/xopencode"]));
	assert.equal(note(), "");
	assert.equal(select.options.length, 5);
});

it("on the start screen, offers everything with its machines", async () => {
	const select = await open(pi);
	assert.deepEqual(options(select), ["Pi", "Claude Code", "Codex", "OpenCode", "Antigravity"]);
	await page.user.selectOptions(select, "opencode");
	await waitFor(() => assert.deepEqual(models().sort(), ["opencode/xopencode · oficina, patio", "opencode/yopencode · patio"]));
	await page.user.selectOptions(select, "claude-code");
	await waitFor(() => assert.match(note(), /Claude Code is not installed on oficina\./));
	assert.equal(select.options.length, 5);
});

it("in a form that tells no place, lists every harness and model", async () => {
	const select = await open(undefined);
	assert.equal(select.options.length, 5);
	await page.user.selectOptions(select, "codex");
	await waitFor(() => assert.deepEqual(models(), ["gpt-tCodex"]));
});
