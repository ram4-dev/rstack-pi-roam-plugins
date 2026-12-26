import { obj, plugin } from "@earendil-works/pi-roam/v1";
import { Machine } from "@earendil-works/pi-roam/v1/environments";

const testMachines = plugin("ram4.test-boxes");

export const TestMachine = testMachines.thing("box", { implements: Machine, version: 1, input: obj({}), ticks: {} });
export const CONNECTOR = testMachines.id("connector");
export const ENVS = testMachines.id("envs");
/** The origin of the sessions nobody comes for. */
export const IDLE = testMachines.id("idle");

/** What a machine says it has, as Linux tells it. */
export type Says = {
	id: string;
	cpuPercent: number;
	ramGb: number;
	diskGb: number;
	/** The last minute's share waiting for memory, in percent. */
	pressure: number;
	/** The last minute's share waiting for CPU, in percent. */
	waiting: number;
	totalGb: number;
	swapGb: number;
	swapUsedGb: number;
	/** The lines of `heavy-turn --report`, and those of the programs that take the most memory. */
	heavy: string;
	programs: string;
};
const MORE = { totalGb: 16, swapGb: 0, swapUsedGb: 0, heavy: "", programs: "" };
export const ROOMY: Omit<Says, "id"> = { cpuPercent: 10, ramGb: 12, diskGb: 100, pressure: 0, waiting: 0, ...MORE };

/** What the test's process and the plugin's server, in it, share: how each machine connects and what it says, by id. */
export type TestMachines = {
	home: string;
	how: Map<string, "works" | "fails" | "hangs">;
	says: Map<string, Says>;
	/** The machines where no folder is found. */
	noFolder: Set<string>;
	/** The measures taken, by machine. */
	asked: string[];
};
export const shared = globalThis as { balancerTestMachines?: TestMachines };
