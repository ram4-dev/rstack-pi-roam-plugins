// The logo a model shows is its maker's, also through a provider that offers many makers'.
import assert from "node:assert/strict";
import { it } from "node:test";
import { kindOfMaker, makerOf } from "../picker/makers.ts";

const maker = (model: string, name = "") => makerOf({ model, name });

it("knows a model's maker by its id or its name", () => {
	for (const [model, expected] of [
		["claude-sonnet-5", "anthropic"],
		["opus", "anthropic"],
		["openrouter/anthropic/claude-haiku", "anthropic"],
		["opencode/gpt-6", "openai"],
		["o3", "openai"],
		["google/gemini-3-pro", "google"],
		["x-ai/grok-5", "xai"],
		["meta-llama/llama-4", "meta"],
		["qwen/qwen3-coder", "qwen-token-plan"],
		["kimi-k3", "moonshotai"],
		["z-ai/glm-5", "zai"],
	] as const)
		assert.equal(maker(model), expected, model);
	assert.equal(maker("m-1", "Claude Opus"), "anthropic");
});

it("says nothing where it isn't known, and each maker has a logo of Pi's", () => {
	assert.equal(maker("big-pickle"), undefined);
	for (const model of ["claude", "gpt-6", "gemini", "grok", "deepseek", "mistral", "llama", "kimi", "glm", "minimax", "qwen", "mimo", "nemotron"])
		assert.ok(kindOfMaker(maker(model)!) !== undefined, model);
});
