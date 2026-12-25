// Takes the machine back from sessions' agents, gives it and lends it, and sees that what was taken stays taken. Who may
// use it is always Pi's answer: this only writes roles, as the owner, and reads what comes of it.
//
// A session loses Work on This device by a row of its own on that machine (`none`), which nothing but Admin of all of Pi
// passes. New sessions are born with Work, so what must not have it is taken from each as it shows up.
//
// What must not wait, doesn't. Taking a role comes first and waits for no program, no worker and no other session. New
// sessions, loans, what was given back some other way, and MCP servers are each looked after by a routine of its own; what
// they share is a line per session, so that nobody writes one session's role twice at once. Everything asked of Pi has a
// limit, and what didn't answer is told and tried again.

import {
	type Ctx,
	idOf,
	invalid,
	isChordError,
	type PersonId,
	type PiRoamPrincipal,
	type Reference,
	reportError,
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
import type { AgentRow, Live, LogRow, Preview, View } from "./contract.ts";
import { each, loanLeft, over, soon, within } from "./limits.ts";
import { AllMcp, McpStore, type McpStoreHeld, mayUse, type Server, transportOf, turnOff, turnOn } from "./mcp.ts";
import { accessPlugin } from "./plugin.ts";
import { canLook, Processes, type Running, type Seen } from "./processes.ts";
import { Rows } from "./rows.ts";
import { type Before, type Choice, type Kept, type Stopped, Store } from "./store.ts";
import { MachineTerminals, SessionTerminals } from "./terminals.ts";

type Root = Ctx<PiRoamPrincipal>;
type Note = Pick<LogRow, "act" | "who" | "name">;
export type By = { readonly person: PersonId; readonly name: string };
type Row = { session: SessionId; name: string; parent: WorkspaceId; working: boolean };
type Terminal = Live & { readonly kept: string; readonly session: string };
type Device = { readonly pi: WorkspaceId; readonly device: ThingId; readonly owner: PersonId };
/** How one is Admin of all of Pi: by a role, with these plugin roles; or for a while. */
type Has = { readonly role: boolean; readonly lent: boolean; readonly extras: readonly string[] };
type Take = { readonly lower: boolean; readonly who: string; readonly act: LogRow["act"] | null };

/** Every session of this Pi that isn't archived, the newest first. */
export const AllSessions = accessPlugin.selection("sessions", {
	kinds: [SessionWorkspace],
	depth: "everything",
	sort: [{ by: "madeAt", dir: "desc" }],
});

/** A collie's place (`ram4.captains`): its first session is the collie, which opens the others there. */
const COLLIE_PLACE = "ram4.captains.captain";
/** A session made this lately is a new one, whatever its clock said then. */
const NEW_MS = 2 * 60_000;
const LOANS_MS = 1_000;
const PATROL_MS = 15_000;

const NOBODY: View["everyone"] = { at: 0, missing: [], newOnes: "all", admins: [], stay: [], raised: false };
export const EMPTY: View = {
	...{ ready: false, newOnes: "all", everyone: NOBODY, agents: [], whole: false, mcpOff: [], loose: [] },
	...{ seesPrograms: canLook, seesTerminals: true, plugins: [], log: [], trouble: "" },
};

const words = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 300);
/** When a session was made: its id is a UUIDv7, which begins with it. */
export const madeAt = (session: string): number => Number.parseInt(session.replaceAll("-", "").slice(0, 12), 16) || 0;
const bare = ({ id, kind, name, folder, since, sure }: Live): Live => ({ id, kind, name, folder, since, sure });

export class Guard {
	readonly #runtime: () => ServerRuntime;
	readonly #processes = new Processes();
	readonly #listeners = new Set<() => void>();
	readonly #sessions = new Rows(AllSessions.name, () => this.#arrived());
	readonly #mcp = new Rows(AllMcp.name, () => this.#mcpStirred());
	readonly #lines = new Map<SessionId, Promise<unknown>>();
	readonly #places = new Map<WorkspaceId, { name: string; kind: string }>();
	/** Those whose programs are being ended now. */
	readonly #ending = new Set<SessionId>();
	/** Those nobody chose for, already looked at. */
	readonly #free = new Set<SessionId>();
	/** The MCP servers that should be off and are not, by id, with why. */
	readonly #doors = new Map<ThingId, { name: string; why: string }>();
	/** What a person decides for all comes one after the other. */
	#queue: Promise<unknown> = Promise.resolve();
	#root: Root | undefined;
	#at: Device | undefined;
	/** Held once, for as long as this runs: what is asked of them is asked by the hundred. */
	#things: Reference<typeof Things> | undefined;
	#store: Reference<typeof Store> | undefined;
	#mcpStore: McpStoreHeld | undefined;
	/** One was cut, and the MCP servers were not looked at since. */
	#mcpStale = false;
	/** What the store has, which only this writes. */
	#newOnes: Kept["newOnes"] = "all";
	#newBefore: Kept["newOnes"] = "all";
	#everyoneAt = 0;
	#choices = new Map<SessionId, Choice>();
	#before = new Map<SessionId, Before>();
	#stopped = new Map<ThingId, Stopped>();
	#loansTold = performance.now();
	#pokeMcp: () => void = () => undefined;
	#pokePatrol: () => void = () => undefined;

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

	/** Looks after everything until `root` ends. */
	async run(root: Root): Promise<void> {
		this.#things = await root.get(Things, {});
		this.#store = await root.get(Store, {});
		const kept = await this.#store.all({}, root);
		this.#newOnes = kept.newOnes;
		this.#newBefore = kept.newBefore;
		this.#everyoneAt = kept.everyoneAt;
		this.#choices = new Map(
			kept.choices.map((choice) => [choice.session, { ...choice, spent: Math.max(0, choice.spent) }]),
		);
		this.#before = new Map(kept.before.map((had) => [had.session, had]));
		this.#stopped = new Map(kept.stopped.map((one) => [one.server, one]));
		await this.#device(root);
		this.#root = root;
		const scope: Parameters<Rows["run"]>[0] = (fn, context) =>
			this.#runtime().host.root((own) => fn(own as Root), context);
		const alone = async (what: string, work: () => Promise<unknown>) => {
			while (!over(root)) {
				try {
					await work();
				} catch (error) {
					if (!over(root)) reportError(`server access: ${what}`, error, root);
				}
				await soon(1_000, root);
			}
		};
		await Promise.all([
			alone("new sessions are not followed", () => this.#sessions.run(scope, root)),
			alone("MCP servers are not followed", () => this.#mcp.run(scope, root)),
			alone("loans are not followed", async () => {
				await this.#loans(root);
			}),
			alone("what was taken is not looked at", async () => {
				const poked = new Promise<void>((resolve) => {
					this.#pokePatrol = resolve;
				});
				await this.#patrol(root);
				await Promise.race([poked, soon(PATROL_MS, root)]);
			}),
			alone("MCP servers are not looked after", async () => {
				const poked = new Promise<void>((resolve) => {
					this.#pokeMcp = resolve;
				});
				await this.#doorsShut(root);
				await Promise.race([poked, soon(PATROL_MS, root)]);
			}),
			alone("roles on the machine are seen late", () => this.#followRoles(root)),
		]);
	}

	/** A role written on the machine by anyone else is looked at at once. */
	async #followRoles(root: Root): Promise<void> {
		const { pi, device } = await this.#device(root);
		await this.#asOwner(async (own) => {
			const watch = await (await own.get(ShareList, { workspace: pi, thing: device })).list.watch(own);
			watch.start(async () => this.#pokePatrol());
			await new Promise<void>((resolve) => {
				own.abortSignal?.addEventListener("abort", () => resolve(), { once: true });
			});
		}, root);
	}

	#rows(): readonly Row[] {
		return this.#sessions.rows.map(({ row, name, parent, attention }) => ({
			session: sessionOf(row as WorkspaceId),
			...{ name, parent, working: attention === "working" },
		}));
	}

	#ready(): Root {
		if (this.#root === undefined) throw invalid("args", "server access: still starting");
		return this.#root;
	}

	/** What a person decided, one after the other. */
	#inTurn<T>(work: () => Promise<T>): Promise<T> {
		const turn = this.#queue.then(work, work);
		this.#queue = turn.catch(() => undefined);
		return turn.finally(() => {
			this.#changed();
			this.#pokeMcp();
		});
	}

	/** One thing at a time about one session; the others go on. */
	#line<T>(session: SessionId, work: () => Promise<T>): Promise<T> {
		const turn = (this.#lines.get(session) ?? Promise.resolve()).then(work, work);
		const quiet = turn.catch(() => undefined);
		this.#lines.set(session, quiet);
		void quiet.then(() => {
			if (this.#lines.get(session) === quiet) this.#lines.delete(session);
		});
		return turn;
	}

	/** `fn` as the machine's owner, whom this Pi never locks out: the one who may write a role on its machine. */
	#asOwner = async <T>(fn: (root: Root) => Promise<T>, root: Root): Promise<T> => {
		const { owner: person } = await this.#device(root);
		return this.#runtime().host.root(fn, root, { principal: { kind: "person", person, name: "" } }) as Promise<T>;
	};

	async #device(root: Root): Promise<Device> {
		if (this.#at !== undefined) return this.#at;
		const things = this.#things!;
		const { thing } = await root.get(OneThing, { kind: ThisDevice.name });
		this.#at = {
			pi: await things.pi({}, root),
			owner: await things.owner({}, root),
			device: (await until(thing, (id) => id !== "", root)) as ThingId,
		};
		return this.#at;
	}

	/** `fn` as Pi's server; what it holds goes when it ends. */
	#asServer<T>(fn: (root: Root) => Promise<T>, root: Root): Promise<T> {
		return this.#runtime().host.root(fn, root) as Promise<T>;
	}

	#may(session: SessionId, { device }: Device, root: Root): Promise<boolean> {
		return within(
			"Pi's answer",
			(async () => {
				const answer = await this.#things!.answerOf(
					{ workspace: session, thing: device, callerKey: callerKey({ kind: "worker", session }) },
					root,
				);
				return answer?.ticks.includes("work") === true;
			})(),
		);
	}

	/** The sessions whose agents are Admin of all of Pi: by a role, or for a while (an elevation). */
	#admins({ pi, device }: Device, root: Root): Promise<ReadonlyMap<string, Has>> {
		return within(
			"who administers Pi",
			this.#asOwner(async (own) => {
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
			}, root),
		);
	}

	/**
	 * `session`'s own role on the machine. Pi's lists leave out a row that keeps one out (`none`): it is what is left when
	 * the machine isn't hidden in its place and Pi still doesn't give it.
	 */
	async #rowOf(session: SessionId, { pi, device, ...at }: Device, root: Root): Promise<string> {
		const may = await this.#may(session, { pi, device, ...at }, root);
		return within(
			"a role on the machine",
			this.#asOwner(async (own) => {
				const { list } = await own.get(ShareList, { workspace: pi, thing: device });
				const found = (await until(list, () => true, own)).rows.find(
					({ party, rowHere, from }) =>
						party.kind === "agent" && party.session === session && rowHere && from === null,
				);
				if (found !== undefined)
					return found.elevation?.decides === true ? found.elevation.under : (found.set as string);
				if (may) return "";
				const things = await own.get(ThingsList, { workspace: session, kind: ThisDevice.name, from: "" });
				const { rows } = await until(things.list, () => true, own);
				return rows.some(({ thing, hidden }) => thing === device && hidden) ? "" : "none";
			}, root),
		);
	}

	/** Writes `session`'s own role on the machine: `none` takes it, `""` leaves what Pi gives every session. */
	#setRow(session: SessionId, { pi, device }: Device, row: string, root: Root): Promise<unknown> {
		return within(
			"a role",
			this.#asOwner(async (own) => {
				const share = withTicks(await own.get(Workspace, { workspace: pi }), "share");
				if (share === undefined) throw new Error("Pi's owner has no Share there");
				const party = { kind: "agent", session } as const;
				return row === ""
					? share.unsetRole({ party, thing: device }, own)
					: share.setRole({ party, role: row as "none", thing: device }, own);
			}, root),
		);
	}

	/** Makes `session` Admin of all of Pi again, with the plugin roles (`extras`, one a line) it had there. */
	#raise(session: SessionId, { pi }: Device, extras: string, root: Root): Promise<unknown> {
		return within(
			"a role",
			this.#asOwner(async (own) => {
				const share = withTicks(await own.get(Workspace, { workspace: pi }), "share")!;
				const party = { kind: "agent", session } as const;
				await share.setRole({ party, role: "admin" }, own);
				for (const extra of extras.split("\n"))
					if (extra !== "") await share.setRoleExtra({ party, extra, on: true }, own);
				return null;
			}, root),
		);
	}

	#lower(session: SessionId, { pi }: Device, has: Has, root: Root): Promise<unknown> {
		return within(
			"a role",
			this.#asOwner(async (own) => {
				const share = withTicks(await own.get(Workspace, { workspace: pi }), "share")!;
				const party = { kind: "agent", session } as const;
				if (has.lent) await share.takeBack({ party }, own);
				if (has.role) await share.unsetRole({ party }, own);
				return null;
			}, root),
		);
	}

	async #keep(choices: readonly Choice[], notes: readonly Note[], root: Root): Promise<void> {
		for (const choice of choices) this.#choices.set(choice.session, choice);
		await within("the store", this.#store!.write({ choices: [...choices], notes: [...notes] }, root));
	}

	async #drop(session: SessionId, root: Root): Promise<void> {
		this.#choices.delete(session);
		this.#free.add(session);
		await within("the store", this.#store!.unchoose({ session }, root));
	}

	/**
	 * Takes the machine from one session: its role, and nothing that has to be waited for. In its line. Answers whether
	 * Pi says that it may not use it any more.
	 */
	async #take(row: Pick<Row, "session" | "name">, { lower, who, act }: Take, admins: ReadonlyMap<string, Has>) {
		const root = this.#ready();
		const { session, name } = row;
		const at = await this.#device(root);
		const old = this.#choices.get(session);
		const has = admins.get(session);
		const notes: Note[] = [];
		let trouble = "";
		let own = old?.chosen === "cut" ? old.row : "";
		if (old?.chosen !== "cut") own = await this.#rowOf(session, at, root).catch(() => "none");
		if (this.#everyoneAt > 0 && !this.#before.has(session) && madeAt(session) <= this.#everyoneAt) {
			const had: Before = {
				...{ session, name, chosen: old?.chosen ?? "free", since: old?.since ?? 0, until: old?.until ?? 0 },
				...{ wasAdmin: old?.wasAdmin === true, row: own, spent: old?.spent ?? 0 },
				...{ admin: has?.role === true, extras: has?.extras.join("\n") ?? "", raised: has?.lent === true },
			};
			this.#before.set(session, had);
			await within("the store", this.#store!.had({ before: had }, root)).catch((error) =>
				reportError("server access: what one had was not kept", error, root),
			);
		}
		let wasAdmin = old?.wasAdmin === true;
		let extras = old?.extras ?? "";
		let taken = false;
		try {
			await this.#setRow(session, at, "none", root);
			if (has !== undefined && lower) {
				await this.#lower(session, at, has, root);
				if (has.role) [wasAdmin, extras] = [true, has.extras.join("\n")];
				notes.push({ act: "adminGone", who, name });
			}
			taken = !(await this.#may(session, at, root));
			if (!taken) trouble = has === undefined ? "still" : "admin";
		} catch (error) {
			trouble = words(error);
		}
		this.#mcpStale = true;
		if (taken && act !== null) notes.push({ act, who, name });
		await this.#keep(
			[
				{
					...{ session, chosen: "cut", since: old?.chosen === "cut" ? old.since : Date.now(), until: 0, spent: 0 },
					...{ wasAdmin, extras, row: own, trouble, unfinished: true },
				},
			],
			notes,
			root,
		);
		this.#changed();
		return taken;
	}

	/** Takes it from all of `rows`, each in its line and none waiting for another; then ends what they run, apart. */
	async #takeAll(rows: readonly Pick<Row, "session" | "name">[], how: Take, turns = true): Promise<void> {
		if (rows.length === 0) return;
		const root = this.#ready();
		const at = await this.#device(root);
		// Without knowing who administers Pi, Pi's answer after each still tells whom it doesn't bind.
		const admins = await this.#admins(at, root).catch(() => new Map<string, Has>());
		const taken: SessionId[] = [];
		await each(rows, async (row) => {
			try {
				if (await this.#line(row.session, () => this.#take(row, how, admins))) taken.push(row.session);
			} catch (error) {
				reportError("server access: one was not cut", error, root);
			}
		});
		this.#pokeMcp();
		this.#end(taken, turns);
	}

	/** Ends what `sessions` run, without holding up anybody. */
	#end(sessions: readonly SessionId[], turns: boolean): void {
		const root = this.#ready();
		const those = sessions.filter((session) => !this.#ending.has(session));
		if (those.length === 0) return;
		for (const session of those) this.#ending.add(session);
		void (async () => {
			try {
				const failed = await this.#halt(those, turns, root).catch(
					(error) => new Map(those.map((session) => [session, words(error)])),
				);
				for (const session of those)
					await this.#line(session, async () => {
						const now = this.#choices.get(session);
						if (now?.chosen !== "cut") return;
						const trouble = failed.get(session) ?? "";
						if (now.unfinished || now.trouble !== trouble)
							await this.#keep([{ ...now, trouble, unfinished: trouble !== "" }], [], root);
					});
			} catch (error) {
				if (!over(root)) reportError("server access: what one runs was not ended", error, root);
			} finally {
				for (const session of those) this.#ending.delete(session);
				this.#changed();
			}
		})();
	}

	async #workers(root: Root): Promise<ReadonlyMap<string, number>> {
		const state = (await within("the workers", this.#runtime().runner(root)))?.state() ?? {};
		return new Map(Object.entries(state).flatMap(([session, now]) => ("pid" in now ? [[session, now.pid]] : [])));
	}

	async #look(root: Root): Promise<Seen> {
		return within("the programs", this.#processes.look(await this.#workers(root)));
	}

	/** This Pi's terminals that run on the machine; `undefined`: they can't be asked for. */
	async #terminals({ pi, device }: Device, root: Root): Promise<readonly Terminal[] | undefined> {
		try {
			return await within(
				"the terminals",
				this.#asOwner(async (own) => {
					const held = await own.get(MachineTerminals, { workspace: pi, machine: device as MachineId });
					const running = (await until(held.terminals, () => true, own)).rows.filter(
						(row) => row.exitCode === null,
					);
					const theirs = new Set<string>();
					for (const session of new Set(
						running.flatMap(({ owner }) => (owner.kind === "session" ? [owner.session] : [])),
					)) {
						// Who opened each is known by its session alone; not known, it is nobody's for certain.
						await within(
							"a session's terminals",
							(async () => {
								const { terminals } = await own.get(SessionTerminals, { session });
								for (const { number, opener, location } of (await until(terminals, () => true, own)).rows)
									if (opener.kind === "agent" && location.machine === device)
										theirs.add(`${session} ${number}`);
							})(),
							2_000,
						).catch(() => undefined);
					}
					return running.map(({ kept, owner, name, number, folder, startedAt }) => ({
						...{ id: `t:${kept}`, kept, kind: "terminal" as const, since: startedAt },
						...{ session: owner.kind === "session" ? owner.session : "", folder: folder ?? "" },
						name: name !== "" ? name : number === undefined ? "" : String(number),
						sure: owner.kind === "session" && theirs.has(`${owner.session} ${number}`),
					}));
				}, root),
			);
		} catch (error) {
			if (!over(root)) reportError("server access: the machine's terminals can't be read", error, root);
			return undefined;
		}
	}

	#closeTerminals(those: readonly Terminal[], { pi, device }: Device, root: Root): Promise<unknown> {
		return within(
			"the terminals",
			this.#asOwner(async (own) => {
				const held = await own.get(MachineTerminals, { workspace: pi, machine: device as MachineId });
				for (const { kept } of those) await held.kill({ kept }, own);
				return null;
			}, root),
		);
	}

	/** The conversations of `session` that work on the machine. */
	#conversationsHere(session: SessionId, { device }: Device, root: Root) {
		return within(
			"the session",
			this.#asServer(async (root) => {
				const { list } = await root.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "here" });
				const { rows } = await until(list, (all) => all.rows.length > 0, root);
				const agent = await root.get(AgentKind.contract, {
					workspace: session,
					thing: idOf(AgentKind, rows[0]!)!,
				});
				const main = (await until(agent.location, () => true, root))?.machine === device;
				const others = (await until(agent.conversations, () => true, root)).rows.filter(
					({ location }) => location?.machine === device,
				);
				return {
					any: main || others.length > 0,
					conversations: others.map(({ conversation }) => conversation),
					main,
				};
			}, root),
		);
	}

	/**
	 * Ends what `sessions` run on the machine: their turns there (`turns`), and the programs and terminals that their agents
	 * surely started. One that was just born keeps its turn: its person's first message is answered, without the machine.
	 */
	async #halt(sessions: readonly SessionId[], turns: boolean, root: Root): Promise<ReadonlyMap<SessionId, string>> {
		const at = await this.#device(root);
		const trouble = new Map<SessionId, string>();
		const workers = await this.#workers(root);
		const asked = new Set<string>(sessions);
		const programs = async () => {
			const seen = await this.#look(root);
			// Each apart: one that doesn't want to end keeps nobody else's running.
			await Promise.all(
				[...seen.of].map(([session, those]) => (asked.has(session) ? this.#processes.end(those) : null)),
			);
		};
		await Promise.all([
			// One without a worker runs nothing, and asking it would start one.
			each(turns ? sessions.filter((session) => workers.has(session)) : [], async (session) => {
				try {
					await within("the session", this.#stopTurns(session, at, root));
				} catch (error) {
					if (!isChordError(error, "gone")) trouble.set(session, words(error));
				}
			}),
			programs(),
		]);
		// What a turn began until it stopped.
		await programs();
		const terminals =
			(await this.#terminals(at, root))?.filter(({ session, sure }) => sure && asked.has(session)) ?? [];
		if (terminals.length > 0)
			await this.#closeTerminals(terminals, at, root).catch((error) => {
				for (const { session } of terminals) trouble.set(session as SessionId, words(error));
			});
		return trouble;
	}

	async #stopTurns(session: SessionId, at: Device, root: Root): Promise<void> {
		const { any, conversations, main } = await this.#conversationsHere(session, at, root);
		if (!any) return;
		await this.#asServer(async (own) => {
			const control = await own.get(SessionControl, { session });
			if (main) await control.stop({}, own);
			for (const conversation of conversations) await control.stop({ conversation }, own);
		}, root);
	}

	/** Whether nobody chose for it, or what was chosen isn't so. */
	#arrived(): void {
		const root = this.#root;
		if (root === undefined || over(root)) return;
		const here = new Set<SessionId>();
		for (const row of this.#rows()) {
			here.add(row.session);
			if (this.#here.has(row.session)) continue;
			void this.#settle(row).catch((error) => {
				if (!over(root)) reportError("server access: a new session was not looked at yet", error, root);
			});
		}
		// Back from the archive, one is new again.
		if (this.#sessions.whole) this.#here = here;
		else for (const session of here) this.#here.add(session);
		this.#changed();
	}
	#here = new Set<SessionId>();

	#bornCut(): boolean {
		return this.#newOnes === "chosen";
	}

	/** What becomes of one that showed up: it waits for nothing but its own line. */
	async #settle(row: Row): Promise<void> {
		const { session } = row;
		const root = this.#ready();
		const at = await this.#device(root);
		const none = new Map<string, Has>();
		const born = async (): Promise<boolean | null> => {
			const choice = this.#choices.get(session);
			if (choice !== undefined) {
				if (choice.chosen !== "cut" || !(await this.#may(session, at, root))) return null;
				return this.#take(row, { lower: false, who: "", act: "cutAgain" }, none);
			}
			if (this.#newOnes === "chosen") {
				const quiet = this.#everyoneAt > 0 && madeAt(session) <= this.#everyoneAt;
				return this.#take(row, { lower: false, who: "", act: quiet ? null : "bornCut" }, none);
			}
			if (this.#free.has(session)) return null;
			const from = await this.#openerOf(row, root);
			// Decided meanwhile.
			if (this.#bornCut()) return this.#take(row, { lower: false, who: "", act: "bornCut" }, none);
			if (from === undefined) {
				this.#free.add(session);
				return null;
			}
			if (from.chosen === "cut") return this.#take(row, { lower: false, who: "", act: "heirCut" }, none);
			// It has it for as long as the one that could have opened it, and no longer.
			const { since, until: end, spent } = from;
			await this.#keep(
				[
					{
						...{ session, chosen: "lent", since, until: end, spent, wasAdmin: false, extras: "" },
						...{ row: "", trouble: "", unfinished: false },
					},
				],
				[{ act: "heirLent", who: "", name: row.name }],
				root,
			);
			return null;
		};
		if (await this.#line(session, born)) {
			this.#end([session], false);
			this.#pokeMcp();
		}
	}

	/**
	 * Of those without the machine, or with it for a while, one that could have opened `row` since: having what that one
	 * has not would be a way around. One without it goes first, then the loan that ends first.
	 */
	async #openerOf(row: Row, root: Root): Promise<Choice | undefined> {
		const made = madeAt(row.session);
		const late = Math.abs(Date.now() - made) < NEW_MS;
		const those = [...this.#choices.values()]
			.filter(
				({ chosen, since, session }) => chosen !== "given" && session !== row.session && (late || since <= made),
			)
			.sort((a, b) => Number(b.chosen === "cut") - Number(a.chosen === "cut") || a.until - b.until);
		for (const choice of those) if (await this.#couldOpen(choice.session, row.parent, root)) return choice;
		return undefined;
	}

	/** Whether the agents of `session` could open one in `parent`. */
	async #couldOpen(session: SessionId, parent: WorkspaceId, root: Root): Promise<boolean> {
		if ((await this.#placeOf(parent, root)).kind === COLLIE_PLACE) {
			const [first] = this.#rows()
				.filter((row) => row.parent === parent)
				.sort((a, b) => madeAt(a.session) - madeAt(b.session));
			if (first?.session === session) return true;
		}
		const answer = await within(
			"Pi's answer",
			this.#things!.answerOf(
				{ workspace: parent, thing: parent, callerKey: callerKey({ kind: "worker", session }) },
				root,
			),
		);
		return answer?.ticks.includes("make") === true;
	}

	/** Ends the loans that are over, by the clock or by the time they ran. */
	async #loans(root: Root): Promise<void> {
		for (;;) {
			await soon(LOANS_MS, root);
			if (over(root)) return;
			const now = performance.now();
			const ran = now - this.#loansTold;
			const lent = [...this.#choices.values()].filter(({ chosen }) => chosen === "lent");
			const store = ran > PATROL_MS;
			const wall = Date.now();
			const ended = lent.filter((loan) => loanLeft({ ...loan, spent: loan.spent + ran }, wall) <= 0);
			if (store && lent.length > 0) {
				this.#loansTold = now;
				for (const loan of lent)
					void this.#line(loan.session, async () => {
						const still = this.#choices.get(loan.session);
						if (still?.chosen === "lent" && still.until === loan.until)
							await this.#keep([{ ...still, spent: Math.round(still.spent + ran) }], [], root);
					}).catch((error) => reportError("server access: a loan's time was not kept", error, root));
			}
			if (lent.length === 0) this.#loansTold = now;
			if (ended.length === 0) continue;
			const names = new Map(this.#rows().map((row) => [row.session, row.name]));
			await this.#takeAll(
				ended.map(({ session }) => ({ session, name: names.get(session) ?? "" })),
				{ lower: false, who: "", act: "loanOver" },
			);
		}
	}

	/** Sees that what was taken still is, that nobody was missed, and that what was left to end is ended. */
	async #patrol(root: Root): Promise<void> {
		const at = await this.#device(root);
		const again: Row[] = [];
		const finish: SessionId[] = [];
		await each(this.#rows(), async (row) => {
			const choice = this.#choices.get(row.session);
			try {
				if (choice === undefined) {
					if (this.#newOnes === "chosen" || !this.#free.has(row.session)) await this.#settle(row);
					return;
				}
				const may = await this.#may(row.session, at, root);
				if (choice.chosen === "cut") {
					// Of one that administers Pi the page tells its person, who alone takes that role.
					if (may && choice.trouble !== "admin") again.push(row);
					else if (!may && (choice.unfinished || choice.trouble === "admin")) finish.push(row.session);
				} else if (!may) await this.#owed(choice, at, root);
			} catch (error) {
				if (!over(root)) reportError("server access: one could not be looked at", error, root);
			}
		});
		await this.#takeAll(again, { lower: false, who: "", act: "cutAgain" });
		this.#end(finish, true);
	}

	/** Given while it was in the archive, which kept the role that takes it: that goes now. */
	#owed(choice: Choice, at: Device, root: Root): Promise<void> {
		return this.#line(choice.session, async () => {
			if (this.#choices.get(choice.session)?.chosen === "cut") return;
			if ((await this.#rowOf(choice.session, at, root)) === "none")
				await this.#setRow(choice.session, at, choice.row === "none" ? "" : choice.row, root);
		});
	}

	#mcpStirred(): void {
		this.#pokeMcp();
	}

	async #mcpHeld(root: Root): Promise<McpStoreHeld> {
		this.#mcpStore ??= await within("Pi's MCP servers", root.get(McpStore, {}));
		return this.#mcpStore;
	}

	/** Turns off each MCP server with a program here that one without the machine could use, and back on once none could. */
	async #doorsShut(root: Root): Promise<void> {
		if (!this.#mcp.whole) return;
		this.#mcpStale = false;
		const servers = this.#mcp.rows.map(
			({ row, name, parent }): Server => ({
				...{ server: row as string as ThingId, name, place: parent },
			}),
		);
		const live = new Set(this.#rows().map(({ session }) => session));
		const cut = [...this.#choices.values()].filter(({ chosen, session }) => chosen === "cut" && live.has(session));
		const seen = new Set<ThingId>();
		for (const one of servers) {
			seen.add(one.server);
			const stopped = this.#stopped.get(one.server);
			const store = this.#store!;
			try {
				let used = false;
				if (
					cut.length > 0 &&
					(stopped !== undefined ||
						(await transportOf(one.server, await this.#mcpHeld(root), root))?.kind === "stdio")
				)
					for (const { session } of cut)
						if (await mayUse(session, one.server, this.#things!, root)) {
							used = true;
							break;
						}
				if (used) {
					const did = await turnOff(
						one,
						async (kept) => {
							await store.stopped({ stopped: kept }, root);
							this.#stopped.set(one.server, kept);
						},
						await this.#mcpHeld(root),
						this.#asOwner,
						root,
					);
					if (did) await this.#keep([], [{ act: "mcpOff", who: "", name: one.name }], root);
				} else if (stopped !== undefined) {
					await turnOn(stopped, one.place, await this.#mcpHeld(root), this.#asOwner, root);
					await store.started({ server: one.server }, root);
					this.#stopped.delete(one.server);
					await this.#keep([], [{ act: "mcpOn", who: "", name: one.name }], root);
				}
				if (this.#doors.delete(one.server) || used || stopped !== undefined) this.#changed();
			} catch (error) {
				if (over(root)) return;
				if (!this.#doors.has(one.server))
					reportError(`server access: an MCP server is not as it should be`, error, root);
				this.#doors.set(one.server, { name: one.name, why: words(error) });
				this.#changed();
			}
		}
		for (const server of this.#doors.keys()) if (!seen.has(server)) this.#doors.delete(server);
		for (const server of this.#stopped.keys())
			if (!seen.has(server)) {
				await this.#store!.started({ server }, root);
				this.#stopped.delete(server);
			}
	}

	cut(sessions: readonly SessionId[], lower: boolean, by: By): Promise<void> {
		return this.#inTurn(async () => {
			const names = new Map(this.#rows().map((row) => [row.session, row.name]));
			const rows = sessions.map((session) => ({ session, name: names.get(session) ?? "" }));
			await this.#takeAll(rows, { lower, who: by.name, act: "cut" });
		});
	}

	cutAll(lower: boolean, by: By): Promise<void> {
		// Before anything is waited for: from here on, whoever shows up is born without it.
		const root = this.#ready();
		this.#newOnes = "chosen";
		return this.#inTurn(async () => {
			const store = this.#store!;
			await within("the store", store.everyone({ at: Date.now(), who: by.name }, root));
			await this.#set(root);
			// One in the archive comes back as it was left: without it too.
			const here = new Set(this.#rows().map(({ session }) => session));
			for (const choice of this.#choices.values()) {
				if (here.has(choice.session) || choice.chosen === "cut") continue;
				await this.#line(choice.session, async () => {
					const { session, chosen, since, until: end, wasAdmin, row, spent, extras } = choice;
					const had: Before = {
						...{ session, name: "", chosen, since, until: end, wasAdmin, row, spent },
						...{ admin: false, extras, raised: false },
					};
					if (!this.#before.has(session)) this.#before.set(session, had);
					await store.had({ before: had }, root);
					await this.#keep([{ ...choice, chosen: "cut", until: 0, unfinished: false }], [], root);
				});
			}
			await this.#takeAll(this.#rows(), { lower, who: by.name, act: null });
		});
	}

	async #set(root: Root): Promise<void> {
		const kept = await within("the store", this.#store!.all({}, root));
		[this.#newOnes, this.#newBefore, this.#everyoneAt] = [kept.newOnes, kept.newBefore, kept.everyoneAt];
		this.#before = new Map(kept.before.map((had) => [had.session, had]));
	}

	/**
	 * Undoes `cutAll`: each session has what it had, and one that a person gave it meanwhile keeps it. One opened
	 * meanwhile is born again, as new ones were before.
	 */
	restore(by: By): Promise<void> {
		return this.#inTurn(async () => {
			const root = this.#ready();
			if (this.#everyoneAt === 0) return;
			const at = await this.#device(root);
			const store = this.#store!;
			const rows = new Map(this.#rows().map((row) => [row.session, row]));
			const admins = await this.#admins(at, root);
			const everyoneAt = this.#everyoneAt;
			// New ones first: from here on they are born as before, and nobody takes again what is given now.
			await within("the store", store.ending({}, root));
			this.#newOnes = this.#newBefore;
			const failed: unknown[] = [];
			const meanwhile: Choice[] = [];
			const undo = async (choice: Choice): Promise<void> => {
				const { session } = choice;
				const had = this.#before.get(session);
				const live = rows.has(session);
				if (choice.chosen !== "cut") return;
				if (had === undefined) {
					if (choice.since >= everyoneAt) meanwhile.push(choice);
					return;
				}
				const { chosen, since, until: end, spent, wasAdmin, row } = had;
				if (chosen === "cut") return this.#keep([{ ...choice, since, wasAdmin, extras: had.extras }], [], root);
				// Its hour went by meanwhile, whatever ran of it before.
				if (
					chosen === "lent" &&
					loanLeft({ since, until: end, spent: spent + Math.max(0, Date.now() - everyoneAt) }, Date.now()) <= 0
				)
					return;
				const as = {
					wasAdmin,
					trouble: "",
					unfinished: false,
					since: since || madeAt(session),
					until: end,
				} as const;
				if (live) {
					// Kept first, and the role after: a loan that Pi forgot would never end.
					if (chosen === "free") {
						await this.#setRow(session, at, row, root);
						await this.#drop(session, root);
					} else {
						await this.#keep(
							[{ ...choice, ...as, chosen, spent: spent + Math.max(0, Date.now() - everyoneAt) }],
							[],
							root,
						);
						await this.#setRow(session, at, row, root);
					}
				} else if (row !== "none")
					// The archive keeps its role as it was: it is given back when it returns (`#owed`).
					await this.#keep([{ ...choice, ...as, chosen: chosen === "lent" ? "lent" : "given", spent }], [], root);
			};
			const safely = (choice: Choice, work: (choice: Choice) => Promise<void>) =>
				this.#line(choice.session, () => work(this.#choices.get(choice.session) ?? choice)).catch((error) => {
					failed.push(error);
				});
			await each([...this.#choices.values()], (choice) => safely(choice, undo));
			// Those opened meanwhile, once it is known who is without it still.
			await each(meanwhile, (choice) =>
				safely(choice, async (now) => {
					const row = rows.get(now.session);
					if (this.#newOnes === "chosen" || row === undefined) return;
					const from = await this.#openerOf(row, root);
					if (from?.chosen === "cut" && !meanwhile.some(({ session }) => session === from.session)) return;
					if (from?.chosen === "lent") {
						const { since, until: end, spent } = from;
						await this.#keep(
							[{ ...now, chosen: "lent", since, until: end, spent, trouble: "", unfinished: false }],
							[],
							root,
						);
						await this.#setRow(now.session, at, now.row, root);
						return;
					}
					await this.#setRow(now.session, at, now.row, root);
					await this.#drop(now.session, root);
				}),
			);
			for (const { session, admin, extras, name } of this.#before.values()) {
				if (!admin || !rows.has(session) || admins.get(session)?.role === true) continue;
				try {
					await this.#raise(session, at, extras, root);
					await this.#keep([], [{ act: "adminBack", who: by.name, name }], root);
				} catch (error) {
					failed.push(error);
				}
			}
			// What there was is forgotten only once everyone has it: pressed again, it goes on from here.
			if (failed.length > 0) throw failed[0];
			await within("the store", store.over({ who: by.name }, root));
			await this.#set(root);
		});
	}

	give(session: SessionId, { admin, ms }: { admin: boolean; ms: number }, by: By): Promise<void> {
		return this.#inTurn(() =>
			this.#line(session, async () => {
				const root = this.#ready();
				const at = await this.#device(root);
				const old = this.#choices.get(session);
				const name = this.#rows().find((row) => row.session === session)?.name ?? "";
				const notes: Note[] = [{ act: ms > 0 ? "lent" : "given", who: by.name, name }];
				const back = admin && old?.wasAdmin === true;
				if (back) notes.push({ act: "adminBack", who: by.name, name });
				const now = Date.now();
				// Written before the role: a loan that Pi forgot would never end.
				await this.#keep(
					[
						{
							...{ session, chosen: ms > 0 ? "lent" : "given", since: now, until: ms > 0 ? now + ms : 0 },
							// What ran since loans were last told is not this one's.
							spent: ms > 0 ? Math.round(this.#loansTold - performance.now()) : 0,
							...{ wasAdmin: old?.wasAdmin === true && !back, extras: back ? "" : (old?.extras ?? "") },
							...{ row: "", trouble: "", unfinished: false },
						},
					],
					notes,
					root,
				);
				// Given on purpose: also to one that had been kept out some other way.
				await this.#setRow(session, at, old === undefined || old.row === "none" ? "" : old.row, root);
				if (back) await this.#raise(session, at, old.extras, root);
			}),
		);
	}

	giveAll(by: By): Promise<void> {
		return this.#inTurn(async () => {
			const root = this.#ready();
			if (this.#everyoneAt > 0) throw invalid("args", "server access: it is taken from everyone: undo that first");
			const at = await this.#device(root);
			await within("the store", this.#store!.setNew({ newOnes: "all" }, root));
			this.#newOnes = "all";
			const here = new Set(this.#rows().map(({ session }) => session));
			const failed: unknown[] = [];
			await each([...this.#choices.values()], (choice) =>
				this.#line(choice.session, async () => {
					const { session, chosen, row, wasAdmin, extras } = choice;
					if (chosen === "cut" && !here.has(session))
						return this.#keep([{ ...choice, chosen: "given", trouble: "", unfinished: false }], [], root);
					if (chosen === "cut") await this.#setRow(session, at, row, root);
					if (chosen === "cut" && wasAdmin) await this.#raise(session, at, extras, root);
					if (chosen !== "lent") await this.#drop(session, root);
				}).catch((error) => {
					failed.push(error);
				}),
			);
			await this.#keep([], [{ act: "newAll", who: by.name, name: "" }], root);
			if (failed.length > 0) throw failed[0];
		});
	}

	setNew(newOnes: Kept["newOnes"], by: By): Promise<void> {
		return this.#inTurn(async () => {
			const root = this.#ready();
			if (this.#everyoneAt > 0) throw invalid("args", "server access: it is taken from everyone: undo that first");
			if (this.#newOnes === newOnes) return;
			if (!this.#sessions.whole) throw invalid("args", "server access: Pi's sessions are not all known yet");
			const now = Date.now();
			// Those there are keep what they have: from here on, one nobody chose for is a new one.
			const there = newOnes === "all" ? [] : this.#rows().filter(({ session }) => !this.#choices.has(session));
			await this.#keep(
				there.map(({ session }) => ({
					...{ session, chosen: "given", since: madeAt(session) || now, until: 0, spent: 0 },
					...{ wasAdmin: false, extras: "", row: "", trouble: "", unfinished: false },
				})),
				[{ act: newOnes === "all" ? "newAll" : "newChosen", who: by.name, name: "" }],
				root,
			);
			await within("the store", this.#store!.setNew({ newOnes }, root));
			this.#newOnes = newOnes;
		});
	}

	/** Ends one thing a person pressed in the list, and only what the list shows now. It holds up nobody. */
	async end(id: string, by: By): Promise<void> {
		const root = this.#ready();
		const at = await this.#device(root);
		const seen = await this.#look(root);
		const those: Running[] = [...seen.nobodys, ...[...seen.of.values()].flat()].filter((one) => one.id === id);
		const terminals = id.startsWith("t:") ? ((await this.#terminals(at, root)) ?? []) : [];
		const terminal = terminals.filter((one) => one.id === id);
		if (those.length > 0) await this.#processes.end(those);
		if (terminal.length > 0) await this.#closeTerminals(terminal, at, root);
		const name = [...those, ...terminal][0]?.name.split(" ")[0];
		if (name !== undefined) await this.#keep([], [{ act: "ended", who: by.name, name }], root);
		this.#changed();
	}

	/** Whether `session`'s agents may ask to be Admin of `workspace`. */
	async mayAsk(session: SessionId, workspace: string, root: Root): Promise<boolean> {
		if (workspace !== (await this.#device(root)).pi) return true;
		return this.#choices.get(session)?.chosen !== "cut";
	}

	async preview(sessions: readonly SessionId[]): Promise<Preview> {
		const root = this.#ready();
		const at = await this.#device(root);
		const [admins, seen, terminals] = await Promise.all([
			this.#admins(at, root).catch(() => new Map<string, Has>()),
			this.#look(root).catch((): Seen => ({ of: new Map(), nobodys: [] })),
			this.#terminals(at, root),
		]);
		const asked = new Set<string>(sessions);
		const all = this.#rows();
		const may = new Set<SessionId>();
		await each(all, async ({ session }) => {
			if (await this.#may(session, at, root).catch(() => true)) may.add(session);
		});
		const rows = all.filter(({ session }) => (asked.size === 0 ? may.has(session) : asked.has(session)));
		const here: string[] = [];
		await each(rows, async ({ session, name }) => {
			if (
				await this.#conversationsHere(session, at, root).then(
					({ any }) => any,
					() => false,
				)
			)
				here.push(name);
		});
		const theirs = rows.flatMap(({ session }) => seen.of.get(session) ?? []);
		const those = new Set<string>(rows.map(({ session }) => session));
		const mcp: string[] = [];
		for (const { row, name } of this.#mcp.rows) {
			const server = row as string as ThingId;
			if (
				(
					await this.#mcpHeld(root)
						.then((held) => transportOf(server, held, root))
						.catch(() => null)
				)?.kind !== "stdio"
			)
				continue;
			for (const { session } of rows)
				if (await mayUse(session, server, this.#things!, root).catch(() => true)) {
					mcp.push(name);
					break;
				}
		}
		const opened: { session: SessionId; name: string }[] = [];
		const [one] = sessions;
		if (sessions.length === 1 && one !== undefined) {
			const could = new Map<WorkspaceId, Promise<boolean>>();
			for (const { session, name, parent } of all) {
				if (session === one || !may.has(session) || madeAt(session) < madeAt(one)) continue;
				if (!could.has(parent))
					could.set(
						parent,
						this.#couldOpen(one, parent, root).catch(() => false),
					);
				if (await could.get(parent)) opened.push({ session, name });
			}
		}
		return {
			...{ here: here.sort(), mcp, opened },
			working: rows.filter(({ working }) => working).map(({ name }) => name),
			admins: rows.filter(({ session }) => admins.has(session)).map(({ name }) => name),
			commands: theirs.filter(({ kind }) => kind === "command").length,
			terminals: terminals?.filter(({ session, sure }) => sure && those.has(session)).length ?? 0,
			programs: theirs.flatMap(({ kind, name }) => (kind === "program" ? [name] : [])),
		};
	}

	/** What the page shows. A part of it that doesn't answer is left out and told, and keeps nobody waiting for the rest. */
	async view(): Promise<View> {
		const root = this.#ready();
		const at = await this.#device(root);
		const troubles: string[] = [];
		const or = <T>(work: Promise<T>, instead: T): Promise<T> =>
			work.catch((error) => {
				troubles.push(words(error));
				return instead;
			});
		const [log, admins, seen, terminals] = await Promise.all([
			or(within("the store", this.#store!.log({}, root)), []),
			or(this.#admins(at, root), new Map<string, Has>()),
			or(this.#look(root), { of: new Map(), nobodys: [] } as Seen),
			this.#terminals(at, root),
		]);
		if (!this.#mcp.whole && this.#choices.size > 0) troubles.push("Pi's MCP servers are not all known yet");
		const rows = this.#rows();
		const known = new Set<string>(rows.map(({ session }) => session));
		const agents: AgentRow[] = [];
		await each(rows, async ({ session, name, parent, working }) => {
			const choice = this.#choices.get(session);
			// Not known, it may: never told as taken.
			const may = await or(this.#may(session, at, root), true);
			const left = [...(seen.of.get(session) ?? []), ...(terminals ?? []).filter((one) => one.session === session)];
			const doors: string[] = [];
			if (choice?.chosen === "cut")
				for (const [server, { name: door }] of this.#doors)
					if (await mayUse(session, server, this.#things!, root).catch(() => true)) doors.push(door);
			agents.push({
				...{ session, name, may, working, doors },
				place: parent === at.pi ? "" : (await or(this.#placeOf(parent, root), { name: "", kind: "" })).name,
				chosen: choice?.chosen ?? "free",
				since: choice?.since ?? madeAt(session),
				until: choice?.until ?? 0,
				admin: admins.has(session),
				wasAdmin: choice?.wasAdmin === true,
				ending:
					!may &&
					(this.#ending.has(session) || (choice?.chosen === "cut" && this.#mcpStale && this.#mcp.rows.length > 0)),
				left: may ? [] : left.map(bare),
				trouble: choice?.trouble ?? "",
			});
		});
		const order = new Map(rows.map(({ session }, n) => [session, n]));
		agents.sort((a, b) => order.get(a.session)! - order.get(b.session)!);
		// Of a session that is archived or gone, nobody answers for it here.
		const orphans = [...seen.of].flatMap(([session, those]) => (known.has(session) ? [] : those));
		const lost = (terminals ?? []).filter(({ session }) => !known.has(session));
		return {
			...{ ready: true, newOnes: this.#newOnes, log, trouble: [...new Set(troubles)].join(". ") },
			...{ agents, whole: this.#sessions.whole, seesPrograms: canLook, seesTerminals: terminals !== undefined },
			mcpOff: [...this.#stopped.values()].filter(({ server }) => !this.#doors.has(server)).map(({ name }) => name),
			everyone: this.#everyone(agents, admins),
			loose: [...lost, ...orphans, ...seen.nobodys].map(bare),
			plugins: this.#runtime()
				.plugins.rows()
				.all.flatMap(({ origin, manifest }) => (origin === "earendil" || manifest === null ? [] : [manifest.title]))
				.sort(),
		};
	}

	#everyone(agents: readonly AgentRow[], admins: ReadonlyMap<string, Has>): View["everyone"] {
		const at = this.#everyoneAt;
		if (at === 0) return NOBODY;
		const before = [...this.#before.values()];
		const known = new Set<string>(agents.map(({ session }) => session));
		return {
			...{ at, newOnes: this.#newBefore },
			missing: agents
				.filter(({ may, chosen }) => may && chosen !== "given" && chosen !== "lent")
				.map(({ name }) => name),
			admins: before.flatMap(({ session, admin, name }) =>
				admin && known.has(session) && admins.get(session)?.role !== true ? [name] : [],
			),
			stay: before.flatMap(({ session, chosen, until: end, name }) =>
				known.has(session) &&
				this.#choices.get(session)?.chosen === "cut" &&
				(chosen === "cut" || (chosen === "lent" && end <= Date.now()))
					? [name]
					: [],
			),
			raised: before.some(({ session, raised }) => raised && !admins.has(session)),
		};
	}

	async #placeOf(workspace: WorkspaceId, root: Root): Promise<{ name: string; kind: string }> {
		const had = this.#places.get(workspace);
		if (had !== undefined) return had;
		const place = await within(
			"a place",
			this.#asServer(async (own) => {
				const { info } = await own.get(Workspace, { workspace });
				return { name: info.value.name, kind: info.value.kind as string };
			}, root),
		);
		if (place.name !== "") this.#places.set(workspace, place);
		return place;
	}

	/** Lets go of what is kept of a session that was removed. */
	async forget(session: SessionId, root: Root): Promise<void> {
		this.#choices.delete(session);
		this.#before.delete(session);
		await this.#store!.forget({ sessions: [session] }, root);
	}
}
