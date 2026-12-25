// Takes the machine back from a session's agents, gives it and lends it, and sees that what was taken stays taken. Who
// may use it is always Pi's answer: this only writes roles, as the owner, and reads what comes of it.
//
// A session loses Work on This device by a row of its own on that machine (`none`), which nothing but Admin of all of
// Pi passes. New sessions are born with Work, so what must not have it is taken from each as it shows up.

import {
	type Ctx,
	idOf,
	invalid,
	isChordError,
	type PersonId,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	reportError,
	SelectionList,
	type SessionId,
	ShareList,
	sessionOf,
	type ThingId,
	ThingsList,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { callerKey, OneThing, type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentKind, SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { type AgentRow, type Live, LOAN_MS, type LogRow, type Preview, type View } from "./contract.ts";
import { accessPlugin } from "./plugin.ts";
import { canLook, Processes, type Running, type Seen } from "./processes.ts";
import { type Before, type Choice, type Kept, Store } from "./store.ts";
import { MachineTerminals } from "./terminals.ts";

type Root = Ctx<PiRoamPrincipal>;
type Note = Pick<LogRow, "act" | "who" | "name">;
export type By = { readonly person: PersonId; readonly name: string };
type Row = { session: SessionId; name: string; parent: WorkspaceId; working: boolean };
type Terminal = Live & { readonly kept: string; readonly session: string };
/** How one is Admin of all of Pi: by a role, with these plugin roles; or for a while. */
type Has = { readonly role: boolean; readonly lent: boolean; readonly extras: readonly string[] };
type Device = { readonly pi: WorkspaceId; readonly device: ThingId };

/** Every session of this Pi that isn't archived. */
export const AllSessions = accessPlugin.selection("sessions", {
	kinds: [SessionWorkspace],
	depth: "everything",
	sort: [],
});

/** A collie's place (`ram4.captains`): its first session is the collie, which opens the others there. */
const COLLIE_PLACE = "ram4.captains.captain";
/** How long Pi waits for a worker, or a machine, that doesn't answer. */
const PATIENCE_MS = 10_000;

const NOBODY: View["everyone"] = { at: 0, newOnes: "all", admins: [], stay: [], raised: false };
export const EMPTY: View = {
	...{
		ready: false,
		newOnes: "all",
		everyone: NOBODY,
		agents: [],
		loose: [],
		seesPrograms: canLook,
		seesTerminals: true,
	},
	...{ plugins: [], log: [], trouble: "" },
};

const words = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 300);
/** When a session was made: its id is a UUIDv7, which begins with it. */
export const madeAt = (session: string): number => Number.parseInt(session.replaceAll("-", "").slice(0, 12), 16) || 0;

async function within<T>(what: string, work: Promise<T>): Promise<T> {
	let timer: NodeJS.Timeout | undefined;
	try {
		return await Promise.race([
			work,
			new Promise<never>((_resolve, reject) => {
				timer = setTimeout(() => reject(new Error(`${what} did not answer`)), PATIENCE_MS);
			}),
		]);
	} finally {
		clearTimeout(timer);
	}
}

export class Guard {
	readonly #runtime: () => ServerRuntime;
	readonly #processes = new Processes();
	readonly #listeners = new Set<() => void>();
	#queue: Promise<unknown> = Promise.resolve();
	/** Those whose programs are being ended now. */
	readonly #halting = new Set<SessionId>();
	#places = new Map<WorkspaceId, { name: string; kind: string }>();

	constructor(runtime: () => ServerRuntime) {
		this.#runtime = runtime;
	}

	/** Tells `listener` when something here changed; answers how to stop. */
	listen(listener: () => void): () => void {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	}

	#changed(): void {
		for (const listener of this.#listeners) listener();
	}

	/** One at a time: a cut and a loan of the same session never cross. */
	#inTurn<T>(work: () => Promise<T>): Promise<T> {
		const turn = this.#queue.then(work, work);
		this.#queue = turn.catch(() => undefined);
		return turn.finally(() => this.#changed());
	}

	/** `fn` as the machine's owner, whom this Pi never locks out: the one who may write a role on its machine. */
	async #asOwner<T>(fn: (root: Root) => Promise<T>, root: Root): Promise<T> {
		const person = await (await root.get(Things, {})).owner({}, root);
		return this.#runtime().host.root(fn, root, { principal: { kind: "person", person, name: "" } }) as Promise<T>;
	}

	async #device(root: Root): Promise<Device> {
		const pi = await (await root.get(Things, {})).pi({}, root);
		const { thing } = await root.get(OneThing, { kind: ThisDevice.name });
		return { pi, device: (await until(thing, (id) => id !== "", root)) as ThingId };
	}

	async sessions(root: Root): Promise<readonly Row[]> {
		const list = await root.get(SelectionList, {
			screen: accessPlugin.id("guard"),
			selection: AllSessions.name,
			workspace: PI_WORKSPACE,
		});
		// A page at a time, until it has them all.
		let now = await until(list.list, () => true, root);
		while (now.moreAfter) {
			const had = now.rows.length;
			await list.more(root);
			now = await until(list.list, ({ rows, moreAfter }) => rows.length > had || !moreAfter, root);
		}
		return now.rows.map(({ row, name, parent, attention }) => ({
			session: sessionOf(row as WorkspaceId),
			...{ name, parent, working: attention === "working" },
		}));
	}

	async #may(session: SessionId, device: ThingId, root: Root): Promise<boolean> {
		const answer = await (await root.get(Things, {})).answerOf(
			{ workspace: session, thing: device, callerKey: callerKey({ kind: "worker", session }) },
			root,
		);
		return answer?.ticks.includes("work") === true;
	}

	/** The sessions whose agents are Admin of all of Pi: by a role, or for a while (an elevation). */
	async #admins({ pi, device }: Device, root: Root): Promise<ReadonlyMap<string, Has>> {
		return this.#asOwner(async (own) => {
			const admins = new Map<string, Has>();
			for (const thing of [pi as string as ThingId, device]) {
				const { list } = await own.get(ShareList, { workspace: pi, thing });
				for (const { party, set, elevation, extrasHere } of (await until(list, () => true, own)).rows) {
					if (party.kind !== "agent") continue;
					const under = elevation?.decides === true ? elevation.under : set;
					const now = admins.get(party.session) ?? { role: false, lent: false, extras: [] };
					admins.set(party.session, {
						role: now.role || under === "admin",
						lent: now.lent || elevation !== null,
						extras: thing === device ? now.extras : extrasHere,
					});
				}
			}
			for (const [session, { role, lent }] of admins) if (!role && !lent) admins.delete(session);
			return admins;
		}, root);
	}

	/** The sessions whose agents have a role of their own on the machine, and which. */
	#ownRows({ pi, device }: Device, root: Root): Promise<ReadonlyMap<string, string>> {
		return this.#asOwner(async (own) => {
			const { list } = await own.get(ShareList, { workspace: pi, thing: device });
			const { rows } = await until(list, () => true, own);
			return new Map(
				rows.flatMap(({ party, rowHere, from, set, elevation }) =>
					party.kind === "agent" && rowHere
						? [[party.session, elevation?.decides === true ? elevation.under : from === null ? set : ""] as const]
						: [],
				),
			);
		}, root);
	}

	/**
	 * `session`'s own role on the machine. Pi's lists leave out a row that keeps one out (`none`): it is what is left when
	 * the machine isn't hidden in its place and Pi still doesn't give it.
	 */
	async #rowOf(session: SessionId, own: ReadonlyMap<string, string>, at: Device, root: Root): Promise<string> {
		const row = own.get(session);
		if (row !== undefined) return row;
		if (await this.#may(session, at.device, root)) return "";
		return this.#asOwner(async (person) => {
			const { list } = await person.get(ThingsList, { workspace: session, kind: ThisDevice.name, from: "" });
			const { rows } = await until(list, () => true, person);
			return rows.some(({ thing, hidden }) => thing === at.device && hidden) ? "" : "none";
		}, root);
	}

	/** Writes `session`'s own role on the machine: `none` takes it, `""` leaves what Pi gives every session. */
	#setRow(session: SessionId, { pi, device }: Device, row: string, root: Root): Promise<unknown> {
		return this.#asOwner(async (own) => {
			const share = withTicks(await own.get(Workspace, { workspace: pi }), "share");
			if (share === undefined) throw new Error("Pi's owner has no Share there");
			const party = { kind: "agent", session } as const;
			return row === ""
				? share.unsetRole({ party, thing: device }, own)
				: share.setRole({ party, role: row as "none", thing: device }, own);
		}, root);
	}

	/** Makes `session` Admin of all of Pi again, with the plugin roles (`extras`) it had there. */
	#raise(session: SessionId, { pi }: Device, extras: readonly string[], root: Root): Promise<unknown> {
		return this.#asOwner(async (own) => {
			const share = withTicks(await own.get(Workspace, { workspace: pi }), "share")!;
			const party = { kind: "agent", session } as const;
			await share.setRole({ party, role: "admin" }, own);
			for (const extra of extras) await share.setRoleExtra({ party, extra, on: true }, own);
			return null;
		}, root);
	}

	#lower(session: SessionId, { pi }: Device, has: Has, root: Root): Promise<unknown> {
		return this.#asOwner(async (own) => {
			const share = withTicks(await own.get(Workspace, { workspace: pi }), "share")!;
			const party = { kind: "agent", session } as const;
			if (has.lent) await share.takeBack({ party }, own);
			if (has.role) await share.unsetRole({ party }, own);
			return null;
		}, root);
	}

	async #workers(root: Root): Promise<ReadonlyMap<string, number>> {
		const state = (await this.#runtime().runner(root))?.state() ?? {};
		return new Map(Object.entries(state).flatMap(([session, now]) => ("pid" in now ? [[session, now.pid]] : [])));
	}

	async #look(root: Root): Promise<Seen> {
		return this.#processes.look(await this.#workers(root));
	}

	/** This Pi's terminals that run on the machine; `undefined`: they can't be asked for. */
	async #terminals({ pi, device }: Device, root: Root): Promise<readonly Terminal[] | undefined> {
		try {
			return await within(
				"the terminals",
				this.#asOwner(async (own) => {
					const held = await own.get(MachineTerminals, { workspace: pi, machine: device as MachineId });
					const { rows } = await until(held.terminals, () => true, own);
					return rows.flatMap(({ kept, owner, name, number, folder, startedAt, exitCode }) =>
						exitCode === null
							? [
									{
										...{ id: `t:${kept}`, kept, kind: "terminal" as const, since: startedAt },
										...{ session: owner.kind === "session" ? owner.session : "" },
										name: name !== "" ? name : number === undefined ? "" : String(number),
										folder: folder ?? "",
									},
								]
							: [],
					);
				}, root),
			);
		} catch (error) {
			if (root.abortSignal?.aborted !== true)
				reportError("server access: the machine's terminals can't be read", error, root);
			return undefined;
		}
	}

	#closeTerminals(those: readonly Terminal[], { pi, device }: Device, root: Root): Promise<unknown> {
		return this.#asOwner(async (own) => {
			const held = await own.get(MachineTerminals, { workspace: pi, machine: device as MachineId });
			for (const { kept } of those) await held.kill({ kept }, own);
			return null;
		}, root);
	}

	/** The conversations of `session` that work on the machine. */
	async #conversationsHere(session: SessionId, { device }: Device, root: Root) {
		const { list } = await root.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "here" });
		const { rows } = await until(list, (all) => all.rows.length > 0, root);
		const agent = await root.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, rows[0]!)! });
		const main = (await until(agent.location, () => true, root))?.machine === device;
		const others = (await until(agent.conversations, () => true, root)).rows.filter(
			({ location }) => location?.machine === device,
		);
		return { any: main || others.length > 0, conversations: others.map(({ conversation }) => conversation), main };
	}

	/**
	 * Ends what `sessions` run on the machine: their turns there (`turns`), their programs and their terminals. One that was
	 * just born keeps its turn: its person's first message is answered, without the machine.
	 */
	async #halt(
		sessions: readonly SessionId[],
		turns: boolean,
		at: Device,
		root: Root,
	): Promise<ReadonlyMap<SessionId, string>> {
		const trouble = new Map<SessionId, string>();
		const workers = await this.#workers(root);
		await Promise.all(
			sessions.map(async (session) => {
				// One without a worker runs nothing, and asking it would start one.
				if (!turns || !workers.has(session)) return;
				try {
					await within("the session", this.#stopTurns(session, at, root));
				} catch (error) {
					if (!isChordError(error, "gone")) trouble.set(session, words(error));
				}
			}),
		);
		const asked = new Set<string>(sessions);
		const seen = await this.#look(root);
		await this.#processes.end([...seen.of].flatMap(([session, those]) => (asked.has(session) ? those : [])));
		const terminals = (await this.#terminals(at, root))?.filter(({ session }) => asked.has(session)) ?? [];
		if (terminals.length > 0)
			await this.#closeTerminals(terminals, at, root).catch((error) => {
				for (const { session } of terminals) trouble.set(session as SessionId, words(error));
			});
		return trouble;
	}

	async #stopTurns(session: SessionId, at: Device, root: Root): Promise<void> {
		const { any, conversations, main } = await this.#conversationsHere(session, at, root);
		if (!any) return;
		const control = await root.get(SessionControl, { session });
		if (main) await control.stop({}, root);
		for (const conversation of conversations) await control.stop({ conversation }, root);
	}

	/**
	 * Takes the machine back from `rows`, whose names are for the log; what doesn't come off is said in its choice. Answers
	 * what is left to do: ending what they run. That waits for sessions that may not answer, so it goes out of turn, and
	 * holds up nobody else's cut.
	 */
	async #take(
		rows: readonly Pick<Row, "session" | "name">[],
		{ lower, note, act }: { lower: boolean; note: string; act: LogRow["act"] | null },
		kept: Kept,
		root: Root,
	): Promise<() => Promise<void>> {
		if (rows.length === 0) return async () => undefined;
		const at = await this.#device(root);
		const [admins, own, store] = [
			await this.#admins(at, root),
			await this.#ownRows(at, root),
			await root.get(Store, {}),
		];
		const before = new Map(kept.choices.map((choice) => [choice.session, choice]));
		const now = Date.now();
		const notes: Note[] = [];
		const choices: Choice[] = [];
		// The role first, for all: from then on nothing new begins.
		for (const { session, name } of rows) {
			const old = before.get(session);
			const has = admins.get(session);
			const row = old?.chosen === "cut" ? old.row : await this.#rowOf(session, own, at, root).catch(() => "none");
			let trouble = "";
			let wasAdmin = old?.wasAdmin === true;
			try {
				await this.#setRow(session, at, "none", root);
				if (has !== undefined && lower) {
					await this.#lower(session, at, has, root);
					wasAdmin ||= has.role;
					notes.push({ act: "adminGone", who: note, name });
				}
				if (await this.#may(session, at.device, root)) trouble = has === undefined ? "still" : "admin";
			} catch (error) {
				trouble = words(error);
			}
			const since = old?.chosen === "cut" ? old.since : now;
			choices.push({ session, chosen: "cut", since, until: 0, wasAdmin, row, trouble, unfinished: true });
			if (act !== null && trouble === "") notes.push({ act, who: note, name });
		}
		// Kept before anything is stopped: a Pi that stops here still knows what to finish.
		await store.write({ choices, notes }, root);
		const done = choices.filter(({ trouble }) => trouble === "");
		const taken = done.map(({ session }) => session);
		for (const session of taken) this.#halting.add(session);
		return async () => {
			try {
				const failed = await this.#halt(taken, act !== "bornCut" && act !== "heirCut", at, root).catch(
					(error) => new Map(taken.map((session) => [session, words(error)])),
				);
				await store.finish(
					{ ended: done.map(({ session, since }) => ({ session, since, trouble: failed.get(session) ?? "" })) },
					root,
				);
			} finally {
				for (const session of taken) this.#halting.delete(session);
				this.#changed();
			}
		};
	}

	async cut(session: SessionId, lower: boolean, by: By, root: Root): Promise<void> {
		const end = await this.#inTurn(async () => {
			const kept = await (await root.get(Store, {})).all({}, root);
			const row = (await this.sessions(root)).find((each) => each.session === session);
			return this.#take([row ?? { session, name: "" }], { lower, note: by.name, act: "cut" }, kept, root);
		});
		await end();
	}

	async cutAll(lower: boolean, by: By, root: Root): Promise<void> {
		const end = await this.#inTurn(async () => {
			const store = await root.get(Store, {});
			const now = await store.all({}, root);
			// Taken again while it lasts, what there was before the first time is still what there was.
			if (now.everyoneAt === 0)
				await store.everyone({ at: Date.now(), before: await this.#before(now.choices, root) }, root);
			const kept = await store.all({}, root);
			const rows = await this.sessions(root);
			// One in the archive comes back as it was left: without it too.
			const away = await this.#archived(
				kept.choices.filter(({ chosen }) => chosen !== "cut"),
				root,
			);
			await store.write(
				{
					choices: away.map((choice) => ({ ...choice, chosen: "cut", until: 0, unfinished: false })),
					notes: [{ act: "cutAll", who: by.name, name: "" }],
				},
				root,
			);
			return this.#take(rows, { lower, note: by.name, act: null }, kept, root);
		});
		await end();
	}

	/** What each session has now, chosen here or not. */
	async #before(choices: readonly Choice[], root: Root): Promise<Before[]> {
		const at = await this.#device(root);
		const [rows, admins, own] = [
			await this.sessions(root),
			await this.#admins(at, root),
			await this.#ownRows(at, root),
		];
		const chosen = new Map(choices.map((choice) => [choice.session, choice]));
		const names = new Map(rows.map(({ session, name }) => [session, name]));
		return Promise.all(
			[...new Set([...names.keys(), ...chosen.keys()])].map(async (session): Promise<Before> => {
				const choice = chosen.get(session);
				const has = admins.get(session);
				return {
					...{ session, name: names.get(session) ?? "", chosen: choice?.chosen ?? "free" },
					...{ since: choice?.since ?? 0, until: choice?.until ?? 0, wasAdmin: choice?.wasAdmin === true },
					row:
						choice?.chosen === "cut" || !names.has(session)
							? (choice?.row ?? "")
							: await this.#rowOf(session, own, at, root),
					...{ admin: has?.role === true, extras: has?.extras.join("\n") ?? "", raised: has?.lent === true },
				};
			}),
		);
	}

	/**
	 * Undoes `cutAll`: each session has what it had, and one that a person gave it meanwhile keeps it. One opened
	 * meanwhile is born again, as new ones were before.
	 */
	restore(by: By, root: Root): Promise<void> {
		return this.#inTurn(async () => {
			const store = await root.get(Store, {});
			const kept = await store.all({}, root);
			if (kept.everyoneAt === 0) return;
			const at = await this.#device(root);
			const rows = await this.sessions(root);
			const there = new Set(rows.map(({ session }) => session));
			const admins = await this.#admins(at, root);
			const before = new Map(kept.before.map((each) => [each.session, each]));
			const now = Date.now();
			const notes: Note[] = [{ act: "restored", who: by.name, name: "" }];
			const stay: Choice[] = [];
			const meanwhile: Choice[] = [];
			const back: { choice: Choice; had: Before }[] = [];
			for (const choice of kept.choices) {
				const had = before.get(choice.session);
				if (choice.chosen !== "cut") stay.push(choice);
				else if (had === undefined) meanwhile.push(choice);
				else if (had.chosen === "cut") stay.push({ ...choice, since: had.since, wasAdmin: had.wasAdmin });
				// Its hour went by meanwhile.
				else if (had.chosen === "lent" && had.until <= now) stay.push(choice);
				else back.push({ choice, had });
			}
			for (const choice of meanwhile) {
				const row = rows.find(({ session }) => session === choice.session);
				const cuts = stay.filter(({ chosen }) => chosen === "cut");
				if (kept.newBefore === "chosen" || row === undefined || (await this.#isHeir(row, cuts, rows, root)))
					stay.push(choice);
				else await this.#setRow(choice.session, at, choice.row, root);
			}
			for (const { choice, had } of back) {
				const { session } = choice;
				const { chosen, since, until: end } = had;
				if (there.has(session)) await this.#setRow(session, at, had.row, root);
				// The archive keeps its role as it was: it is given back when it returns (`sweep`).
				else if (had.row !== "none")
					stay.push({
						...{ ...choice, chosen: chosen === "lent" ? "lent" : "given", until: end },
						...{ since: since || madeAt(session), wasAdmin: had.wasAdmin, trouble: "", unfinished: false },
					});
				if (there.has(session) && chosen !== "free")
					stay.push({
						...choice,
						chosen,
						since,
						until: end,
						wasAdmin: had.wasAdmin,
						trouble: "",
						unfinished: false,
					});
			}
			for (const { session, admin, extras, name } of kept.before) {
				if (!admin || !there.has(session) || admins.get(session)?.role === true) continue;
				await this.#raise(session, at, extras === "" ? [] : extras.split("\n"), root);
				notes.push({ act: "adminBack", who: by.name, name });
			}
			await store.over({ choices: stay, notes }, root);
		});
	}

	give(
		session: SessionId,
		{ admin, until: end }: { admin: boolean; until: number },
		by: By,
		root: Root,
	): Promise<void> {
		return this.#inTurn(async () => {
			const at = await this.#device(root);
			const store = await root.get(Store, {});
			const kept = await store.all({}, root);
			const old = kept.choices.find((choice) => choice.session === session);
			const name = (await this.sessions(root)).find((row) => row.session === session)?.name ?? "";
			const notes: Note[] = [{ act: end > 0 ? "lent" : "given", who: by.name, name }];
			const back = admin && old?.wasAdmin === true;
			// Written before the role: a loan that Pi forgot would never end.
			await store.write(
				{
					choices: [
						{
							...{ session, chosen: end > 0 ? "lent" : "given", since: Date.now(), until: end },
							...{ wasAdmin: old?.wasAdmin === true && !back, row: "", trouble: "", unfinished: false },
						},
					],
					notes: back ? [...notes, { act: "adminBack", who: by.name, name }] : notes,
				},
				root,
			);
			// Given on purpose: also to one that had been kept out some other way.
			await this.#setRow(session, at, old === undefined || old.row === "none" ? "" : old.row, root);
			if (back) await this.#raise(session, at, [], root);
		});
	}

	giveAll(by: By, root: Root): Promise<void> {
		return this.#inTurn(async () => {
			const at = await this.#device(root);
			const store = await root.get(Store, {});
			const { choices, everyoneAt } = await store.all({}, root);
			if (everyoneAt > 0) throw invalid("args", "server access: it is taken from everyone: undo that first");
			await store.setNew({ newOnes: "all" }, root);
			const away = new Set((await this.#archived(choices, root)).map(({ session }) => session));
			const owed: Choice[] = [];
			for (const choice of choices) {
				if (choice.chosen !== "cut") continue;
				if (away.has(choice.session)) owed.push({ ...choice, chosen: "given", trouble: "", unfinished: false });
				else await this.#setRow(choice.session, at, choice.row, root);
			}
			await store.forget({ sessions: choices.map(({ session }) => session) }, root);
			await store.write({ choices: owed, notes: [{ act: "newAll", who: by.name, name: "" }] }, root);
		});
	}

	setNew(newOnes: Kept["newOnes"], by: By, root: Root): Promise<void> {
		return this.#inTurn(async () => {
			const store = await root.get(Store, {});
			const kept = await store.all({}, root);
			if (kept.everyoneAt > 0) throw invalid("args", "server access: it is taken from everyone: undo that first");
			if (kept.newOnes === newOnes) return;
			const now = Date.now();
			const known = new Set(kept.choices.map(({ session }) => session));
			// Those there are keep what they have: from here on, one nobody chose for is a new one.
			const there =
				newOnes === "all" ? [] : (await this.sessions(root)).filter(({ session }) => !known.has(session));
			await store.write(
				{
					choices: there.map(({ session }) => ({
						...{ session, chosen: "given", since: madeAt(session) || now, until: 0 },
						...{ wasAdmin: false, row: "", trouble: "", unfinished: false },
					})),
					notes: [{ act: newOnes === "all" ? "newAll" : "newChosen", who: by.name, name: "" }],
				},
				root,
			);
			await store.setNew({ newOnes }, root);
		});
	}

	/** Ends one thing a person pressed in the list, and only what the list shows now. */
	end(id: string, by: By, root: Root): Promise<void> {
		return this.#inTurn(async () => {
			const at = await this.#device(root);
			const seen = await this.#look(root);
			const those: Running[] = [...seen.nobodys, ...[...seen.of.values()].flat()].filter((each) => each.id === id);
			const terminals = id.startsWith("t:") ? ((await this.#terminals(at, root)) ?? []) : [];
			const terminal = terminals.filter((each) => each.id === id);
			if (those.length > 0) await this.#processes.end(those);
			if (terminal.length > 0) await this.#closeTerminals(terminal, at, root);
			const name = [...those, ...terminal][0]?.name.split(" ")[0];
			if (name !== undefined)
				await (await root.get(Store, {})).write(
					{ choices: [], notes: [{ act: "ended", who: by.name, name }] },
					root,
				);
		});
	}

	/**
	 * Sees that things are as they were chosen: ends the loans that are over, takes the machine from new sessions, and
	 * again from one that got it back some other way. Answers when to look next.
	 */
	sweep(root: Root): Promise<number> {
		const look = async (): Promise<number> => {
			const store = await root.get(Store, {});
			const kept = await store.all({}, root);
			const now = Date.now();
			const next = Math.min(...kept.choices.flatMap(({ until: end }) => (end > now ? [end] : [])));
			const cuts = kept.choices.filter(({ chosen }) => chosen === "cut");
			if (kept.newOnes === "all" && kept.choices.length === 0) return next;
			const rows = await this.sessions(root);
			const chosen = new Map(kept.choices.map((choice) => [choice.session, choice]));
			const at = await this.#device(root);
			const over: Row[] = [];
			const born: Row[] = [];
			const heirs: Row[] = [];
			const again: Row[] = [];
			const owed: Choice[] = [];
			for (const row of rows) {
				const choice = chosen.get(row.session);
				if (choice === undefined) {
					if (kept.newOnes === "chosen") born.push(row);
					else if (cuts.length > 0 && (await this.#isHeir(row, cuts, rows, root))) heirs.push(row);
				} else if (this.#halting.has(row.session)) continue;
				else if (choice.chosen === "lent" && choice.until <= now) over.push(row);
				// Given while it was in the archive, which kept the role that takes it.
				else if (choice.chosen !== "cut") {
					if (!(await this.#may(row.session, at.device, root))) owed.push(choice);
				} else {
					const may = await this.#may(row.session, at.device, root);
					// Of one that administers Pi the page tells its person, and nothing more is done to it.
					const told = choice.trouble === "admin" || choice.trouble === "still";
					if (told ? !may : may || choice.unfinished) again.push(row);
				}
			}
			if (owed.length > 0) {
				const own = await this.#ownRows(at, root);
				for (const { session, row } of owed)
					if ((await this.#rowOf(session, own, at, root)) === "none") await this.#setRow(session, at, row, root);
			}
			const finishing = again.filter(({ session }) => chosen.get(session)?.unfinished === true);
			const back = again.filter((row) => !finishing.includes(row));
			for (const [those, act] of [
				[born, "bornCut"],
				[heirs, "heirCut"],
				[over, "loanOver"],
				[back, "cutAgain"],
				[finishing, null],
			] as const) {
				const end = await this.#take(those, { lower: false, note: "", act }, kept, root);
				void end().catch((error) => reportError("server access: what one runs was not ended", error, root));
			}
			// A loan of one in the archive ends there: it comes back without it.
			const away = await this.#archived(
				kept.choices.filter(({ chosen: how, until: end }) => how === "lent" && end <= now),
				root,
			);
			if (away.length > 0)
				await store.write(
					{ choices: away.map((choice) => ({ ...choice, chosen: "cut", until: 0 })), notes: [] },
					root,
				);
			return next;
		};
		const turn = this.#queue.then(look, look);
		this.#queue = turn.catch(() => undefined);
		return turn;
	}

	async #archived(choices: readonly Choice[], root: Root): Promise<readonly Choice[]> {
		if (choices.length === 0) return [];
		const things = await root.get(Things, {});
		const lines = await things.archivedOf({ workspaces: choices.map(({ session }) => session) }, root);
		const away = new Set<string>(lines.flatMap(({ workspace, archived }) => (archived ? [workspace] : [])));
		return choices.filter(({ session }) => away.has(session));
	}

	/** Whether one that may not use the machine could have opened `row` since: it would be a way around. */
	async #isHeir(row: Row, cuts: readonly Choice[], rows: readonly Row[], root: Root): Promise<boolean> {
		const before = cuts.filter(({ since, session }) => since <= madeAt(row.session) && session !== row.session);
		if (before.length === 0) return false;
		const things = await root.get(Things, {});
		const place = await this.#placeOf(row.parent, root);
		if (place.kind === COLLIE_PLACE) {
			const first = rows
				.filter(({ parent }) => parent === row.parent)
				.reduce((a, b) => (madeAt(a.session) <= madeAt(b.session) ? a : b));
			if (before.some(({ session }) => session === first.session)) return true;
		}
		for (const { session } of before) {
			const answer = await things.answerOf(
				{ workspace: row.parent, thing: row.parent, callerKey: callerKey({ kind: "worker", session }) },
				root,
			);
			if (answer?.ticks.includes("make") === true) return true;
		}
		return false;
	}

	/** Whether `session`'s agents may ask to be Admin of `workspace`. */
	async mayAsk(session: SessionId, workspace: string, root: Root): Promise<boolean> {
		const at = await this.#device(root);
		if (workspace !== at.pi) return true;
		const { choices } = await (await root.get(Store, {})).all({}, root);
		return choices.find((choice) => choice.session === session)?.chosen !== "cut";
	}

	async preview(sessions: readonly SessionId[], root: Root): Promise<Preview> {
		const at = await this.#device(root);
		const [all, admins, seen, terminals] = await Promise.all([
			this.sessions(root),
			this.#admins(at, root),
			this.#look(root),
			this.#terminals(at, root),
		]);
		const asked = new Set<string>(sessions);
		const rows: Row[] = [];
		for (const row of all)
			if (asked.size === 0 ? await this.#may(row.session, at.device, root) : asked.has(row.session)) rows.push(row);
		const here: string[] = [];
		for (const row of rows)
			if (
				await this.#conversationsHere(row.session, at, root).then(
					({ any }) => any,
					() => false,
				)
			)
				here.push(row.name);
		const theirs = rows.flatMap(({ session }) => seen.of.get(session) ?? []);
		const those = new Set<string>(rows.map(({ session }) => session));
		return {
			here,
			working: rows.filter(({ working }) => working).map(({ name }) => name),
			admins: rows.filter(({ session }) => admins.has(session)).map(({ name }) => name),
			commands: theirs.filter(({ kind }) => kind === "command").length,
			terminals: terminals?.filter(({ session }) => those.has(session)).length ?? 0,
			programs: theirs.flatMap(({ kind, name }) => (kind === "program" ? [name] : [])),
		};
	}

	async view(root: Root): Promise<View> {
		const at = await this.#device(root);
		const [kept, rows, admins, seen, terminals] = await Promise.all([
			root.get(Store, {}).then((store) => store.all({}, root)),
			this.sessions(root),
			this.#admins(at, root),
			this.#look(root),
			this.#terminals(at, root),
		]);
		const chosen = new Map(kept.choices.map((choice) => [choice.session, choice]));
		const agents = await Promise.all(
			rows.map(async ({ session, name, parent, working }): Promise<AgentRow> => {
				const choice = chosen.get(session);
				const may = await this.#may(session, at.device, root);
				const left = [
					...(seen.of.get(session) ?? []).map(({ pid: _pid, start: _start, session: _session, ...live }) => live),
					...(terminals ?? []).flatMap(({ kept: _kept, session: whose, ...live }) =>
						whose === session ? [live] : [],
					),
				];
				return {
					...{ session, name, may, working },
					place: parent === at.pi ? "" : (await this.#placeOf(parent, root)).name,
					chosen: choice?.chosen ?? "free",
					since: choice?.since ?? madeAt(session),
					until: choice?.until ?? 0,
					admin: admins.has(session),
					wasAdmin: choice?.wasAdmin === true,
					left: may ? [] : left,
					trouble: choice?.trouble ?? "",
				};
			}),
		);
		const known = new Set<string>(rows.map(({ session }) => session));
		// Of a session that is archived or gone, nobody answers for it here.
		const orphans = [...seen.of].flatMap(([session, those]) => (known.has(session) ? [] : those));
		const lost = (terminals ?? []).filter(({ session }) => !known.has(session));
		return {
			...{ ready: true, newOnes: kept.newOnes, log: kept.log, trouble: "" },
			agents,
			everyone:
				kept.everyoneAt === 0
					? NOBODY
					: {
							...{ at: kept.everyoneAt, newOnes: kept.newBefore },
							admins: kept.before.flatMap(({ session, admin, name }) =>
								admin && known.has(session) && !admins.get(session)?.role ? [name] : [],
							),
							stay: kept.before.flatMap(({ session, chosen: how, until: end, name }) =>
								known.has(session) &&
								chosen.get(session)?.chosen === "cut" &&
								(how === "cut" || (how === "lent" && end <= Date.now()))
									? [name]
									: [],
							),
							raised: kept.before.some(({ session, raised }) => raised && !admins.has(session)),
						},
			loose: [
				...lost.map(({ kept: _kept, session: _session, ...live }) => live),
				...[...orphans, ...seen.nobodys].map(({ pid: _pid, start: _start, session: _session, ...live }) => live),
			],
			seesPrograms: canLook,
			seesTerminals: terminals !== undefined,
			plugins: this.#runtime()
				.plugins.rows()
				.all.flatMap(({ origin, manifest }) => (origin === "earendil" || manifest === null ? [] : [manifest.title]))
				.sort(),
		};
	}

	async #placeOf(workspace: WorkspaceId, root: Root): Promise<{ name: string; kind: string }> {
		const had = this.#places.get(workspace);
		if (had !== undefined) return had;
		const { info } = await root.get(Workspace, { workspace });
		const place = { name: info.value.name, kind: info.value.kind as string };
		if (place.name !== "") this.#places.set(workspace, place);
		return place;
	}

	/** Lets go of what is kept of a session that was removed. */
	async forget(session: SessionId, root: Root): Promise<void> {
		await (await root.get(Store, {})).forget({ sessions: [session] }, root);
	}
}

export const loanEnd = (now = Date.now(), ms = Number(process.env.RAM4_SERVER_ACCESS_LOAN_MS ?? LOAN_MS)) => now + ms;
