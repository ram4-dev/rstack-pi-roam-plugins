// The agents' two tools, from a script of a session's own agents.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { callAnswer } from "@earendil-works/pi-roam/v1/testing";
import { allow, asker, close, eventually, machine, sessions, start, tell } from "./world.ts";

const TOOLS = "tools.ram4__balancer__sessions__";
beforeEach(() =>
	start([], undefined, (home) => [
		callAnswer("codemode", {
			code:
				`const { machines: rows } = await ${TOOLS}machines({ workspace: "${home}", role: "worker" });` +
				"const { name } = rows.find((row) => row.why === null);" +
				`const made = await ${TOOLS}open({ workspace: "${home}", name: "On " + name, role: "worker" });` +
				`if (made.opened !== "yes") throw new Error(made.why);` +
				`const none = await ${TOOLS}open({ workspace: "${home}", name: "Never", machine: "patio" });` +
				`if (none.opened !== "no" || none.discarded[0].why !== "not let in yet") throw new Error("opened");` +
				`const busy = await ${TOOLS}set_busy({ machine: "taller", cpuPercent: 50, ramGb: 7 });` +
				`const { machines } = await ${TOOLS}machines({ workspace: "${home}" });` +
				`const seen = JSON.stringify([busy, machines.find((row) => row.name === "taller").busy]);` +
				`if (seen !== '[{"machine":"taller","cpuPercent":50,"ramGb":7},[{"cpuPercent":50,"ramGb":7}]]') throw new Error(seen);` +
				`return await ${TOOLS}open({ workspace: "${home}", name: made.machine + ": " + made.why });`,
		}),
		"Done.",
	]),
);
afterEach(close);

it("open sessions and list the machines", async () => {
	await allow(await machine("taller"), { maxSessions: 2 });
	await machine("patio");
	await tell(asker);
	await eventually("both sessions", async () => (await sessions()).length === 2);
	const names = (await sessions()).map(({ name }) => name).sort();
	assert.equal(names[0], "On taller");
	assert.match(names[1]!, /^taller: the only one that can: CPU 10%/);
});
