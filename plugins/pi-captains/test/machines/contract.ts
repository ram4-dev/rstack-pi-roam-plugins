import { obj, plugin } from "@earendil-works/pi-roam/v1";
import { Machine } from "@earendil-works/pi-roam/v1/environments";

const testMachines = plugin("ram4.test-machines");

export const TestMachine = testMachines.thing("box", { implements: Machine, version: 1, input: obj({}), ticks: {} });
export const CONNECTOR = testMachines.id("connector");

/** What the test's process and the plugin's server, in it, share: how each machine connects, by id. */
export type TestMachines = { home: string; how: Map<string, "works" | "fails" | "hangs"> };
export const shared = globalThis as { captainsTestMachines?: TestMachines };
