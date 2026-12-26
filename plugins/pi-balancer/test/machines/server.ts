import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { NodeExecutionEnv, thingServer } from "@earendil-works/pi-roam/v1/server";
import { MachineHosts, machineGone, machineStatus } from "@earendil-works/pi-roam/v1/server/environments";
import { CONNECTOR, type Says, shared, TestMachine } from "./contract.ts";

export default defineFacet((host) => {
	thingServer(host, TestMachine, {
		implement: ({ thing, self }) => ({ status: machineStatus(self, thing) }),
		deleted: (machine, ctx) => machineGone(machine, ctx),
	});
	contribute(host, CONNECTOR, (self) => {
		self.contribute(MachineHosts, {
			kind: TestMachine.name,
			connect: async (machine) => {
				const { home, how, says, asked } = shared.balancerTestMachines!;
				if (how.get(machine) === "fails") throw new Error("connection refused");
				if (how.get(machine) === "hangs") await new Promise(() => {});
				return {
					host: {
						env: saying(() => {
							if (how.get(machine) === "fails") throw new Error("connection refused");
							asked.push(machine);
							return says.get(machine)!;
						}),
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

/** This device's environment, but a measure is answered with what `says` gives. */
function saying(says: () => Says): NodeExecutionEnv {
	const env = new NodeExecutionEnv({ cwd: "/" });
	const exec = env.exec.bind(env);
	env.exec = async (command, options, context) => {
		if (String(command).includes("rss=")) {
			options?.onOutput?.(says().programs, context, { stream: "stdout" });
			return { ok: true, value: { exitCode: 0 } };
		}
		if (!String(command).includes("@pressure")) return exec(command, options, context);
		const { id, cpuPercent, ramGb, diskGb, pressure, waiting, totalGb, swapGb, swapUsedGb, heavy } = says();
		const text = `@os
Linux
@host
box
@cores
4
@disk
Filesystem 1024-blocks Used Available Capacity Mounted on
/dev/a 1 1 ${diskGb * 1024 ** 2} 1% /
@id
${id}
@load
0.00 0.00 0.00 1/1 1
@pressure
some avg10=0.00 avg60=${pressure.toFixed(2)} avg300=0.00 total=0
@waiting
some avg10=0.00 avg60=${waiting.toFixed(2)} avg300=0.00 total=0
@memory
MemTotal: ${totalGb * 1024 ** 2} kB
MemAvailable: ${Math.round(ramGb * 1024 ** 2)} kB
SwapTotal: ${swapGb * 1024 ** 2} kB
SwapFree: ${(swapGb - swapUsedGb) * 1024 ** 2} kB
@cpu
cpu 0 0 0 0 0 0 0 0 0 0
cpu ${cpuPercent} 0 0 ${100 - cpuPercent} 0 0 0 0 0 0
@heavy
${heavy}
`;
		options?.onOutput?.(text, context, { stream: "stdout" });
		return { ok: true, value: { exitCode: 0 } };
	};
	return env;
}
