// A model provider kind whose requests go to the evals' runner on this machine (`../bridge.ts`), as Pi Roam made them.

import { editor, obj, plugin, str } from "@earendil-works/pi-roam/v1";
import { type ModelId, ModelProvider, type ProviderTypeId } from "@earendil-works/pi-roam/v1/providers";

export const evalPlugin = plugin("ram4.eval-model");

export const EvalModelProvider = evalPlugin.thing("bridge", {
	implements: ModelProvider,
	version: 1,
	make: { atLeast: editor, for: "people" },
	ticks: {},
	input: obj({ url: str({ max: 200 }) }),
});

export const EVAL_PROVIDER = "eval" as ProviderTypeId;
export const URL_ENV = "COLLIE_EVAL_URL";
export const EVAL_MODEL = {
	id: "eval-1" as ModelId,
	name: "eval-1",
	api: "eval",
	provider: EVAL_PROVIDER,
	baseUrl: "http://localhost:0",
	reasoning: false,
	input: ["text"],
	cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
	contextWindow: 1_000_000,
	maxTokens: 64_000,
};

/** What the runner answers to one request. */
export type Reply = {
	readonly text: string;
	readonly calls: readonly { readonly tool: string; readonly args: Record<string, unknown> }[];
};
