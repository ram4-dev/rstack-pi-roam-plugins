// The settings with rstack's file over them. With a file, it says who receives sessions, how many, with what free and
// for which repos; what rstack doesn't have (priority, pause, CPU) stays as set here, and so does a person's `never`.

import { foldName } from "@earendil-works/pi-roam/v1";
import { type Config, type FileView, MACHINE_ROLES, type MachineRule, type Most, NEW_MACHINE } from "./contract.ts";
import { usualMinRam } from "./limits.ts";

/** Why a machine receives nothing by the file: only a captain's there, not in it, or it was never valid. */
export type Barred = "captain" | "absent" | "invalid";
export type Governed = {
	readonly config: Config;
	/** By machine id; one that isn't here is barred by nothing. */
	readonly barred: Readonly<Record<string, Barred>>;
	/** Names of the file that no machine of this Pi has, or more than one. */
	readonly unmatched: readonly string[];
	/** What each may have in use, by machine id; one that isn't here has the usual (`limits.ts`). */
	readonly most: Readonly<Record<string, Most>>;
};

/** `config` as `file` leaves it for machines `rows` of this Pi, matched by name. */
export function governed(
	config: Config,
	file: FileView | null,
	rows: readonly { readonly machine: string; readonly name: string }[],
	/** How much RAM a machine has, where it told. */
	ramOf: (machine: string) => number | undefined = () => undefined,
): Governed {
	if (file === null) return { config, barred: {}, unmatched: [], most: {} };
	const { dispatch } = file;
	const own = (id: string) => config.machines[id] ?? NEW_MACHINE;
	const closed = (id: string): MachineRule => ({
		...own(id),
		receives: own(id).receives === "never" ? "never" : "off",
	});
	const barred: Record<string, Barred> = Object.fromEntries(
		rows.map(({ machine }) => [machine, dispatch === null ? "invalid" : "absent"]),
	);
	const machines = Object.fromEntries(rows.map(({ machine }) => [machine, closed(machine)]));
	if (dispatch === null) return { config: { ...config, machines, repos: [] }, barred, unmatched: [], most: {} };

	const found = new Map(
		dispatch.machines.flatMap(({ name }) => {
			const named = rows.filter((row) => foldName(row.name) === name);
			return named.length === 1 ? [[name, named[0]!.machine] as const] : [];
		}),
	);
	const mosts: Record<string, Most> = {};
	for (const { name, roles, maxSessions, minRamGb, minDiskGb, most } of dispatch.machines) {
		const id = found.get(name);
		if (id === undefined) continue;
		const works = MACHINE_ROLES.filter((role) => roles.includes(role));
		const never = own(id).receives === "never" || works.length === 0;
		if (works.length === 0) barred[id] = "captain";
		else delete barred[id];
		machines[id] = {
			...own(id),
			receives: never ? "never" : "on",
			roles: works,
			maxSessions: maxSessions ?? "auto",
			minRamGb: minRamGb ?? usualMinRam(ramOf(id)),
			minDiskGb,
		};
		mosts[id] = most;
	}
	return {
		config: {
			machines,
			separateVerifier: dispatch.separateMachine,
			repos: dispatch.repos.map(({ repo, machines: limits }) => ({
				repo,
				machines: Object.fromEntries(
					Object.entries(limits).flatMap(([name, most]) => {
						const id = found.get(name);
						return id === undefined ? [] : [[id, most]];
					}),
				),
			})),
		},
		barred,
		most: mosts,
		unmatched: dispatch.machines.map(({ name }) => name).filter((name) => !found.has(name)),
	};
}
