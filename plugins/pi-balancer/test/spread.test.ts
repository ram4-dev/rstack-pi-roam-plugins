// Sessions a person makes with no machine chosen, on a real server with machines of the test's own.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	idOf,
	sessionOf,
	ThingsList,
	until,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { SessionDefaultsKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { startOn } from "../spread.ts";
import { workplaceOf } from "../taken.ts";
import {
	allow,
	asAgents,
	asker,
	asOwner,
	asServer,
	close,
	eventually,
	folder,
	home,
	machine,
	open,
	owner,
	restart,
	start,
	t,
	writeDispatch,
} from "./world.ts";

beforeEach(() => start());
afterEach(close);

const defaults = () =>
	asServer(async (ctx) => {
		const pi = await (await ctx.get(Things, {})).pi({}, ctx);
		const { list } = await ctx.get(ThingsList, { workspace: pi, kind: SessionDefaultsKind.name, from: "" });
		const { rows } = await until(list, (all) => all.rows.length > 0, ctx);
		const thing = idOf(SessionDefaultsKind, rows[0]!)!;
		return withTicks(await ctx.get(SessionDefaultsKind.contract, { workspace: pi, thing }), "edit")!.defaults.value
			.location;
	});
const startsOn = (id: string | null) =>
	eventually(`starts on ${id}`, async () => {
		const location = await defaults();
		return (location?.kind === "scratch" ? location.machine : null) === id;
	});

it("start on the machine with room, whatever its roles, until it is switched off", async () => {
	const mac = await machine("mac");
	await allow(mac, { roles: ["validation"] });
	await startsOn(mac);
	const made = await t.host.root(
		async (ctx) => {
			const pi = await asServer(async (root) => (await root.get(Things, {})).pi({}, root));
			const make = withTicks(await ctx.get(Workspace, { workspace: pi }), "make")!;
			return make.makeWorkspace({ kind: SessionWorkspace.name, name: "Mine", input: { model: null } }, ctx);
		},
		context,
		{ principal: owner },
	);
	const at = await asServer((ctx) => workplaceOf(sessionOf(made.workspace), ctx));
	assert.equal(at?.machine, mac);
	await asOwner((edit, ctx) => edit.setSpread({ on: false }, ctx));
	assert.equal(await defaults(), null);
});

it("start on a full machine rather than nowhere, never on an excluded one", async () => {
	const patio = await machine("patio");
	await allow(patio, { receives: "never" });
	const full = await machine("full", { waiting: 90, ramGb: 0.5 });
	await allow(full);
	await startsOn(full);
});

it("start elsewhere while the machine is busy by what a person said of it, with rstack's file too", async () => {
	const mac = await machine("mac", { cpuPercent: 62, ramGb: 5.8 });
	const other = await machine("other", { cpuPercent: 90, ramGb: 2 });
	await writeDispatch({ machines: { mac: { roles: ["validation"] }, other: { roles: ["worker"] } } });
	// The first look comes 5 s after a start, maybe before the file; the next one a minute later.
	await restart();
	await startsOn(mac);
	const when = { cpuPercent: 50, ramGb: 7 };
	const rules = () => asOwner(async (edit) => edit.busy.value);
	await asOwner((edit, ctx) => edit.setBusy({ machine: mac, when }, ctx));
	assert.deepEqual(await rules(), { [mac]: when });
	const { machines } = await asAgents(asker, (use, ctx) => use.machines({ workspace: home }, ctx));
	const why = "busy: CPU at 62% (over 50%) and 5.8 GB of RAM available (under 7)";
	assert.equal(machines.find(({ name }) => name === "mac")!.why, why);
	assert.deepEqual((await open({ machine: "mac" })).discarded, [{ machine: "mac", why }]);
	// It is kept, and the next look moves them.
	await restart();
	await startsOn(other);
	assert.deepEqual(await rules(), { [mac]: when });
	await asOwner((edit, ctx) => edit.setBusy({ machine: mac, when: { cpuPercent: null, ramGb: null } }, ctx));
	assert.deepEqual(await rules(), {});
	await restart();
	await startsOn(mac);
});

it("leave a folder a person set in the defaults", async () => {
	const taller = await machine("taller");
	const set = { kind: "folder", location: { machine: taller, folder } } as const;
	await asServer(async (ctx) => {
		const pi = await (await ctx.get(Things, {})).pi({}, ctx);
		const { list } = await ctx.get(ThingsList, { workspace: pi, kind: SessionDefaultsKind.name, from: "" });
		const { rows } = await until(list, (all) => all.rows.length > 0, ctx);
		const thing = idOf(SessionDefaultsKind, rows[0]!)!;
		const held = withTicks(await ctx.get(SessionDefaultsKind.contract, { workspace: pi, thing }), "edit")!;
		await held.setFields({ location: set }, ctx);
		await startOn(taller, ctx);
	});
	assert.deepEqual(await defaults(), set);
});
