// Whether a session's model choice is offered among the model rows a page holds (`modelOffer`) and which model it names
// (`offeredModel`): the model picker's reads.

import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { ModelInfo, ProviderRows } from "@earendil-works/pi-roam/v1/providers";
import { type Company, companyOf, type Runner, runnerOf } from "./companies.ts";

/** The model a choice names among the rows: its row's name, what runs it, and the company that makes it. */
export type OfferedModel = {
	readonly providerLabel: string;
	readonly runner: Runner;
	readonly company: Company;
	readonly model: ModelInfo;
};

/** `ModelOffer`: `"offered"` (chosen and offered, or nothing chosen and some model to choose), `"gone"`, `"none"`. */
export type ModelOffer = "offered" | "gone" | "none";

/** The model `choice` names among `models`, with what runs it; `undefined`: not offered there. */
export function offeredModel(models: readonly ProviderRows[], choice: ModelChoice): OfferedModel | undefined {
	const row = models.find(({ provider }) => provider === choice.provider);
	const model = row?.models.find((info) => info.model === choice.model);
	if (row === undefined || model === undefined) return undefined;
	return {
		providerLabel: row.name,
		runner: runnerOf(row),
		company: companyOf(row, model.model),
		model,
	};
}

/** Whether `choice` is offered among `models` (see `ModelOffer`). */
export function modelOffer(models: readonly ProviderRows[], choice: ModelChoice | null): ModelOffer {
	if (choice === null) return models.some((row) => row.models.length !== 0) ? "offered" : "none";
	return offeredModel(models, choice) === undefined ? "gone" : "offered";
}
