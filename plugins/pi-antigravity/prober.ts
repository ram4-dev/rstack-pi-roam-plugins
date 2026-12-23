// What each harness is on each machine, asked on the machines themselves and kept in memory: machines and harnesses
// each on their own, so a slow or offline one never holds the others, and the last answer serves until it is old.
import {
	awaitWithContext,
	BACKGROUND_CONTEXT,
	type Host,
	type PiRoamPrincipal,
	reportError,
	withAbortSignal,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { ModelInfo } from "@earendil-works/pi-roam/v1/providers";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { type MachineKeep, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { type Answer, ask, type Runs } from "./cli/ask.ts";
import { CLIS } from "./cli/all.ts";
import { type HarnessThere, infoOf, type Listed } from "./contract.ts";
import { HARNESSES, type HarnessFacts, type HarnessId } from "./harnesses.ts";

/** A machine to ask, reached as the server does in `workspace`: whoever asks has checked that its asker may use it. */
export type Asked = { readonly machine: MachineId; readonly workspace: WorkspaceId };

/** How the prober reaches a machine: its environment, or none (`reason`: a kind it can't run on). */
export type Reach = (asked: Asked, signal: AbortSignal) => Promise<Runs>;

type Kept = { readonly at: number; readonly status: HarnessThere["status"]; readonly answer: Answer | undefined };

const REACH_MS = 20_000;
/** Longer than the command's own limit, for a machine that stops answering meanwhile. */
const ASK_MS = 45_000;
/** How long an answer serves: one that says no is asked again soon, since a person may just have signed in. */
const READY_MS = 10 * 60_000;
const NOT_READY_MS = 20_000;

export class Prober {
	readonly #reach: Reach;
	readonly #told: (line: string) => void;
	readonly #kept = new Map<string, Kept>();
	readonly #asking = new Map<string, Promise<void>>();
	readonly #listeners = new Set<() => void>();
	#version = 0;

	/** `told` hears each change of what a harness is on a machine, for the log. */
	constructor(reach: Reach, told: (line: string) => void = () => {}) {
		this.#reach = reach;
		this.#told = told;
	}

	/** Moves with each change. */
	get version(): number {
		return this.#version;
	}

	/** Tells `changed` of each change until the stop it answers. */
	listen(changed: () => void): () => void {
		this.#listeners.add(changed);
		return () => void this.#listeners.delete(changed);
	}

	/** Asks what is old of `harnesses` on `machines` (`force`: all of it), until each has answered or its time is up. */
	async probe(machines: readonly Asked[], harnesses: readonly HarnessFacts[] = HARNESSES, force = false): Promise<void> {
		await Promise.all(
			machines.map(async (asked) => {
				const due = harnesses.filter(({ id }) => force || this.#isOld(asked.machine, id));
				if (due.length === 0) return;
				const waits = due.flatMap(({ id }) => this.#asking.get(keyOf(asked.machine, id)) ?? []);
				const fresh = due.filter(({ id }) => !this.#asking.has(keyOf(asked.machine, id)));
				if (fresh.length > 0) {
					const env = this.#timed(REACH_MS, (signal) => this.#reach(asked, signal));
					for (const facts of fresh) {
						const key = keyOf(asked.machine, facts.id);
						const asking = this.#ask(asked.machine, facts, env).finally(() => this.#asking.delete(key));
						this.#asking.set(key, asking);
						waits.push(asking);
					}
				}
				await Promise.all(waits);
			}),
		);
	}

	#isOld(machine: MachineId, harness: HarnessId): boolean {
		const kept = this.#kept.get(keyOf(machine, harness));
		return kept === undefined || Date.now() - kept.at > (kept.status === "ready" ? READY_MS : NOT_READY_MS);
	}

	/** Never rejects: what goes wrong is the machine's answer. */
	async #ask(machine: MachineId, facts: HarnessFacts, env: Promise<Runs>): Promise<void> {
		const key = keyOf(machine, facts.id);
		let status: Kept["status"];
		let answer: Answer | undefined;
		try {
			const runs = await env;
			answer = await this.#timed(ASK_MS, (signal) =>
				ask(CLIS[facts.id], runs, "models", withAbortSignal(signal, BACKGROUND_CONTEXT)),
			);
			status = answer.status;
		} catch {
			status = "offline";
		}
		// What it offered before stays known while it is away or slow: a session's chosen model isn't gone for that.
		const before = this.#kept.get(key)?.answer;
		if (before !== undefined && (answer === undefined || (answer.status === "failed" && answer.models.length === 0)))
			answer = { ...(answer ?? before), models: before.models };
		if (this.#kept.get(key)?.status !== status) {
			const { version = "", detail = "", models = [] } = answer ?? {};
			this.#told(`${facts.name} on ${machine}: ${status} ${version} ${models.length} models ${detail}`.trimEnd());
		}
		this.#kept.set(key, { at: Date.now(), status, answer });
		this.#version++;
		for (const changed of this.#listeners) changed();
	}

	async #timed<T>(ms: number, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
		const signal = AbortSignal.timeout(ms);
		return awaitWithContext(work(signal), withAbortSignal(signal, BACKGROUND_CONTEXT));
	}

	/** What is known of `machine`: when it was last asked, and its harnesses in the picker's order. */
	there(machine: MachineId): { readonly at: number; readonly harnesses: HarnessThere[] } {
		let at = 0;
		const harnesses = HARNESSES.flatMap(({ id }): HarnessThere[] => {
			const kept = this.#kept.get(keyOf(machine, id));
			if (kept === undefined) return [];
			at = Math.max(at, kept.at);
			const { status, answer } = kept;
			return [
				{
					harness: id,
					status,
					detail: status === "failed" ? (answer?.detail ?? "") : "",
					version: answer?.version ?? "",
					models: (answer?.models ?? []).map((model) => model.id as HarnessThere["models"][number]),
				},
			];
		});
		return { at, harnesses };
	}

	/** Every model of `facts`' harness on any machine asked, once each. */
	models(facts: HarnessFacts): ModelInfo[] {
		const all = new Map<string, Listed>();
		for (const [key, { answer }] of this.#kept)
			if (key.endsWith(`\n${facts.id}`)) for (const model of answer?.models ?? []) if (!all.has(model.id)) all.set(model.id, model);
		return [...all.values()].map((model) => infoOf(facts, model));
	}

	/** When a machine last answered about `harness`; 0: none has. */
	answeredAt(harness: HarnessId): number {
		let at = 0;
		for (const [key, kept] of this.#kept)
			if (key.endsWith(`\n${harness}`) && kept.status !== "offline") at = Math.max(at, kept.at);
		return at;
	}
}

const keyOf = (machine: MachineId, harness: HarnessId) => `${machine}\n${harness}`;

/** Reaches machines through the server's kept connections. */
export function reachThrough(server: () => { readonly host: Pick<Host<PiRoamPrincipal>, "root">; readonly keep: MachineKeep }): Reach {
	return async ({ machine, workspace }, signal) => {
		const { host, keep } = server();
		const reached = await host.root(
			async (root) => reachMachine(await root.get(Things, {}), keep, workspace, machine, root),
			withAbortSignal(signal, BACKGROUND_CONTEXT),
		);
		if (reached === undefined) throw new Error("harnesses: the machine can't be reached");
		if (reached.platform !== "posix")
			return { exec: async () => ({ ok: false, error: new Error("harnesses run on macOS and Linux") }) };
		return reached.env as unknown as Runs;
	};
}

export const report = (what: string) => (error: unknown) => reportError(`harnesses: ${what}`, error, BACKGROUND_CONTEXT);
