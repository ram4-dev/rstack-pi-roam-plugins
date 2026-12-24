// What the picker browses: Pi's model providers, then the harnesses. Browsing changes no choice. The harnesses are always
// all listed; where the session's machine is known, only what that machine has can be chosen, and why not is told.
import type { ProviderId, ProviderRows } from "@earendil-works/pi-roam/v1/providers";
import type { HarnessThere, MachineHarnesses } from "../contract.ts";
import { ANTIGRAVITY, HARNESSES, type HarnessFacts, OPENCODE } from "../harnesses.ts";

export type Harness = { readonly id: string; readonly name: string };
const PI: Harness = { id: "pi", name: "Pi" };

/**
 * Where the choice is for: the session's machine (`machine`; undefined: none chosen, or not known), and what every
 * machine here has (undefined: not known yet).
 */
export type Where = {
	readonly machine: string | undefined;
	readonly machines: readonly MachineHarnesses[] | undefined;
};
export const NOWHERE: Where = { machine: undefined, machines: undefined };

/** A provider's rows with their harness; `group` tells apart the families of one provider thing. */
export type ScopedRows = ProviderRows & {
	readonly harness: Harness;
	readonly group: string;
	/** Where the session's machine isn't known: the machines that have each model, by its id. */
	readonly on?: ReadonlyMap<string, string>;
};

/**
 * One stop of the picker's rail: a model provider (Pi's own, or a harness, which Pi makes a provider too), by its thing.
 * `harness`: the harness it is, if any.
 */
export type Stop = {
	readonly id: string;
	readonly name: string;
	readonly provider: ProviderId;
	readonly harness: string | undefined;
};

/** The rail's harness filter: every provider, Pi's own only, or one harness's. */
export type HarnessFilter = "all" | "pi" | string;

/** `agy` names no provider for its models: their family, read from the id. OpenCode's ids start with it. */
function familyOf(facts: HarnessFacts, model: string): string {
	if (facts === OPENCODE) return model.split("/", 1)[0]!;
	if (facts !== ANTIGRAVITY) return facts.name;
	if (model.startsWith("gemini-")) return "Gemini";
	if (model.startsWith("claude-")) return "Claude";
	if (model.startsWith("gpt-")) return "GPT";
	return "Other";
}

/** The machine the choice is for, once it has been asked. */
export function machineOf({ machine, machines }: Where): MachineHarnesses | undefined {
	return machine === undefined ? undefined : machines?.find((each) => each.machine === machine);
}

/** `harness` on the session's machine; undefined where that isn't known (Pi's own runs anywhere). */
export function thereOf(where: Where, harness: string | undefined): HarnessThere | undefined {
	return machineOf(where)?.harnesses.find((each) => each.harness === harness);
}

export function scopedRows(models: readonly ProviderRows[], where: Where = NOWHERE): readonly ScopedRows[] {
	return models.flatMap((row): ScopedRows[] => {
		const facts = HARNESSES.find(({ name }) => name === row.providerName);
		if (facts === undefined) return [{ ...row, harness: PI, group: row.provider }];
		const there = thereOf(where, facts.id);
		const has = there === undefined ? undefined : new Set<string>(there.status === "ready" ? there.models : []);
		const offered = has === undefined ? row.models : row.models.filter(({ model }) => has.has(model));
		const on = where.machine === undefined ? namesOf(where, facts.id) : undefined;
		const families = Map.groupBy(offered, ({ model }) => familyOf(facts, model));
		return [...families].map(([name, each]) => ({
			...row,
			name,
			models: each,
			harness: facts,
			group: `${row.provider}/${name}`,
			...(on === undefined ? {} : { on }),
		}));
	});
}

/** The machines each of `harness`' models is on, by the model's id. */
function namesOf({ machines }: Where, harness: string): ReadonlyMap<string, string> {
	const names = new Map<string, string>();
	for (const { name, harnesses } of machines ?? [])
		for (const there of harnesses)
			if (there.harness === harness && there.status === "ready")
				for (const model of there.models)
					names.set(model, names.has(model) ? `${names.get(model)}, ${name}` : name);
	return names;
}

/**
 * The rail: each model provider with models, Pi's own nearest first, then the harnesses (always, a harness with none
 * listed too), read from the rows as the hooks answer them. `filter` keeps the harness's providers, or Pi's own.
 */
export function stopsOf(offers: readonly ProviderRows[], filter: HarnessFilter = "all"): readonly Stop[] {
	const stops = offers
		.map((row): Stop => {
			const harness = HARNESSES.find(({ name }) => name === row.providerName)?.id;
			return { id: row.provider, name: row.name, provider: row.provider, harness };
		})
		.filter(({ harness }, at) => harness !== undefined || offers[at]!.models.length > 0)
		.reverse();
	const own = stops.filter(({ harness }) => harness === undefined);
	const others = stops
		.filter(({ harness }) => harness !== undefined)
		.sort(
			(a, b) =>
				HARNESSES.findIndex(({ id }) => id === a.harness) - HARNESSES.findIndex(({ id }) => id === b.harness),
		);
	return [...own, ...others].filter(({ harness }) =>
		filter === "all" ? true : filter === "pi" ? harness === undefined : harness === filter,
	);
}

/** The stop `provider`'s models are at: read from every row, also one whose models the machine lacks. */
export function stopFor(rows: readonly ProviderRows[], provider: string): string {
	const name = rows.find((row) => row.provider === provider)?.providerName;
	return HARNESSES.find((each) => each.name === name)?.id ?? provider;
}

/** Whether a provider's rows are at `stop`. */
export function isAt(row: ScopedRows, stop: Stop): boolean {
	return row.provider === stop.provider;
}
