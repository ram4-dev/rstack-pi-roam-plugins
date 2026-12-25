// What a session has running on the machine, and ending it: its turns there, and the programs and terminals that its agents
// surely started. What may be a person's is told, and never touched.

import { idOf, isChordError, reportError, type SessionId, ThingsList, until } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { AgentKind, SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import type { Live } from "./contract.ts";
import { each, over, within, words } from "./limits.ts";
import { Processes, type Seen } from "./processes.ts";
import type { Roles, Root } from "./roles.ts";
import { MachineTerminals, SessionTerminals } from "./terminals.ts";

export type Terminal = Live & { readonly kept: string; readonly session: string };

export class Running {
	readonly #runtime: () => ServerRuntime;
	readonly #roles: Roles;
	readonly #processes = new Processes();

	constructor(runtime: () => ServerRuntime, roles: Roles) {
		this.#runtime = runtime;
		this.#roles = roles;
	}

	async #workers(root: Root): Promise<ReadonlyMap<string, number>> {
		const state = (await within("the workers", this.#runtime().runner(root)))?.state() ?? {};
		return new Map(Object.entries(state).flatMap(([session, now]) => ("pid" in now ? [[session, now.pid]] : [])));
	}

	async look(root: Root): Promise<Seen> {
		return within("the programs", this.#processes.look(await this.#workers(root)));
	}

	/** This Pi's terminals that run on the machine; `undefined`: they can't be asked for. */
	async terminals(root: Root): Promise<readonly Terminal[] | undefined> {
		const { pi, device } = this.#roles;
		try {
			return await this.#roles.asOwner("the terminals", async (own) => {
				const held = await own.get(MachineTerminals, { workspace: pi, machine: device as MachineId });
				const running = (await until(held.terminals, () => true, own)).rows.filter((row) => row.exitCode === null);
				const theirs = new Set<string>();
				// Who opened each is known by its session alone; not known, it is nobody's for certain.
				for (const session of new Set(
					running.flatMap(({ owner }) => (owner.kind === "session" ? [owner.session] : [])),
				))
					await within(
						"a session's terminals",
						(async () => {
							const { terminals } = await own.get(SessionTerminals, { session });
							for (const { number, opener, location } of (await until(terminals, () => true, own)).rows)
								if (opener.kind === "agent" && location.machine === device) theirs.add(`${session} ${number}`);
						})(),
						2_000,
					).catch(() => undefined);
				return running.map(({ kept, owner, name, number, folder, startedAt }) => ({
					...{ id: `t:${kept}`, kept, kind: "terminal" as const, since: startedAt },
					...{ session: owner.kind === "session" ? owner.session : "", folder: folder ?? "" },
					name: name !== "" ? name : number === undefined ? "" : String(number),
					sure: owner.kind === "session" && theirs.has(`${owner.session} ${number}`),
				}));
			});
		} catch (error) {
			if (!over(root)) reportError("server access: the machine's terminals can't be read", error, root);
			return undefined;
		}
	}

	#close(those: readonly Terminal[]): Promise<unknown> {
		const { pi, device } = this.#roles;
		return this.#roles.asOwner("the terminals", async (own) => {
			const held = await own.get(MachineTerminals, { workspace: pi, machine: device as MachineId });
			for (const { kept } of those) await held.kill({ kept }, own);
		});
	}

	/** The conversations of `session` that work on the machine. */
	here(session: SessionId) {
		const { device } = this.#roles;
		return this.#roles.asServer("the session", async (own) => {
			const { list } = await own.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "here" });
			const { rows } = await until(list, (all) => all.rows.length > 0, own);
			const agent = await own.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, rows[0]!)! });
			const main = (await until(agent.location, () => true, own))?.machine === device;
			const others = (await until(agent.conversations, () => true, own)).rows.flatMap(
				({ conversation, location }) => (location?.machine === device ? [conversation] : []),
			);
			return { any: main || others.length > 0, others, main };
		});
	}

	async #stop(session: SessionId): Promise<void> {
		const { others, main } = await this.here(session);
		if (!main && others.length === 0) return;
		await this.#roles.asServer("the session", async (own) => {
			const control = await own.get(SessionControl, { session });
			if (main) await control.stop({}, own);
			for (const conversation of others) await control.stop({ conversation }, own);
		});
	}

	/**
	 * Ends what `sessions` run; answers whose didn't, and why. `turns`: also their turns. One that was just born keeps its
	 * own: its person's first message is answered, without the machine.
	 */
	async end(sessions: readonly SessionId[], turns: boolean, root: Root): Promise<ReadonlyMap<string, string>> {
		const trouble = new Map<string, string>();
		const asked = new Set<string>(sessions);
		const workers = await this.#workers(root);
		const programs = async () => {
			const { of } = await this.look(root);
			// Each apart: one that doesn't want to end keeps nobody else's running.
			await Promise.all([...of].map(([session, those]) => (asked.has(session) ? this.#processes.end(those) : null)));
		};
		await Promise.all([
			// One without a worker runs nothing, and asking it would start one.
			each(turns ? sessions.filter((session) => workers.has(session)) : [], (session) =>
				this.#stop(session).catch((error) => {
					if (!isChordError(error, "gone")) trouble.set(session, words(error));
				}),
			),
			programs(),
		]);
		// What a turn began until it stopped.
		await programs();
		const terminals = (await this.terminals(root))?.filter(({ session, sure }) => sure && asked.has(session)) ?? [];
		if (terminals.length > 0)
			await this.#close(terminals).catch((error) => {
				for (const { session } of terminals) trouble.set(session, words(error));
			});
		return trouble;
	}

	/** Ends the one thing that `id` names, if it is still there; answers its program's name. */
	async endOne(id: string, root: Root): Promise<string | undefined> {
		const { of, nobodys } = await this.look(root);
		const those = [...nobodys, ...[...of.values()].flat()].filter((one) => one.id === id);
		const terminals = ((await this.terminals(root)) ?? []).filter((one) => one.id === id);
		if (those.length > 0) await this.#processes.end(those);
		if (terminals.length > 0) await this.#close(terminals);
		return [...those, ...terminals][0]?.name.split(" ")[0];
	}
}
