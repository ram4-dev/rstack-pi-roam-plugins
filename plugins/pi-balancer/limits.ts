// What a machine can take: by its CPU and memory, and by a number of sessions only where a person set one.

import type { ConfigV1, MachineRule, Measured, Most } from "./contract.ts";
import { type Config, MACHINE_ROLES, NEW_MACHINE } from "./contract.ts";

/** The most sessions at once by `rule`; `null`: no number, its CPU and memory alone decide (`auto` too). */
export const limitOf = ({ maxSessions }: Pick<MachineRule, "maxSessions">): number | null =>
	maxSessions === "auto" ? null : maxSessions;

/** Work waited for CPU more than this share of the last minute, in percent. */
export const CPU_WAIT_PERCENT = 60;
/** What a machine may have in use where rstack's file doesn't say. The same in rstack: `dispatch-config.mjs`. */
export const MOST: Most = { swapPercent: 50, cpuWaitPercent: CPU_WAIT_PERCENT };
/** What is kept free where nobody said, in GB; the RAM by each machine's size (`usualMinRam`). */
export const MIN_FREE = { ramGb: null, diskGb: 3 };
/** 1 GB up to 8 of RAM and 1.5 from there, or where its size isn't known. The same in rstack: `heavy-turn`. */
export const usualMinRam = (ramTotalGb: number | undefined): number =>
	ramTotalGb !== undefined && ramTotalGb <= 8 ? 1 : 1.5;
/** A machine nobody set yet, of that much RAM. */
export const newMachine = (ramTotalGb: number | undefined): MachineRule => ({
	...NEW_MACHINE,
	minRamGb: usualMinRam(ramTotalGb),
});
export const QUEUE = { hours: 24, pauseSeconds: 60 };
/** Swap in use counts only with this little memory left: what was put there in a bad moment may never come back. */
const LITTLE_LEFT = 0.25;

/** Where the system doesn't tell that: this much runs and waits per core, over the last minute. */
export const LOAD_PER_CORE = 2;

/** How near a machine's CPU is to the brake over the last minute: 1, at it. */
export const cpuStrain = ({ cpuWaitPercent, loadPerCore }: Measured, { cpuWaitPercent: most } = MOST): number =>
	cpuWaitPercent === null ? loadPerCore / LOAD_PER_CORE : most === 0 ? 0 : cpuWaitPercent / most;

/** Why a machine is swapping too much; `null`: it isn't, or has memory left all the same. */
export function swapping(
	{ swapUsedGb, swapTotalGb, ramGb, ramTotalGb }: Measured,
	{ swapPercent } = MOST,
): string | null {
	if (swapPercent === 0 || swapTotalGb === 0 || ramGb > ramTotalGb * LITTLE_LEFT) return null;
	const percent = Math.round((swapUsedGb / swapTotalGb) * 100);
	return percent <= swapPercent
		? null
		: `${percent}% of its swap in use, up to ${swapPercent}%, with ${ramGb} GB of RAM available`;
}

/** Why a machine with the brake on takes no more now; `null`: it isn't short of anything. */
export function braked(measured: Measured, most = MOST): string | null {
	const { cpuWaitPercent, loadPerCore, memoryPressure, ramGb } = measured;
	if (memoryPressure) return `short of memory for the last minute (${ramGb} GB available)`;
	if (cpuStrain(measured, most) < 1) return null;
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
