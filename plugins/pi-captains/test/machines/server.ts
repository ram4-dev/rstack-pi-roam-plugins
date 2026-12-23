import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { NodeExecutionEnv, thingServer } from "@earendil-works/pi-roam/v1/server";
import { MachineHosts, machineGone, machineStatus } from "@earendil-works/pi-roam/v1/server/environments";
import { CONNECTOR, shared, TestMachine } from "./contract.ts";

export default defineFacet((host) => {
	thingServer(host, TestMachine, {
		implement: ({ thing, self }) => ({ status: machineStatus(self, thing) }),
		deleted: (machine, ctx) => machineGone(machine, ctx),
	});
	contribute(host, CONNECTOR, (self) => {
		self.contribute(MachineHosts, {
			kind: TestMachine.name,
			connect: async (machine) => {
				const { home, how } = shared.captainsTestMachines!;
				if (how.get(machine) === "fails") throw new Error("connection refused");
				if (how.get(machine) === "hangs") await new Promise(() => {});
				return {
					host: {
						env: new NodeExecutionEnv({ cwd: "/" }),
						home: home as never,
						hidden: [],
						platform: "posix",
						uploads: `${home}/uploads`,
						fetch: (input, init) => fetch(input, init),
					},
					close: () => {},
				};
			},
		});
	});
});
