import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { NodeExecutionEnv } from "@earendil-works/pi-roam/v1/worker";
import { MachineEnvs } from "@earendil-works/pi-roam/v1/worker/environments";
import { thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { ENVS, TestMachine } from "./contract.ts";

export default defineFacet((host, self) => {
	thingHarness(self, TestMachine);
	contribute(host, ENVS, (part) => {
		part.contribute(MachineEnvs, [
			{
				kind: TestMachine.name,
				env: async (_machine, _workspace, { folder }) => new NodeExecutionEnv({ cwd: folder }),
				process: () => Promise.reject(new Error("no programs here")),
				fetch: () => Promise.reject(new Error("no requests from here")),
				uploads: () => Promise.reject(new Error("no uploads here")),
			},
		]);
	});
});
