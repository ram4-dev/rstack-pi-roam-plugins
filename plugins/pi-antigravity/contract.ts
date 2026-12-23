// The harnesses' model providers, one kind each and one thing of each in Pi, and what each harness is on each machine.
import {
	arr,
	type JsonObject,
	method,
	nul,
	num,
	obj,
	oneOf,
	Server,
	type Static,
	str,
	whileFollowed,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { ModelId, type ModelInfo, ModelProvider, type ProviderTypeId } from "@earendil-works/pi-roam/v1/providers";
import { ANTIGRAVITY, CLAUDE, CODEX, type HarnessFacts, type HarnessId, OPENCODE, STATUSES } from "./harnesses.ts";
import { antigravityPlugin } from "./plugin.ts";

/** The plugin's first kind, from when Antigravity was its only harness: its name stays, stored things have it. */
export const AntigravityProvider = antigravityPlugin.thing("provider", {
	implements: ModelProvider,
	version: 1,
	ticks: {},
	seed: { name: ANTIGRAVITY.name, input: {} },
});
export const ClaudeCodeProvider = antigravityPlugin.thing("claude-code", {
	implements: ModelProvider,
	version: 1,
	ticks: {},
	seed: { name: CLAUDE.name, input: {} },
});
export const CodexProvider = antigravityPlugin.thing("codex", {
	implements: ModelProvider,
	version: 1,
	ticks: {},
	seed: { name: CODEX.name, input: {} },
});
export const OpenCodeProvider = antigravityPlugin.thing("opencode", {
	implements: ModelProvider,
	version: 1,
	ticks: {},
	seed: { name: OPENCODE.name, input: {} },
});

/** A model as a CLI lists it. */
export type Listed = { readonly id: string; readonly name: string; readonly contextWindow?: number };

const FREE = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

export const typeOf = (harness: HarnessFacts) => harness.id as string as ProviderTypeId;
export const apiOf = (harness: HarnessFacts) => `${harness.id}-cli`;

export function infoOf(harness: HarnessFacts, { id, name, contextWindow }: Listed): ModelInfo {
	return {
		model: id as ModelId,
		name,
		reasoning: false,
		contextWindow: contextWindow ?? harness.contextWindow,
		cost: FREE,
	};
}

/** The model as pi-ai defines one (plain JSON). A CLI's own reasoning level is left to it. */
export function definitionOf(harness: HarnessFacts, info: ModelInfo): JsonObject {
	return {
		id: info.model,
		name: info.name,
		api: apiOf(harness),
		provider: harness.id,
		baseUrl: "http://localhost:0",
		reasoning: false,
		input: ["text"],
		cost: { ...FREE },
		contextWindow: info.contextWindow,
		maxTokens: 32_000,
	};
}

export const HarnessIdSchema = oneOf("claude-code", "codex", "opencode", "antigravity");

/** One harness on one machine: its status, what the CLI said when it isn't ready, its version and its models there. */
export const HarnessThere = obj({
	harness: HarnessIdSchema,
	status: oneOf(...STATUSES),
	detail: str(),
	version: str(),
	models: arr(ModelId),
});
export type HarnessThere = Static<typeof HarnessThere>;

/** A machine and its harnesses as last asked (`at`, ms); one not asked yet has none of them. */
export const MachineHarnesses = obj({
	machine: MachineId,
	name: str(),
	at: num(),
	harnesses: arr(HarnessThere),
});
export type MachineHarnesses = Static<typeof MachineHarnesses>;

/**
 * The harnesses of the machines the caller, or the agents, may use in `workspace`, for whoever is present there.
 * `check` asks again the machines whose last answer is old.
 */
export const HarnessesHere = antigravityPlugin.remote("harnesses", {
	version: 1,
	params: { workspace: WorkspaceId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: { machines: whileFollowed(arr(MachineHarnesses)) },
	methods: { check: method(obj({}), nul()) },
});

export type { HarnessId };
