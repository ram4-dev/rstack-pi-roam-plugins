// The update over the data of the versions before, from this repository's history (skipped without it).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { testServer } from "@earendil-works/pi-roam/v1/testing";
import { BalancerKind, BalancerKindV6, type MachineNow } from "../contract.ts";
import {
	allow,
	asAgents,
	ask,
	asker,
	asOwner,
	becomes,
	close,
	copyPlugin,
	eventually,
	home,
	machine,
	opened,
	restart,
	start,
	t,
	through,
	writeDispatch,
} from "./world.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const COPY = fileURLToPath(new URL("./old-copy/", import.meta.url));
/** The machines as an older version lists them, or as this one does. */
const listed = async (): Promise<readonly MachineNow[]> => {
	const now = await asAgents(asker, (use, ctx) => use.machines({ workspace: home }, ctx));
	return Array.isArray(now) ? now : now.machines;
};
const changed = () => asOwner(async (edit) => [...edit.changed.value]);
const setNever = (id: Parameters<typeof allow>[0]) => allow(id, { receives: "never" });

const without = (commit: string) => {
	try {
		execFileSync("git", ["-C", ROOT, "cat-file", "-e", `${commit}^{commit}`], { stdio: "ignore" });
		return false;
	} catch {
		return `no commit ${commit}`;
	}
};

/** Runs `fn` on a Pi with the plugin as of `commit`; `update` puts this one in its place. */
async function from(commit: string, fn: (update: () => Promise<void>) => Promise<void>): Promise<void> {
	await rm(COPY, { recursive: true, force: true });
	await mkdir(COPY);
	// A commit from before this repository has the plugin at its top. And from inside a folder git gives only what has its
	// name, so it is asked from the top.
	const git = (...args: string[]) => execFileSync("git", ["-C", ROOT, ...args], { maxBuffer: 1 << 28 });
	const [here, top] = ["--show-prefix", "--show-toplevel"].map((what) => git("rev-parse", what).toString().trim());
	const inside = git("ls-tree", "--full-tree", "--name-only", commit, here!).length > 0;
	const tree = inside ? `${commit}:${here!.replace(/\/$/, "")}` : `${commit}^{tree}`;
	execFileSync("tar", ["-x", "-C", COPY], { input: git("-C", top!, "archive", "--format=tar", tree) });
	try {
		// Each version's own module, though all are copied to one path.
		const old = (await import(`${join(COPY, "contract.ts")}?${commit}`)) as { BalancerKind: typeof BalancerKind };
		through(old.BalancerKind);
		await start([], async ([, ...plugins]) => {
			const server = await testServer({ plugins, bases: "installed" }, context);
			await copyPlugin(COPY, join(server.userRoot, "pi-balancer"));
			await server.apply(context);
			return server;
		});
		await fn(async () => {
			const installed = join(t.userRoot, "pi-balancer");
			await rm(installed, { recursive: true });
			await copyPlugin(ROOT, installed);
			await t.apply(context);
			through(BalancerKind);
		});
	} finally {
		await close();
		await rm(COPY, { recursive: true, force: true });
	}
}

it(
	"from 0.1.1: what a person chose stays, an untouched machine gets a limit of its own",
	{
		skip: without("a6f566b"),
	},
	async () => {
		await from("a6f566b", async (update) => {
			const ovh = await machine("ovh");
			const oracle = await machine("oracle");
			const untouched = await machine("untouched");
			const patio = await machine("patio");
			await allow(ovh, { maxSessions: 2, priority: "high" });
			await allow(oracle, { maxSessions: null });
			await setNever(patio);
			// Touched once and put back: off, with every value 0.1 gave it.
			await allow(untouched, { paused: true });
			await allow(untouched, { receives: "off", paused: false });
			await opened();
			await update();
			const { machines } = await asOwner(async (edit) => edit.config.value);
			assert.deepEqual(
				[ovh, oracle, untouched, patio].map((id) => {
					const { receives, maxSessions, brake } = machines[id]!;
					return [receives, maxSessions, brake];
				}),
				[
					["on", 2, true],
					["on", null, true],
					["off", "auto", true],
					["never", 2, true],
				],
			);
			assert.equal(machines[ovh]!.priority, "high");
			assert.deepEqual(await changed(), []);
			// A place kept before the update still counts, and a machine can be given its own limit.
			assert.equal((await listed()).find(({ name }) => name === "ovh")!.sessions, 1);
			await allow(untouched);
			await eventually(
				"its limit",
				async () => (await listed()).find(({ name }) => name === "untouched")!.limit === 8,
			);
		});
	},
);

it(
	"from 0.1.1 with rstack's file there: it decides from the first moment, but for a person's never",
	{
		skip: without("a6f566b"),
	},
	async () => {
		await from("a6f566b", async (update) => {
			const ovh = await machine("ovh");
			const oracle = await machine("oracle");
			const mac = await machine("laptop");
			await allow(ovh, { maxSessions: 1, priority: "high" });
			await allow(mac);
			await setNever(oracle);
			await writeDispatch({
				machines: { ovh: { roles: ["worker"], maxSessions: 4 }, oracle: { roles: ["worker"], maxSessions: 4 } },
			});
			await update();
			const rows = new Map((await listed()).map((row) => [row.name, row]));
			assert.deepEqual(
				[rows.get("ovh")!.limit, rows.get("ovh")!.rule.priority, rows.get("ovh")!.why],
				[4, "high", null],
			);
			assert.equal(rows.get("oracle")!.why, "excluded");
			assert.equal(rows.get("laptop")!.why, "not in dispatch.json");
			assert.equal((await opened()).machine, "ovh");
		});
	},
);

it(
	"from 0.1.0, which took two machines for one after a move: parts them and keeps the rest",
	{
		skip: without("171cb18"),
	},
	async () => {
		await from("171cb18", async (update) => {
			const mac = await machine("laptop", { id: "mac" });
			const device = await machine("device", { id: "mac" });
			const ovh = await machine("ovh", { id: "ovh" });
			await allow(ovh, { maxSessions: 3, priority: "high", minRamGb: 2 });
			await allow(device, { maxSessions: 5 });
			await setNever(mac);
			await asOwner((edit, ctx) => edit.setRepo({ repo: "acme/tienda", machines: { [ovh]: "low" } }, ctx));
			await asOwner((edit, ctx) => edit.setSeparateVerifier({ on: true }, ctx));
			await listed();
			await asOwner((edit, ctx) => edit.setMachine({ machine: device, rule: { receives: "off" } }, ctx));
			// The Pi moves: its This device is a container now. 0.1.0 never asks it again.
			becomes(device, "container");
			await restart();
			assert.equal((await listed()).filter(({ alsoAs }) => alsoAs.length > 0).length, 1, "the bug");
			await asOwner((edit, ctx) => edit.setMachine({ machine: device, rule: { receives: "on" } }, ctx));
			await update();
			await eventually("the change", async () => (await changed()).includes(device));
			const rows = await listed();
			assert.ok(rows.every(({ alsoAs }) => alsoAs.length === 0));
			const config = await asOwner(async (edit) => edit.config.value);
			assert.deepEqual(
				[config.machines[ovh]!.receives, config.machines[ovh]!.maxSessions, config.machines[ovh]!.priority],
				["on", 3, "high"],
			);
			assert.equal(config.machines[ovh]!.minRamGb, 2);
			assert.equal(config.machines[mac]!.receives, "never");
			assert.equal(config.machines[device]!.receives, "off");
			assert.equal(config.machines[device]!.maxSessions, 5);
			assert.equal(config.separateVerifier, true);
			assert.deepEqual(config.repos, [{ repo: "acme/tienda", machines: { [ovh]: "low" } }]);
			assert.equal((await opened()).machine, "ovh");
		});
	},
);

it(
	"from 0.2.1: the settings stay, and who still holds that version is told no where there is no room",
	{
		skip: without("52f1c71"),
	},
	async () => {
		await from("52f1c71", async (update) => {
			const mini = await machine("mini", { ramGb: 1 });
			await writeDispatch({ machines: { mini: { roles: ["worker"] } } });
			assert.equal((await listed()).find(({ name }) => name === "mini")!.rule.receives, "on");
			await allow(mini, { priority: "high" }).catch(() =>
				asOwner((edit, ctx) => edit.setMachine({ machine: mini, rule: { priority: "high" } }, ctx)),
			);
			await update();
			// Its own file gave no minimum: the usual one holds from now on.
			const now = (await listed()).find(({ name }) => name === "mini")!;
			assert.deepEqual([now.rule.priority, now.rule.minRamGb], ["high", 1.5]);
			assert.equal((await ask()).opened, "queued");
			through(BalancerKindV6 as unknown as typeof BalancerKind);
			assert.equal((await ask()).opened, "no");
			assert.equal("promisedGb" in (await listed()).find(({ name }) => name === "mini")!.measured!, false);
			const file = await asOwner(async (edit) => edit.file.value);
			assert.deepEqual(file!.dispatch!.machines, [{ name: "mini", roles: ["worker"], maxSessions: null }]);
		});
	},
);
