import { obj, plugin } from "@earendil-works/pi-roam/v1";
import { Machine } from "@earendil-works/pi-roam/v1/environments";

const testMachines = plugin("test.usage-boxes");
export const TestMachine = testMachines.thing("box", { implements: Machine, version: 1, input: obj({}), ticks: {} });
export const CONNECTOR = testMachines.id("connector");
export const ENVS = testMachines.id("envs");

/**
 * How a machine answers: `real`, as this one, its script run here; figures of the test's; `off`: it can't be reached;
 * `hangs`: it never answers; `garbage`: it tells no end of nonsense.
 */
export type Says =
	| "real"
	| "off"
	| "hangs"
	| "garbage"
	| Figures
	/** By the time of day, epoch ms. */
	| ((at: number) => Figures);
export type Figures = {
	readonly cpu: number;
	/** MiB. */
	readonly memory: number;
	readonly left: number;
	readonly disk: number;
	readonly diskLeft: number;
};

/** What the test's process and the plugin's server, in it, share. */
type Shared = {
	says: Map<string, Says>;
	/** The programs started, and those running, by machine. */
	started: Map<string, number>;
	running: Map<string, number>;
	/** Set while an hour goes by in a few seconds: every turn is told at once. */
	hurry: boolean;
};
export const shared = (): Shared => {
	const all = globalThis as { usageTestMachines?: Shared };
	all.usageTestMachines ??= { says: new Map(), started: new Map(), running: new Map(), hurry: false };
	return all.usageTestMachines;
};
