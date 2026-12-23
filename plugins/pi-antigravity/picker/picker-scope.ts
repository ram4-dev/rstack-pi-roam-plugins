// What the picker browses: a harness, then one of its providers. Browsing changes no choice. The harnesses are always
// all listed; where the session's machine is known, only what that machine has can be chosen, and why not is told.
import type { ProviderRows } from "@earendil-works/pi-roam/v1/providers";
import type { HarnessThere, MachineHarnesses } from "../contract.ts";
import { ANTIGRAVITY, type HarnessFacts, HARNESSES, OPENCODE } from "../harnesses.ts";

export type Harness = { readonly id: string; readonly name: string };
const PI: Harness = { id: "pi", name: "Pi" };

/** Every harness, in the picker's order. */
export const ALL: readonly Harness[] = [PI, ...HARNESSES];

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
export type PickerScope = { readonly harness: string; readonly group?: string };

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
				for (const model of there.models) names.set(model, names.has(model) ? `${names.get(model)}, ${name}` : name);
	return names;
}

/** The harness `provider` is of: read from every row, also one whose models the machine lacks. */
export function harnessFor(rows: readonly ProviderRows[], provider: string | undefined): string {
	const name = rows.find((row) => row.provider === provider)?.providerName;
	return HARNESSES.find((each) => each.name === name)?.id ?? PI.id;
}

/** What `scope` leaves of `rows`: its harness, whatever it offers, and its providers that offer models. */
export function scopeModels(rows: readonly ScopedRows[], scope: PickerScope) {
	const harness = ALL.find(({ id }) => id === scope.harness) ?? PI;
	const providers = rows.filter((row) => row.harness.id === harness.id && row.models.length > 0);
	const group = providers.find((row) => row.group === scope.group)?.group;
	return {
		harness,
		providers,
		group,
		models: group === undefined ? providers : providers.filter((row) => row.group === group),
	};
}
