// Where a crew session goes: the machines its owner and its agents may work on, by id or by a name only one has.

import {
	awaitWithContext,
	type Context,
	type Ctx,
	foldName,
	forbidden,
	type Host,
	idOf,
	invalid,
	type PersonId,
	type PiRoamPrincipal,
	type SessionId,
	type Static,
	ThingsList,
	until,
	type WorkspaceId,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { type MachineId, type MachineRow, Machines, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import {
	type MachineHost,
	type MachineKeep,
	placedLocation,
	reachMachine,
} from "@earendil-works/pi-roam/v1/server/environments";
import { nearestDefaults } from "@earendil-works/pi-roam/v1/server/sessions";
import { AgentKind, type LocationChoiceInput, type LocationChoiceOrNull } from "@earendil-works/pi-roam/v1/sessions";
import type { PlaceAsked } from "./contract.ts";

type Root = Ctx<PiRoamPrincipal>;
type Row = Static<typeof MachineRow>;

/** What a captain's calls act with: its place, its owner, and the server's values. */
export type Desk = {
	readonly home: WorkspaceId;
	readonly owner: PersonId;
	readonly host: Pick<Host<PiRoamPrincipal>, "root">;
	readonly keep: MachineKeep;
};

/** The longest a machine may take to connect and answer. */
const REACH_MS = 15_000;

/** Runs `work` for at most `most`; what goes on after that is left alone. */
export async function inTime<T>(
	work: (context: Context) => Promise<T>,
	root: Root,
	most: number = REACH_MS,
): Promise<T> {
	const signal = AbortSignal.timeout(most);
	const context = withAbortSignal(signal, root);
	try {
		return await awaitWithContext(work(context), context);
	} catch (error) {
		if (signal.aborted) throw new Error(`no answer in ${most / 1_000} s`);
		throw error;
	}
}

export const why = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** The machines the owner sees at the captain's place. */
export function machinesHere({ home, owner, host }: Desk, context: Context): Promise<readonly Row[]> {
	return host.root(
		async (ctx) => {
			const watch = await (await ctx.get(Machines, { workspace: home })).machines.watch(ctx);
			await watch.stop();
			return watch.value.rows;
		},
		context,
		{ principal: { kind: "person", person: owner, name: "" } },
	);
}

export const workable = (row: Row) => row.access === "use" && row.agentsWork;
export const named = (rows: readonly Row[], name: string) =>
	rows.filter((row) => foldName(row.name) === foldName(name));

/** The machine `asked` names, by id or by a name only one has. */
export function machineNamed(rows: readonly Row[], asked: string): Row {
	const byId = rows.find((row) => row.machine === asked);
	const found = byId === undefined ? named(rows, asked) : [byId];
	if (found.length === 1) return found[0]!;
	throw invalid(
		"args",
		found.length === 0
			? `collies: no machine here is named or has the id "${asked}". These can be used: ` +
					`${rows
						.filter(workable)
						.map((row) => row.name)
						.join(", ")}`
			: `collies: ${found.length} machines here are named "${asked}": give the id of one`,
	);
}

export async function reached(desk: Desk, machine: MachineId, root: Root, context: Context): Promise<MachineHost> {
	const host = await reachMachine(await root.get(Things, {}), desk.keep, desk.home, machine, context);
	if (host === undefined) throw new Error("it can't be reached from here");
	return host;
}

/** Where a captain's sessions start when none is asked, and the machine of it (`""`: none). */
export async function usualPlace(
	home: WorkspaceId,
	root: Root,
): Promise<{ readonly preset: LocationChoiceOrNull; readonly machine: string }> {
	const { location: preset } = await nearestDefaults(home, root);
	if (preset === null) return { preset, machine: (await root.get(OneThing, { kind: ThisDevice.name })).thing.value };
	return { preset, machine: preset.kind === "folder" ? preset.location.machine : preset.machine };
}

/**
 * Finds and checks where `asked` puts a session, making nothing; refused in words. `undefined`: nothing asked, so
 * where the captain's sessions start.
 */
export async function locationFor(desk: Desk, asked: PlaceAsked, root: Root): Promise<LocationChoiceInput | undefined> {
	if (asked.machine === undefined && asked.folder === undefined) return undefined;
	const usual = await usualPlace(desk.home, root);
	const row = machineNamed(await machinesHere(desk, root), asked.machine ?? usual.machine);
	const { machine, name } = row;
	if (!workable(row))
		throw forbidden(`collies: a session can't work on "${name}": you or its agents have no access to it here`);
	try {
		return await inTime(async (context) => {
			await reached(desk, machine, root, context);
			if (asked.folder !== undefined)
				return {
					kind: "folder",
					location: await placedLocation(desk.home, { machine, folder: asked.folder }, root, context),
				};
			return usual.preset !== null && machine === usual.machine ? usual.preset : { kind: "scratch", machine };
		}, root);
	} catch (error) {
		root.abortSignal?.throwIfAborted();
		throw invalid("args", `collies: "${name}" can't take a session now: ${why(error)}`);
	}
}

/** The machine a session's main conversation works on now; `null`: none. */
export async function machineOf(session: SessionId, root: Root): Promise<MachineId | null> {
	const { list } = await root.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "here" });
	const { rows } = await until(list, (all) => all.rows.length > 0, root);
	const thing = idOf(AgentKind, rows[0]!)!;
	const agent = await root.get(AgentKind.contract, { workspace: session, thing });
	return agent.location.value?.machine ?? null;
}
