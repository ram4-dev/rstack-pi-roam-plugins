// Which machine takes a session: those that can't are out, each with why; the best priority with one left wins, and in
// it the machine whose fullest measure is the least full. Pure: what it decides from is read elsewhere.

import {
	type Busy,
	COMPLEXITIES,
	type Config,
	type Discarded,
	type MachineRule,
	type Measured,
	type Most,
	PRIORITIES,
	type Role,
	type Wanted as WantedBefore,
} from "./contract.ts";
import type { Barred } from "./governed.ts";
import { braked, cpuStrain, limitOf, swapping } from "./limits.ts";
import { OTHER_REPOS } from "./repos.ts";

/** `ramGb`: what the work will need; left out, what a session does. */
export type Wanted = WantedBefore & { readonly ramGb?: number | undefined };

/** One machine, however many names it has here. */
export type Candidate<Id extends string = string> = {
	/** Every id it has in this Pi: the one to open on first. */
	readonly ids: readonly Id[];
	readonly name: string;
	/** Of its ids' rules, the strictest say (`ruleOf`). */
	readonly rule: MachineRule;
	/** When a person said not to use it, of any of its ids: one that holds is enough. */
	readonly busy: readonly Busy[];
	/** Why rstack's file keeps it out; `null`: it doesn't. */
	readonly barred: Barred | null;
	/** Another machine than the one a person set answers under its name. */
	readonly changed: boolean;
	/** Whether the asker and a new session's agents may work there. */
	readonly access: boolean;
	readonly measured: Measured | null;
	/** Why it has no measure. */
	readonly problem: string | null;
	/** Sessions taking a place: working, waiting for an answer, or being opened. */
	readonly sessions: number;
	/** Those opened so lately that no measure shows them. */
	readonly fresh: number;
	/** What those that said it, and heavy commands, are to use there and don't yet, in GB. */
	readonly promised: number;
	/** What it may have in use; left out: the usual. */
	readonly most?: Most | undefined;
	/** Why it takes nothing just now, whatever it measures: others wait for it, or it just failed. */
	readonly held?: string | undefined;
	/** Why it is of no use for this one, whatever room it has: the folder asked for isn't there. */
	readonly lacks?: string | undefined;
	/** How much RAM it has, as last told: known also while it doesn't answer. */
	readonly ramTotalGb?: number | undefined;
};

const BARRED: Record<Barred, string> = {
	captain: "only a collie's, by dispatch.json",
	absent: "not in dispatch.json",
	invalid: "dispatch.json was never valid: nothing opens until it is",
};

/** What a session just opened is taken to use until it is measured. */
const FRESH_CORES = 1;
const FRESH_RAM_GB = 1;

export type Choice<One extends Candidate> = {
	/** From the best on. */
	readonly ranked: readonly One[];
	readonly discarded: readonly Discarded[];
	/** Of those, the ones it may use once they have room. */
	readonly later: readonly One[];
};

/** Whether a session of `role` takes a place where it is opened. */
export const takesPlace = (role: Role | undefined): boolean => role !== "architect";

/** The machines of `all` that can take what is `wanted`, best first. `worker`: the ids of the worker's machine. */
export function choose<One extends Candidate>(
	config: Config,
	all: readonly One[],
	wanted: Wanted,
	worker: readonly string[],
): Choice<One> {
	const discarded: Discarded[] = [];
	const later: One[] = [];
	const able = all.filter((one) => {
		const no = refused(config, one, wanted, worker);
		if (no === null) return true;
		discarded.push({ machine: one.name, why: no.why });
		if (no.later) later.push(one);
		return false;
	});
	const rank = ({ rule }: Candidate) => PRIORITIES.indexOf(rule.priority);
	const ranked = able.sort((a, b) => rank(a) - rank(b) || fullness(a) - fullness(b) || (a.name < b.name ? -1 : 1));
	return { ranked, discarded, later };
}

/**
 * Where a session goes that is never refused, a person's: the best machine, else the least full of those let in,
 * whatever its places, CPU and RAM, but for one busy by what a person said of it; `undefined`: none is left.
 */
export function anyway<Id extends string>(config: Config, all: readonly Candidate<Id>[]): Candidate<Id> | undefined {
	const best = choose(config, all, {}, []).ranked[0];
	if (best !== undefined) return best;
	const loose = { maxSessions: null, minRamGb: null, maxCpuPercent: null, brake: false };
	const most = { swapPercent: 0, cpuWaitPercent: 0 };
	return all
		.filter((one) => refusal(config, { ...one, most, rule: { ...one.rule, ...loose } }, {}, []) === null)
		.sort((a, b) => fullness(a) - fullness(b))[0];
}

/** Why `one` can't take what is wanted; `null`: it can. */
export const refusal = (...of: Parameters<typeof refused>): string | null => refused(...of)?.why ?? null;

/** Why `one` can't take it, and whether it may `later`: it only lacks room now, no rule keeps it out. */
export function refused(
	config: Config,
	one: Candidate,
	wanted: Wanted,
	worker: readonly string[],
): { readonly why: string; readonly later: boolean } | null {
	const rule = ruledOut(config, one, wanted, worker);
	if (rule !== null) return { why: rule, later: false };
	const full = noRoom(one, wanted);
	return full === null ? null : { why: full, later: true };
}

function ruledOut(
	config: Config,
	one: Candidate,
	{ role, repo, complexity, ramGb: needs = 0 }: Wanted,
	worker: readonly string[],
): string | null {
	const { rule, measured } = one;
	if (one.barred !== null) return BARRED[one.barred];
	if (rule.receives === "never") return "excluded";
	if (one.changed) return "another machine answers under this name now: a person has to let it in again";
	if (rule.receives === "off") return "not let in yet";
	if (rule.paused) return "paused";
	if (!one.access) return "its agents may not work there from here";
	if (role !== undefined && !rule.roles.includes(role === "architect" ? "worker" : role)) return `takes no ${role}`;
	const named = repo?.toLowerCase();
	const exception =
		config.repos.find((each) => each.repo.toLowerCase() === named) ??
		config.repos.find((each) => each.repo === OTHER_REPOS);
	if (exception !== undefined) {
		const others = exception.repo === OTHER_REPOS;
		const most = one.ids.map((id) => exception.machines[id]).find((each) => each !== undefined);
		if (most === undefined) return others ? "only for the repos that name it" : `not a machine for ${repo}`;
		if (complexity !== undefined && COMPLEXITIES.indexOf(complexity) > COMPLEXITIES.indexOf(most))
			return `takes ${others ? "other work" : repo} up to ${most} complexity`;
	}
	if (role === "verifier" && config.separateVerifier && one.ids.some((id) => worker.includes(id)))
		return "its worker ran there";
	if (one.lacks !== undefined) return one.lacks;
	const total = measured?.ramTotalGb ?? one.ramTotalGb;
	const kept = rule.minRamGb ?? 0;
	if (total !== undefined && needs > total - kept)
		return `${needs} GB never fit there: it has ${total} and keeps ${kept} free`;
	return null;
}

function noRoom(one: Candidate, { role, ramGb: asked }: Wanted): string | null {
	const { rule, measured, sessions } = one;
	if (one.held !== undefined) return one.held;
	const limit = limitOf(rule);
	if (takesPlace(role) && limit !== null && sessions >= limit) return `full: ${sessions} of ${limit} sessions`;
	if (measured === null) return one.problem ?? "it could not be measured";
	const { ramGb, cpuPercent } = expected(one, measured);
	// With no minimum a session comes in whatever there is; one that said what it needs, only where there is that.
	const kept = rule.minRamGb ?? 0;
	const needs = asked ?? (kept === 0 ? 0 : FRESH_RAM_GB);
	const least = round(kept + needs);
	if (ramGb < least)
		return `${ramGb} GB of RAM available${ramGb < measured.ramGb ? ` of ${measured.ramGb}, the rest promised` : ""}, needs ${least}: ${needs} for it and ${kept} left free`;
	const swap = swapping(measured, one.most);
	if (swap !== null) return swap;
	if (rule.minDiskGb !== null && measured.diskGb < rule.minDiskGb)
		return `${measured.diskGb} GB of disk free, needs ${rule.minDiskGb}`;
	for (const when of one.busy) {
		const why = busyWith(when, { ramGb, cpuPercent });
		if (why !== null) return why;
	}
	const short = rule.brake ? braked(measured, one.most) : null;
	if (short !== null) return short;
	if (rule.maxCpuPercent !== null && cpuPercent > rule.maxCpuPercent)
		return `CPU at ${cpuPercent}%, takes more up to ${rule.maxCpuPercent}%`;
	return null;
}

/** Why a machine is busy by `when`: all it sets holds; `null`: it isn't. */
function busyWith(when: Busy, { ramGb, cpuPercent }: Pick<Measured, "ramGb" | "cpuPercent">): string | null {
	const holds: string[] = [];
	if (when.cpuPercent !== null) {
		if (cpuPercent <= when.cpuPercent) return null;
		holds.push(`CPU at ${cpuPercent}% (over ${when.cpuPercent}%)`);
	}
	if (when.ramGb !== null) {
		if (ramGb >= when.ramGb) return null;
		holds.push(`${ramGb} GB of RAM available (under ${when.ramGb})`);
	}
	return holds.length === 0 ? null : `busy: ${holds.join(" and ")}`;
}

const round = (value: number) => Math.round(value * 10) / 10;

/** The measure with what the sessions just opened are taken to use. */
function expected({ fresh, promised }: Candidate, { ramGb, cpuPercent, cores }: Measured) {
	return {
		ramGb: Math.max(0, round(ramGb - fresh * FRESH_RAM_GB - promised)),
		cpuPercent: Math.min(100, Math.round(cpuPercent + (fresh * FRESH_CORES * 100) / cores)),
	};
}

/**
 * The fullest of a machine's CPU now, its CPU over the last minute, its memory and its places: 1 is full. A free CPU
 * doesn't make up for no memory, and work this Pi knows nothing of (other tools' on the same machine) shows in the first
 * three.
 */
export function fullness(one: Candidate): number {
	const { measured, rule, sessions } = one;
	if (measured === null) return 1;
	const { ramGb, cpuPercent } = expected(one, measured);
	const limit = limitOf(rule);
	return Math.max(
		cpuPercent / 100,
		cpuStrain(measured, one.most),
		measured.ramTotalGb === 0 ? 1 : 1 - ramGb / measured.ramTotalGb,
		limit === null ? 0 : sessions / limit,
	);
}

/** Why the first of `ranked` was chosen, in one line. */
export function reason({ ranked }: Pick<Choice<Candidate>, "ranked">): string {
	const [best, ...others] = ranked;
	if (best === undefined) return "no machine can take it now";
	const { rule, sessions, measured } = best;
	const limit = limitOf(rule);
	const same = others.filter((each) => each.rule.priority === rule.priority).length;
	return (
		`${others.length === 0 ? "the only one that can" : same === 0 ? `the only one of ${rule.priority} priority` : `the freest of ${rule.priority} priority`}: ` +
		`CPU ${measured?.cpuPercent}%, ${measured?.ramGb} GB of RAM available, ` +
		`${sessions}${limit === null ? "" : ` of ${limit}`} sessions before it`
	);
}
