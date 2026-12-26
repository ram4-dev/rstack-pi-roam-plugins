// rstack's dispatch.json on the machine Pi runs on decides: followed as it changes, and never letting in more by an error.
import assert from "node:assert/strict";
import { rename, rm, writeFile } from "node:fs/promises";
import { afterEach, beforeEach, it } from "node:test";
import type { MachineRule } from "../contract.ts";
import {
	allow,
	asAgents,
	asker,
	asOwner,
	close,
	dispatchFile,
	eventually,
	home,
	machine,
	open,
	opened,
	restart,
	sessions,
	start,
	writeDispatch,
} from "./world.ts";

beforeEach(() => start());
afterEach(close);

const now = () => asAgents(asker, (use, ctx) => use.machines({ workspace: home }, ctx));
const whyNot = async (name: string) => (await now()).machines.find((each) => each.name === name)?.why;
/** The file as the Settings show it, which ask for nothing. */
const shown = () => asOwner(async (edit) => edit.file.value);
const CREW = { roles: ["worker", "verifier"] };
/** A captain machine and two for the crew. */
const FILE = {
	machines: {
		patio: { roles: ["captain"] },
		overo: { ...CREW, maxSessions: 4 },
		oficina: { ...CREW, maxSessions: 4 },
	},
	minFree: { ramGb: 1.5, diskGb: 3 },
	verifier: { separateMachine: true },
};

it("says which machines receive, for what and how many", async () => {
	await machine("patio");
	await machine("overo");
	const oracle = await machine("oficina", { ramGb: 1 });
	await machine("laptop");
	await writeDispatch({
		...FILE,
		machines: { ...FILE.machines, nadie: CREW },
		repos: { "acme/x": { overo: "low" } },
	});
	const { file, machines } = await now();
	assert.deepEqual(file, { path: dispatchFile(), status: "ok", problem: null, unmatched: ["nadie"] });
	const said = new Map(machines.map(({ name, why, limit }) => [name, [why, limit]]));
	assert.equal(said.get("This device")![0], "not in dispatch.json");
	assert.equal(said.get("laptop")![0], "not in dispatch.json");
	assert.equal(said.get("patio")![0], "only a collie's, by dispatch.json");
	assert.deepEqual(said.get("oficina"), ["1 GB of RAM available, needs 2.5: 1 for it and 1.5 left free", 4]);
	assert.deepEqual(said.get("overo"), [null, 4]);
	assert.equal((await opened({ role: "worker" })).machine, "overo");
	assert.equal((await open({ role: "validation" })).opened, "no");
	assert.equal((await open({ role: "verifier", workerMachine: "overo" })).opened, "no");
	assert.equal((await open({ repo: "acme/x", complexity: "high" })).opened, "no");
	assert.equal((await open({ machine: "patio" })).opened, "no");
	// What it says is not changed here; what rstack doesn't have is, and a person's never wins.
	const RULES: Partial<MachineRule>[] = [
		{ receives: "on" },
		{ maxSessions: 9 },
		{ roles: [] },
		{ minRamGb: 0 },
		{ minDiskGb: 0 },
	];
	for (const rule of RULES)
		await assert.rejects(
			asOwner((edit, ctx) => edit.setMachine({ machine: oracle, rule }, ctx)),
			/change it there/,
		);
	await assert.rejects(
		asOwner((edit, ctx) => edit.setSeparateVerifier({ on: false }, ctx)),
		/change it there/,
	);
	await assert.rejects(
		asOwner((edit, ctx) => edit.setRepo({ repo: "a/b", machines: null }, ctx)),
		/change it there/,
	);
	await asOwner((edit, ctx) => edit.setMachine({ machine: oracle, rule: { priority: "high", paused: true } }, ctx));
	assert.equal(await whyNot("oficina"), "paused");
	await asOwner((edit, ctx) => edit.setMachine({ machine: oracle, rule: { receives: "never", paused: false } }, ctx));
	assert.equal(await whyNot("oficina"), "excluded");
	await asOwner((edit, ctx) => edit.setMachine({ machine: oracle, rule: { receives: "off" } }, ctx));
	assert.equal(await whyNot("oficina"), "1 GB of RAM available, needs 2.5: 1 for it and 1.5 left free");
});

it("is followed as it changes, with nobody asking and no restart", async () => {
	const taller = await machine("taller");
	await allow(taller, { maxSessions: 1 });
	assert.equal(await shown(), null);
	await writeDispatch({ machines: { taller: { ...CREW, maxSessions: 2 } } });
	const limit = async () => (await shown())?.dispatch?.machines[0]?.maxSessions;
	await eventually("the file", async () => (await limit()) === 2);
	// As editors save: another file in its place.
	await writeFile(`${dispatchFile()}.new`, JSON.stringify({ machines: { taller: { ...CREW, maxSessions: 7 } } }));
	await rename(`${dispatchFile()}.new`, dispatchFile());
	await eventually("its change", async () => (await limit()) === 7);
	// A choice reads it itself: the very next one goes by what it says.
	await writeDispatch({ machines: { taller: { roles: ["captain"] } } });
	assert.equal((await open()).opened, "no");
	assert.deepEqual(await sessions(), []);
});

it("broken, half written or deleted, holds with what it said last, also through a restart", async () => {
	await machine("taller");
	await machine("otra");
	await writeDispatch({ machines: { taller: CREW } });
	await opened();
	const whole = JSON.stringify({ machines: { taller: CREW, otra: CREW } });
	await writeDispatch(whole.slice(0, -10));
	const broken = await now();
	assert.equal(broken.file!.status, "invalid");
	assert.match(broken.file!.problem!, /not JSON/);
	assert.equal(await whyNot("taller"), null);
	assert.equal(await whyNot("otra"), "not in dispatch.json");
	await writeDispatch({ machines: { taller: { ...CREW, maxSesions: 1 } } });
	assert.match((await now()).file!.problem!, /unknown key "maxSesions"/);
	await restart();
	assert.equal(await whyNot("otra"), "not in dispatch.json");
	await assert.rejects(
		asOwner((edit, ctx) => edit.forgetFile({}, ctx)),
		/is there/,
	);
	await rm(dispatchFile());
	assert.equal((await now()).file!.status, "missing");
	assert.equal((await opened()).machine, "taller");
	await writeDispatch(whole);
	assert.equal((await now()).file!.status, "ok");
	assert.equal(await whyNot("otra"), null);
});

it("never valid, opens nothing and says so; deleted, only a person goes back to the settings here", async () => {
	await allow(await machine("taller"));
	await writeDispatch("{");
	const answer = await open();
	assert.equal(answer.opened, "no");
	assert.match(answer.discarded[0]!.why, /never valid/);
	await rm(dispatchFile());
	assert.equal((await open()).opened, "no", "no way in by deleting a broken one");
	await asOwner((edit, ctx) => edit.forgetFile({}, ctx));
	assert.equal(await shown(), null);
	assert.equal((await opened()).machine, "taller");
});

it("not there, is no file: all is set here", async () => {
	await allow(await machine("taller"), { maxSessions: 3 });
	const { file, machines } = await now();
	assert.equal(file, null);
	assert.equal(machines.find(({ name }) => name === "taller")!.limit, 3);
});
