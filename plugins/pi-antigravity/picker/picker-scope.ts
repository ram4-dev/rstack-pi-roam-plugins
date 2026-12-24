// What the picker browses: the companies that make or offer models, each once; under each, its models with what runs
// each (Pi, or a harness). Browsing changes no choice. The harnesses are always there in the Harness filter; where the
// session's machine is known, only what that machine has can be chosen, and why not is told (`HarnessNote`).
import type { ProviderId, ProviderRows } from "@earendil-works/pi-roam/v1/providers";
import type { HarnessThere, MachineHarnesses } from "../contract.ts";
import { type Company, companyOf, harnessOf, OTHERS, type Runner, runnerOf, runsIn } from "./companies.ts";

/**
 * Where the choice is for: the session's machine (`machine`; undefined: none chosen, or not known), and what every
 * machine here has (undefined: not known yet).
 */
export type Where = {
	readonly machine: string | undefined;
	readonly machines: readonly MachineHarnesses[] | undefined;
};
export const NOWHERE: Where = { machine: undefined, machines: undefined };

/**
 * A provider's models offered here, split by company: one entry per company the row's models are made by, with what
 * runs them. `on`: where the session's machine isn't known, the machines that have each model, by its id.
 */
export type ScopedRows = ProviderRows & {
	readonly company: Company;
	readonly runner: Runner;
	readonly on?: ReadonlyMap<string, string>;
};

/**
 * One stop of the rail: a company, by its key, with a provider of its to draw its mark, and whether Pi itself offers its
 * models (`own`: its own mark, when it has no logo).
 */
export type Stop = {
	readonly id: string;
	readonly name: string;
	readonly provider: ProviderId;
	readonly own: boolean;
};

/** The Harness filter's choice: every runner, Pi's own only, or one harness. */
export type HarnessFilter = "all" | "pi" | string;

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
		const facts = harnessOf(row);
		const there = facts === undefined ? undefined : thereOf(where, facts.id);
		const has = there === undefined ? undefined : new Set<string>(there.status === "ready" ? there.models : []);
		const offered = has === undefined ? row.models : row.models.filter(({ model }) => has.has(model));
		const on = facts !== undefined && where.machine === undefined ? namesOf(where, facts.id) : undefined;
		const runner = runnerOf(row);
		return [...Map.groupBy(offered, ({ model }) => companyOf(row, model).key).values()].map((each) => ({
			...row,
			models: each,
			company: companyOf(row, each[0]!.model),
			runner,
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
 * The rail: each company with models among `rows` (those the Harness filter keeps), once each. Order: the companies Pi
 * offers, nearest first; then those that come only through a harness; "Others" last. `others`: its name.
 */
export function stopsOf(
	rows: readonly ScopedRows[],
	filter: HarnessFilter = "all",
	others = "Others",
): readonly Stop[] {
	const seen = new Map<string, Stop>();
	for (const row of [...rows].reverse()) {
		if (row.models.length === 0 || !runsIn(row.runner, filter)) continue;
		const own = row.runner.id === "pi";
		const found = seen.get(row.company.key);
		if (found !== undefined) {
			if (own && !found.own) seen.set(row.company.key, { ...found, own, provider: row.provider });
			continue;
		}
		const name = row.company.key === OTHERS.key ? others : row.company.name;
		seen.set(row.company.key, { id: row.company.key, name, provider: row.provider, own });
	}
	const stops = [...seen.values()];
	const rank = (stop: Stop) => (stop.id === OTHERS.key ? 2 : stop.own ? 0 : 1);
	return stops
		.map((stop, at) => ({ stop, at }))
		.sort((a, b) => rank(a.stop) - rank(b.stop) || a.at - b.at)
		.map(({ stop }) => stop);
}

/** Whether a row's models are at `stop`. */
export function isAt(row: ScopedRows, stop: Stop): boolean {
	return row.company.key === stop.id;
}
