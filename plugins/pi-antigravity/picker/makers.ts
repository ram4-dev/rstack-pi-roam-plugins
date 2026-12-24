// Who makes a model, by its id and name: a provider that offers many makers' (OpenRouter, a harness) says only its own
// name, and a list of models reads by the maker's logo. Pi draws the logos (`ProviderMark`), by its own provider types.
import { builtInKindOf } from "@earendil-works/pi-roam/v1/providers";

/** A word of a model's id or name, and the Pi provider type whose logo is its maker's. The first that fits. */
const MAKERS: readonly (readonly [RegExp, string])[] = [
	[/^(anthropic|claude|opus|sonnet|haiku|fable)/, "anthropic"],
	[/^(openai|chatgpt|gpt|codex|o[1-9]$)/, "openai"],
	[/^(google|gemini|gemma)/, "google"],
	[/^(xai|grok)/, "xai"],
	[/^deepseek/, "deepseek"],
	[/^(mistral|codestral|devstral|ministral|magistral|pixtral)/, "mistral"],
	[/^(meta|llama)/, "meta"],
	[/^(moonshot|kimi)/, "moonshotai"],
	[/^(zai|zhipu|glm)/, "zai"],
	[/^minimax/, "minimax"],
	[/^(alibaba|qwen|qwq)/, "qwen-token-plan"],
	[/^(xiaomi|mimo)/, "xiaomi"],
	[/^(nvidia|nemotron)/, "nvidia"],
];

/** The provider type of a model's maker; `undefined`: not one this list knows. */
export function makerOf(model: { readonly model: string; readonly name: string }): string | undefined {
	const words = `${model.model} ${model.name}`.toLowerCase().split(/[^a-z0-9]+/);
	// A maker's own id comes last in a path ("openrouter/anthropic/claude…"), so the first word known is not a proxy's.
	for (const word of words) for (const [fits, maker] of MAKERS) if (fits.test(word)) return maker;
	return undefined;
}

/** The kind `ProviderMark` draws `maker`'s logo by. */
export const kindOfMaker = (maker: string) => builtInKindOf(maker)?.name;
