// Who a model comes from and what runs it. The rail lists companies (who makes or offers a model: Anthropic, OpenAI,
// Radius…), each once. A row says what runs it: Pi, or a harness (Claude Code, Codex…). A harness's model goes under the
// company that made it: Claude Code's under Anthropic, Codex's under OpenAI, and for the two that serve other makers'
// models (OpenCode, Antigravity) the maker read from the model's id, or "Others" when the id doesn't tell.
import type { ProviderRows } from "@earendil-works/pi-roam/v1/providers";
import { ANTIGRAVITY, CLAUDE, CODEX, HARNESSES, type HarnessFacts, OPENCODE } from "../harnesses.ts";

/** A company, by a key that is the same for every row of it. */
export type Company = { readonly key: string; readonly name: string };

/** What runs a model: Pi (`id` "pi") or a harness (`id` its harness's, `facts` its). */
export type Runner = { readonly id: string; readonly label: string; readonly facts: HarnessFacts | undefined };

const company = (name: string): Company => ({ key: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), name });

export const ANTHROPIC = company("Anthropic");
export const OPENAI = company("OpenAI");
export const OTHERS: Company = { key: "others", name: "Others" };

/** The maker of a model by its id's last part (after a provider's "x/"), where the id says it. */
const MAKERS: readonly (readonly [RegExp, Company])[] = [
	[/^claude/, ANTHROPIC],
	[/^(gpt|o\d|codex|chatgpt|daybreak)/, OPENAI],
	[/^(gemini|gemma)/, company("Google")],
	[/^grok/, company("xAI")],
	[/^deepseek/, company("DeepSeek")],
	[/^glm/, company("Zhipu")],
	[/^qwen/, company("Alibaba")],
	[/^kimi/, company("Moonshot")],
	[/^minimax/, company("MiniMax")],
	[/^(mistral|devstral|codestral|magistral)/, company("Mistral")],
	[/^mimo/, company("Xiaomi")],
	[/^hy\d/, company("Tencent")],
	[/^llama/, company("Meta")],
];

/** The maker of `model` as its id tells it; `OTHERS` when it doesn't. */
export function makerOf(model: string): Company {
	const last = model.split("/").pop()?.toLowerCase() ?? "";
	return MAKERS.find(([pattern]) => pattern.test(last))?.[1] ?? OTHERS;
}

/** The harness of a provider row, if its provider is one. */
export function harnessOf(row: ProviderRows): HarnessFacts | undefined {
	return HARNESSES.find(({ name }) => name === row.providerName);
}

/**
 * The company of `model` in `row`. Pi's providers are their own company (a compatible endpoint, by its name); a harness's
 * models go to their maker (see the file's head).
 */
export function companyOf(row: ProviderRows, model: string): Company {
	const facts = harnessOf(row);
	if (facts === undefined) return company(row.providerName === "Compatible endpoint" ? row.name : row.providerName);
	if (facts === CLAUDE) return ANTHROPIC;
	if (facts === CODEX) return OPENAI;
	if (facts === ANTIGRAVITY || facts === OPENCODE) return makerOf(model);
	return OTHERS;
}

/** What runs the provider `row`'s models: Pi, with the account's name when it isn't Pi's own, or a harness. */
export function runnerOf(row: ProviderRows): Runner {
	const facts = harnessOf(row);
	if (facts !== undefined) return { id: facts.id, label: facts.name, facts };
	const account = row.name === row.providerName ? "" : ` · ${row.name}`;
	return { id: "pi", label: `Pi${account}`, facts: undefined };
}

/** Whether a runner is what the picker's Harness filter keeps: all, Pi's own, or one harness. */
export function runsIn(runner: Runner, filter: string): boolean {
	return filter === "all" || runner.id === filter;
}
