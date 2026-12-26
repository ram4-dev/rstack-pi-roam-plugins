import { contribute, defineFacet, plugin } from "@earendil-works/pi-roam/v1";
import { NodeExecutionEnv, thingServer } from "@earendil-works/pi-roam/v1/server";
import { MachineHosts, machineGone, machineStatus } from "@earendil-works/pi-roam/v1/server/environments";
import { CONNECTOR, IDLE, type Says, shared, TestMachine } from "./contract.ts";

type Waiter = {
	readonly origin: string;
	granted(ticket: string, root: unknown): Promise<void>;
	ended(ticket: string, how: string, why: string, root: unknown): Promise<void>;
};
const Waiters = plugin("ram4.balancer").registry<Waiter, readonly Waiter[]>("waiters", { version: 1 });

export default defineFacet((host) => {
	thingServer(host, TestMachine, {
		implement: ({ thing, self }) => ({ status: machineStatus(self, thing) }),
		deleted: (machine, ctx) => machineGone(machine, ctx),
	});
	// One whose sessions wait and who never comes for them.
	contribute(host, IDLE, (self) => {
		self.contribute(Waiters, { origin: IDLE, granted: async () => {}, ended: async () => {} });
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
						env: saying(machine, () => {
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
function saying(machine: string, says: () => Says): NodeExecutionEnv {
	const env = new NodeExecutionEnv({ cwd: "/" });
	const real = env.canonicalPath.bind(env);
	env.canonicalPath = (async (path: string, context: never) =>
		shared.balancerTestMachines!.noFolder.has(machine) && !path.includes("/scratch")
			? { ok: false, error: { code: "not_found", message: "no such folder", path } }
			: real(path, context)) as never;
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
