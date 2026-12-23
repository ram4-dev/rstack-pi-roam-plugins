// What a machine can take: how many sessions at once when nobody said, and when it is too busy for one more.

import type { ConfigV1, Hardware, MachineRule, Measured } from "./contract.ts";
import { type Config, MACHINE_ROLES } from "./contract.ts";

/**
 * Sessions at once for `cores` and `ramTotalGb`. A session weighs little by itself (its agent runs on Pi's server): this
 * leaves room for the commands of some, two a core, 1.5 GB each, 1 GB for the system.
 */
export function autoLimit({ cores, ramTotalGb }: Pick<Hardware, "cores" | "ramTotalGb">): number {
	return Math.max(1, Math.min(8, 2 * cores, Math.floor((ramTotalGb - 1) / 1.5)));
}

/** The limit of `rule` on a machine made of `hardware`; `null`: none, or not known yet. */
export function limitOf(
	{ maxSessions }: Pick<MachineRule, "maxSessions">,
	hardware: Pick<Hardware, "cores" | "ramTotalGb"> | null | undefined,
): number | null {
	if (maxSessions !== "auto") return maxSessions;
	return hardware == null ? null : autoLimit(hardware);
}

/** Work waited for CPU more than this share of the last minute, in percent. */
export const CPU_WAIT_PERCENT = 60;
/** Where the system doesn't tell that: this much runs and waits per core, over the last minute. */
export const LOAD_PER_CORE = 2;

/** How near a machine's CPU is to the brake over the last minute: 1, at it. */
export const cpuStrain = ({ cpuWaitPercent, loadPerCore }: Measured): number =>
	cpuWaitPercent === null ? loadPerCore / LOAD_PER_CORE : cpuWaitPercent / CPU_WAIT_PERCENT;

/** Why a machine with the brake on takes no more now; `null`: it isn't short of anything. */
export function braked(measured: Measured): string | null {
	const { cpuWaitPercent, loadPerCore, memoryPressure, ramGb } = measured;
	if (memoryPressure) return `short of memory for the last minute (${ramGb} GB available)`;
	if (cpuStrain(measured) < 1) return null;
	return cpuWaitPercent === null
		? `its CPU has been saturated for the last minute: ${loadPerCore} tasks per core`
		: `its CPU has been saturated for the last minute: work waited for it ${Math.round(cpuWaitPercent)}% of the time`;
}

/** What 0.1 set a machine to until a person changed it. */
const UNTOUCHED = {
	receives: "off",
	paused: false,
	priority: "normal",
	maxSessions: 2,
	minRamGb: 1.5,
	minDiskGb: 3,
	maxCpuPercent: null,
} as const;

/** 0.1's settings: each stays as it was, the brake on; a machine still off and untouched gets the limit of its own. */
export function fromV1(config: ConfigV1): Config {
	return {
		...config,
		machines: Object.fromEntries(
			Object.entries(config.machines).map(([machine, rule]) => {
				const untouched =
					Object.entries(UNTOUCHED).every(([name, value]) => rule[name as keyof typeof rule] === value) &&
					rule.roles.length === MACHINE_ROLES.length;
				return [machine, { ...rule, brake: true, ...(untouched ? { maxSessions: "auto" as const } : {}) }];
			}),
		),
	};
}

/** The settings as a holder of 0.1's reads them: a limit it doesn't know is none. */
export const ruleToV1 = ({ brake: _brake, maxSessions, ...rule }: MachineRule) => ({
	...rule,
	maxSessions: maxSessions === "auto" ? null : maxSessions,
});
export const configToV1 = (config: Config): ConfigV1 => ({
	...config,
	machines: Object.fromEntries(Object.entries(config.machines).map(([machine, rule]) => [machine, ruleToV1(rule)])),
});
