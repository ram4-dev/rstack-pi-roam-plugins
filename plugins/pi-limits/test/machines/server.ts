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
				const { homes, off } = shared();
				if (off.has(machine)) throw new Error("connection refused");
				const home = homes.get(machine)!;
				const env = new NodeExecutionEnv({ cwd: "/" });
				const exec = env.exec.bind(env);
				env.exec = async (command, options, context) => {
					if (off.has(machine)) return { ok: false, error: new Error("connection lost") } as never;
					const words = typeof command === "string" ? ["/bin/sh", "-c", command] : command;
					return exec(["/usr/bin/env", `HOME=${home}`, ...words], options, context);
				};
				return {
					host: {
						...{ env, home: home as never, hidden: [], platform: "posix" as const },
						uploads: `${home}/uploads`,
						fetch: (input, init) => fetch(input, init),
					},
					close: () => {},
				};
			},
		});
	});
});
