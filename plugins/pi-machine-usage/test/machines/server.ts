import { homedir } from "node:os";
import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { NodeExecutionEnv, thingServer } from "@earendil-works/pi-roam/v1/server";
import { MachineHosts, machineGone, machineStatus } from "@earendil-works/pi-roam/v1/server/environments";
import { CONNECTOR, type Figures, shared, TestMachine } from "./contract.ts";

export default defineFacet((host) => {
	thingServer(host, TestMachine, {
		implement: ({ thing, self }) => ({ status: machineStatus(self, thing) }),
		deleted: (machine, ctx) => machineGone(machine, ctx),
	});
	contribute(host, CONNECTOR, (self) => {
		self.contribute(MachineHosts, {
			kind: TestMachine.name,
			connect: async (machine) => {
				if (shared().says.get(machine) === "off") throw new Error("connection refused");
				return {
					host: {
						env: answering(machine),
						home: homedir() as never,
						hidden: [],
						platform: "posix",
						uploads: "/nowhere/uploads",
						fetch: (input, init) => fetch(input, init),
					},
					close: () => {},
				};
			},
		});
	});
});

/** This device's environment, but the measuring program is answered as the test says at each turn. */
function answering(machine: string): NodeExecutionEnv {
	const env = new NodeExecutionEnv({ cwd: "/" });
	const exec = env.exec.bind(env);
	env.exec = async (command, options, context) => {
		if (typeof command === "string" || !command.includes("machine-usage")) return exec(command, options, context);
		const { says, started, running } = shared();
		const count = (all: Map<string, number>, by: number) => all.set(machine, (all.get(machine) ?? 0) + by);
		count(started, 1);
		count(running, 1);
		try {
			if (says.get(machine) === "real") return await exec(command, options, context);
			const [turns, every] = command.slice(-3).map(Number) as [number, number];
			let [used, all] = [0, 0];
			const from = Date.now();
			for (let turn = 0; turn < turns; turn++) {
				const now = says.get(machine);
				if (now === "off") return { ok: false, error: new Error("connection lost") } as never;
				if (now === "hangs") await new Promise(() => {});
				if (now === "garbage") {
					options?.onOutput?.("x".repeat(10_000), context, { stream: "stdout" });
					continue;
				}
				const figures = typeof now === "function" ? now(Date.now()) : (now as Figures);
				used += figures.cpu;
				all += 100;
				options?.onOutput?.(told(figures, used, all, 90_000 + (Date.now() - from) / 1000), context, {
					stream: "stdout",
				});
				await new Promise<void>((resolve) => {
					const timer = setTimeout(resolve, shared().hurry ? 5 : (turn === 0 ? Math.min(1, every) : every) * 1000);
					context.abortSignal?.addEventListener("abort", () => {
						clearTimeout(timer);
						resolve();
					});
				});
				if (context.abortSignal?.aborted) return { ok: false, error: new Error("aborted") } as never;
			}
			return { ok: true, value: { exitCode: 0 } };
		} finally {
			count(running, -1);
		}
	};
	return env;
}

const told = (
	{ memory, left, disk, diskLeft }: Figures,
	used: number,
	all: number,
	up: number,
) => `disk /dev/a b ${disk * 1024} 1 ${diskLeft * 1024} 50% /home
@turn
os Linux
cores 4
init 1 (init) S 0 1 1 0 -1 4194560 1 1 1 1 1 1 1 1 20 0 1 0 9 1 1
up ${up.toFixed(2)} 1.00
stat cpu  ${used} 0 0 ${all - used} 0 0 0 0 0 0
load 1.50 1.00 0.50 1/100 200
MemTotal: ${memory * 1024}
MemAvailable: ${left * 1024}
SwapTotal: 2097152
SwapFree: 1572864
@end
`;
