// The machines of this Pi and what each told when last measured. A measure serves for 30 seconds; asking many waits
// only so long for the slowest, which is out of that decision alone.

import {
	awaitWithContext,
	BACKGROUND_CONTEXT,
	type Context,
	type Ctx,
	type Host,
	type PiRoamPrincipal,
	type Static,
	type WorkspaceId,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { type MachineId, type MachineRow, Machines } from "@earendil-works/pi-roam/v1/environments";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { type MachineKeep, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { measure, outputOf, type Told } from "./measure.ts";

type Root = Ctx<PiRoamPrincipal>;
export type Row = Static<typeof MachineRow>;
/** The server's values the balancer acts with, read at each use. */
export type Server = {
	readonly host: Pick<Host<PiRoamPrincipal>, "root">;
	readonly keep: MachineKeep;
	readonly home: string;
};

const ONE_MS = 8_000;
const ALL_MS = 10_000;
const SERVES_MS = 30_000;
/** How often a machine not measured for itself is asked who it is. */
const WHO_MS = 10 * 60_000;

export const why = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Runs `work` for at most `ms`; what goes on after that is left alone. */
export async function inTime<T>(ms: number, work: (context: Context) => Promise<T>, parent: Context): Promise<T> {
	const signal = AbortSignal.timeout(ms);
	const context = withAbortSignal(signal, parent);
	try {
		return await awaitWithContext(work(context), context);
	} catch (error) {
		if (signal.aborted) throw new Error(`no answer in ${ms / 1_000} s`);
		throw error;
	}
}

/** The machines `principal` is let in on at `workspace`. */
export function rowsFor({ host }: Server, principal: PiRoamPrincipal, workspace: WorkspaceId, context: Context) {
	return host.root(
		async (ctx): Promise<readonly Row[]> => {
			const watch = await (await ctx.get(Machines, { workspace })).machines.watch(ctx);
			await watch.stop();
			return watch.value.rows;
		},
		context,
		{ principal },
	);
}

/** Every machine living in Pi itself, as its owner sees them. */
export async function rowsOfPi(server: Server, root: Root): Promise<readonly Row[]> {
	const things = await root.get(Things, {});
	const [workspace, person] = await Promise.all([things.pi({}, root), things.owner({}, root)]);
	return rowsFor(server, { kind: "person", person, name: "" }, workspace, root);
}

export type Read = { readonly told: Told | null; readonly problem: string | null; readonly at: number };

export class Gauge {
	readonly #reads = new Map<MachineId, Read>();
	/** What each machine told, the last time it answered this server: nothing of before its start. */
	readonly #who = new Map<MachineId, Told>();
	readonly #asking = new Map<MachineId, Promise<Read>>();

	/**
	 * What each of `machines` told, asked again when that is older than 30 seconds; `others` are asked only who they
	 * are, and seldom again.
	 */
	async read(
		server: Server,
		workspace: WorkspaceId,
		machines: readonly MachineId[],
		others: readonly MachineId[],
		root: Root,
	): Promise<ReadonlyMap<MachineId, Read>> {
		const now = Date.now();
		const due = (id: MachineId, ms: number) => {
			const read = this.#reads.get(id);
			return read === undefined || now - read.at > ms;
		};
		const ask = [
			...machines.filter((id) => due(id, SERVES_MS)),
			...others.filter((id) => !machines.includes(id) && due(id, WHO_MS)),
		];
		const asked = Promise.all(ask.map((id) => this.#ask(server, workspace, id)));
		await inTime(ALL_MS, () => asked, root).catch(() => root.abortSignal?.throwIfAborted());
		const answers = new Map<MachineId, Read>();
		for (const id of [...machines, ...others]) {
			const read = this.#reads.get(id);
			const late = read === undefined || Date.now() - read.at > SERVES_MS + ALL_MS;
			if (!late) answers.set(id, read);
			else if (machines.includes(id)) answers.set(id, { told: null, problem: "no answer in time", at: now });
		}
		return answers;
	}

	/** What each machine that answered this server last told. */
	who(): ReadonlyMap<MachineId, Told> {
		return this.#who;
	}

	/** What `script` says on machine `id`, reached from `workspace`. */
	run({ host, keep }: Server, workspace: WorkspaceId, id: MachineId, script: string, root: Root): Promise<string> {
		return host.root(
			(ctx) =>
				inTime(
					ONE_MS,
					async (context) => {
						const machine = await reachMachine(await ctx.get(Things, {}), keep, workspace, id, context);
						if (machine === undefined) throw new Error("it can't be reached");
						return outputOf(machine, script, context);
					},
					ctx,
				),
			root,
		);
	}

	/** One question at a time per machine, whoever waits. */
	#ask(server: Server, workspace: WorkspaceId, id: MachineId): Promise<Read> {
		const going = this.#asking.get(id);
		if (going !== undefined) return going;
		const asking = server.host
			.root(
				(ctx) =>
					inTime(
						ONE_MS,
						async (context) => {
							const host = await reachMachine(await ctx.get(Things, {}), server.keep, workspace, id, context);
							if (host === undefined) throw new Error("it can't be reached");
							return measure(host, context);
						},
						ctx,
					),
				// Its answer serves every asker: the first one leaving doesn't end it.
				BACKGROUND_CONTEXT,
			)
			.then(
				(told): Read => ({ told, problem: null, at: Date.now() }),
				(error): Read => ({ told: null, problem: why(error), at: Date.now() }),
			)
			.then((read) => {
				this.#reads.set(id, read);
				if (read.told !== null) this.#who.set(id, read.told);
				this.#asking.delete(id);
				return read;
			});
		this.#asking.set(id, asking);
		return asking;
	}
}
