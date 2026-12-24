// rstack's config of where each role runs: `~/.config/rstack/dispatch.json`, or the path in RSTACK_DISPATCH. rstack
// owns the format (github.com/ram4-dev/rstack, `scripts/dispatch-config.mjs`, 1.6.0): this is a port of its parser, so
// change the two together.

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { DispatchView } from "./contract.ts";
import { OTHER_REPOS } from "./repos.ts";

export const ROLES = ["captain", "worker", "verifier", "validation"] as const;
export type Role = (typeof ROLES)[number];
/** The roles that open agent sessions: they share the machine's cap and need its free minimums. */
const SESSIONS: readonly Role[] = ["worker", "verifier"];
const takesPlace = (role: Role): boolean => SESSIONS.includes(role);
export const COMPLEXITIES = ["low", "medium", "high"] as const;
export type Complexity = (typeof COMPLEXITIES)[number];
const MACHINE = /^[a-z0-9][a-z0-9-]*$/;
const REPO = /^[\w.-]+\/[\w.-]+$/;

export type DispatchMachine = {
	readonly name: string;
	readonly roles: readonly Role[];
	/** Workers and verifiers at once, together; `null`: no cap. */
	readonly maxSessions: number | null;
};
export type Dispatch = {
	readonly machines: readonly DispatchMachine[];
	readonly minFree: { readonly ramGb: number | null; readonly diskGb: number | null };
	readonly separateMachine: boolean;
	/** The only machines a repo (lower case) uses, each with the highest complexity it takes. */
	readonly repos: ReadonlyMap<string, ReadonlyMap<string, Complexity>>;
};

/** Where the file is, and whether RSTACK_DISPATCH names it: then it must exist. */
export function dispatchPath(home: string, env: NodeJS.ProcessEnv = process.env): { path: string; named: boolean } {
	const { RSTACK_DISPATCH: own } = env;
	return own
		? { path: own.replace(/^~(?=\/)/, home), named: true }
		: { path: join(home, ".config/rstack/dispatch.json"), named: false };
}

/** What reading the file gave: its text once it is valid, else what is wrong with it. */
export type DispatchRead =
	| { readonly kind: "ok"; readonly text: string }
	| { readonly kind: "invalid"; readonly problem: string }
	| { readonly kind: "missing" };

export async function readDispatch(path: string): Promise<DispatchRead> {
	try {
		const text = await readFile(path, "utf8");
		parseDispatch(text);
		return { kind: "ok", text };
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return { kind: "missing" };
		return { kind: "invalid", problem: (error as Error).message };
	}
}

/** The config in `text` as the Settings and the choice read it. */
export function viewOf(text: string): DispatchView {
	const { machines, minFree, separateMachine, repos } = parseDispatch(text);
	return {
		machines: machines.map(({ name, roles, maxSessions }) => ({ name, roles: [...roles], maxSessions })),
		minRamGb: minFree.ramGb,
		minDiskGb: minFree.diskGb,
		separateMachine,
		repos: [...repos].map(([repo, limits]) => ({ repo, machines: Object.fromEntries(limits) })),
	};
}

const isObject = (value: unknown): value is Record<string, unknown> =>
	value !== null && typeof value === "object" && !Array.isArray(value);
const isOf = <T extends string>(all: readonly T[], value: unknown): value is T =>
	(all as readonly unknown[]).includes(value);

/** The config in `text`, or an error with every problem found. */
export function parseDispatch(text: string): Dispatch {
	let raw: unknown;
	try {
		raw = JSON.parse(text);
	} catch (error) {
		throw new Error(`  - not JSON: ${(error as Error).message}`);
	}
	const problems: string[] = [];
	// An unknown key is an error: a typo in a cap would drop it in silence.
	const object = (value: unknown, where: string, known?: readonly string[]): Record<string, unknown> => {
		if (!isObject(value)) {
			problems.push(`${where}: must be an object`);
			return {};
		}
		for (const key of Object.keys(value))
			if (known !== undefined && !known.includes(key))
				problems.push(`${where}: unknown key "${key}" (known: ${known.join(", ")})`);
		return value;
	};
	const atLeastZero = (value: unknown, where: string): number | null => {
		if (value === undefined) return null;
		if (typeof value === "number" && value >= 0) return value;
		problems.push(`${where}: must be a number, 0 or more`);
		return null;
	};

	const config = object(raw, "config", ["machines", "minFree", "verifier", "repos"]);
	const { machines: named, minFree: minimums, verifier, repos: exceptions } = config;
	const machines = Object.entries(object(named, "machines")).map(([name, value]): DispatchMachine => {
		const where = `machines.${name}`;
		const { roles, maxSessions } = object(value, where, ["roles", "maxSessions"]);
		if (!MACHINE.test(name)) problems.push(`${where}: a name has lower case letters, digits and dashes`);
		const valid = Array.isArray(roles) && roles.length > 0 && roles.every((role) => isOf(ROLES, role));
		if (!valid) problems.push(`${where}.roles: must be a list of ${ROLES.join(", ")}`);
		const taken = valid ? (roles as Role[]) : [];
		if (maxSessions !== undefined) {
			if (!Number.isInteger(maxSessions) || (maxSessions as number) < 1)
				problems.push(`${where}.maxSessions: must be a whole number above 0`);
			if (valid && !taken.some(takesPlace))
				problems.push(`${where}.maxSessions: only for the roles ${SESSIONS.join(" and ")}`);
		}
		return { name, roles: taken, maxSessions: (maxSessions as number | undefined) ?? null };
	});
	if (isObject(named) && machines.length === 0) problems.push("machines: needs at least one");

	const { ramGb, diskGb } = object(minimums ?? {}, "minFree", ["ramGb", "diskGb"]);
	const minFree = {
		ramGb: atLeastZero(ramGb, "minFree.ramGb"),
		diskGb: atLeastZero(diskGb, "minFree.diskGb"),
	};
	const { separateMachine = false } = object(verifier ?? {}, "verifier", ["separateMachine"]);
	if (typeof separateMachine !== "boolean") problems.push("verifier.separateMachine: must be true or false");

	// GitHub ignores case in owner/name: if it counted here, an exception could be missed.
	const repos = new Map<string, ReadonlyMap<string, Complexity>>();
	for (const [repo, value] of Object.entries(object(exceptions ?? {}, "repos"))) {
		const where = `repos.${repo}`;
		if (!REPO.test(repo) && repo !== OTHER_REPOS)
			problems.push(`${where}: a repo is owner/name, or ${OTHER_REPOS} for all the others`);
		if (repos.has(repo.toLowerCase())) problems.push(`${where}: named twice`);
		const limits = new Map(Object.entries(object(value, where)));
		if (isObject(value) && limits.size === 0) problems.push(`${where}: must name at least one machine`);
		for (const [name, limit] of limits) {
			const machine = machines.find((one) => one.name === name);
			if (machine === undefined) problems.push(`${where}: machine "${name}" is not in machines`);
			else if (machine.roles.length > 0 && machine.roles.every((role) => role === "captain"))
				problems.push(`${where}: "${name}" is only a captain's, and captains are not split by repo`);
			if (!isOf(COMPLEXITIES, limit))
				problems.push(`${where}.${name}: the highest complexity is ${COMPLEXITIES.join(", ")}`);
		}
		repos.set(repo.toLowerCase(), limits as Map<string, Complexity>);
	}

	if (problems.length > 0) throw new Error(problems.map((problem) => `  - ${problem}`).join("\n"));
	return { machines, minFree, separateMachine: separateMachine as boolean, repos };
}
