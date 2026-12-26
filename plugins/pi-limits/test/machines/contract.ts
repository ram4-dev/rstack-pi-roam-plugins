import { obj, plugin } from "@earendil-works/pi-roam/v1";
import { Machine } from "@earendil-works/pi-roam/v1/environments";

const testMachines = plugin("test.limits-boxes");
export const TestMachine = testMachines.thing("box", { implements: Machine, version: 1, input: obj({}), ticks: {} });
export const CONNECTOR = testMachines.id("connector");

/** What the test's process and the plugin's server, in it, share: each machine's home, and those that are off. */
type Shared = { homes: Map<string, string>; off: Set<string> };
export const shared = (): Shared => {
	const all = globalThis as { limitsTestMachines?: Shared };
	all.limitsTestMachines ??= { homes: new Map(), off: new Set() };
	return all.limitsTestMachines;
};
