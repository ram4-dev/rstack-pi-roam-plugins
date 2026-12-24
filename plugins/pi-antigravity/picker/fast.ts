// Standard and Fast. Pi has no fast switch of its own: a provider offers a faster way to run a model as another model,
// the same id ending in "-fast" (Radius's `gemini-4-neon-fast`, OpenCode's `gpt-6.3-astra-fast`). The picker lists the
// pair as one model and Fast chooses between the two, so what is stored stays a model any Pi knows.
import type { ModelInfo } from "@earendil-works/pi-roam/v1/providers";
import type { ScopedRows } from "./picker-scope.ts";

const FAST = "-fast";

/** `models` without the fast half of a pair; a fast model with no standard one stays. */
export function withoutFast(models: readonly ModelInfo[]): readonly ModelInfo[] {
	const ids = new Set<string>(models.map(({ model }) => model));
	const kept = models.filter(({ model }) => !model.endsWith(FAST) || !ids.has(model.slice(0, -FAST.length)));
	return kept.length === models.length ? models : kept;
}

/** The two speeds of a model, and which one it is. */
export type Speeds = { readonly standard: ModelInfo; readonly fast: ModelInfo; readonly isFast: boolean };

/** The pair `model` of `provider` belongs to; undefined for one with a single speed. */
export function speedsOf(rows: readonly ScopedRows[], provider: string, model: string): Speeds | undefined {
	const models = rows.filter((row) => row.provider === provider).flatMap((row) => row.models);
	const find = (id: string) => models.find((info) => info.model === id);
	const base = model.endsWith(FAST) ? find(model.slice(0, -FAST.length)) : undefined;
	if (base !== undefined) return { standard: base, fast: find(model) ?? base, isFast: true };
	const [standard, fast] = [find(model), find(`${model}${FAST}`)];
	return standard === undefined || fast === undefined ? undefined : { standard, fast, isFast: false };
}
