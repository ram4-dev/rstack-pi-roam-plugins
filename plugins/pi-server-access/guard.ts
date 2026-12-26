// Takes the machine from sessions' agents, and gives back what it took. Two rules:
//
// - A picture of what a session has is kept before anything is taken from it, and never changes. What comes to it later,
//   from whomever, is taken again and logged, and never added to the picture. One born while others are cut has none: it
//   is to be as Pi makes one in its place.
// - What a person decided is kept before it is done, and `#settle` makes Pi be so: it takes, or gives back the picture and
//   no more. Whoever shows up goes through it, and all do again from time to time: what was left halfway is gone on with.
//
// Taking waits for nothing but Pi's own answer, each session in a line of its own; ending what one runs comes after, apart.

import {
	invalid,
	type Reference,
	reportError,
	type SessionId,
	ShareList,
	sessionOf,
	type ThingId,
	Workspace,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import type { AgentRow, Live, Preview, View } from "./contract.ts";
import { each, Lines, over, soon, within, words } from "./limits.ts";
import { AllMcp, Mcp, type Without } from "./mcp.ts";
import { accessPlugin } from "./plugin.ts";
import { canLook, type Seen } from "./processes.ts";
import { type Admin, Roles, type Root } from "./roles.ts";
import { Rows } from "./rows.ts";
import { Running } from "./running.ts";
import { type Cut, type Noted, Store } from "./store.ts";

type Row = { session: SessionId; name: string; parent: WorkspaceId; working: boolean };
type Write = Partial<Parameters<Reference<typeof Store>["write"]>[0]>;

/** Every session of this Pi that isn't archived, the newest first. */
export const AllSessions = accessPlugin.selection("sessions", {
	kinds: [SessionWorkspace],
	depth: "everything",
	sort: [{ by: "madeAt", dir: "desc" }],
});

/** A collie's place (`ram4.captains`): its first session is the collie, which opens the others there. */
const COLLIE_PLACE = "ram4.captains.captain";
const PATROL_MS = 15_000;
const NOTHING = { cuts: [], gone: [], stopped: [], started: [], everyoneAt: -1, notes: [] };
const NOBODY: View["everyone"] = { at: 0, missing: [], admins: [], stay: [], away: [] };
export const EMPTY: View = {
	...{ ready: false, everyone: NOBODY, agents: [], whole: false, mcpOff: [], loose: [] },
	...{ seesPrograms: canLook, seesTerminals: true, plugins: [], log: [], trouble: "" },
};

/** When a session was made: its id is a UUIDv7, which begins with it. */
export const madeAt = (session: string): number => Number.parseInt(session.replaceAll("-", "").slice(0, 12), 16) || 0;
const bare = ({ id, kind, name, folder, since, sure }: Live): Live => ({ id, kind, name, folder, since, sure });
/** Whether something was taken from it that isn't back yet. */
const isCut = (note: Cut | undefined): note is Cut => note !== undefined && note.how !== "given";
/** Whether it is to be without the machine. */
const isOut = (note: Cut | undefined): note is Cut => isCut(note) && note.how !== "back";
/** Whether it was without it already when everyone was cut: there is nothing to give back. */
const isDenied = ({ row, admin }: Cut): boolean => row === "none" && !admin;

export class Guard {
	readonly #runtime: () => ServerRuntime;
	readonly #roles: Roles;
	readonly #running: Running;
	readonly #mcp: Mcp;
	readonly #listeners = new Set<() => void>();
	readonly #sessions = new Rows(AllSessions.name, () => this.#arrived());
	readonly #servers = new Rows(AllMcp.name, () => this.#heardServers());
	readonly #lines = new Lines<SessionId>();
	readonly #places = new Map<WorkspaceId, { name: string; kind: string }>();
	readonly #ending = new Set<SessionId>();
	/** Those there now that were looked at when they showed up, and where each was. */
	#here = new Map<SessionId, WorkspaceId>();
	/** Counts what happens. When each was cut or moved last, when an MCP server was, and when the last whole look at them began. */
	#clock = 0;
	readonly #stirred = new Map<SessionId, number>();
	#serversStirred = 0;
	#serversLooked = -1;
	#serversSeen = "";
	/** Those that nobody without the machine could have opened. */
	readonly #free = new Set<SessionId>();
	readonly #poke = { patrol: () => {}, mcp: () => {} };
	#root: Root | undefined;
	#store!: Reference<typeof Store>;
	/** What the store has, which only this writes. */
	#notes = new Map<SessionId, Cut>();
	#everyoneAt = 0;

	constructor(runtime: () => ServerRuntime) {
		this.#runtime = runtime;
		this.#roles = new Roles(runtime);
		this.#running = new Running(runtime, this.#roles);
		this.#mcp = new Mcp(
			this.#roles,
			(write) => this.#write(write),
			(server) => this.#servers.rows.find(({ row }) => (row as string) === server)?.parent,
		);
	}

	/** Tells `listener` when something here changed; answers how to stop. */
	listen(listener: () => void): () => void {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	}

	#changed(): void {
		for (const listener of this.#listeners) listener();
	}

	/** Looks after everything until `root` ends: each thing by itself, so that none waits for another. */
	async run(root: Root): Promise<void> {
		await this.#roles.open(root);
		this.#store = await root.get(Store, {});
		const { cuts, stopped, everyoneAt } = await this.#store.all({}, root);
		this.#notes = new Map(cuts.map((note) => [note.session, note]));
		this.#everyoneAt = everyoneAt;
		this.#mcp.open(stopped, root);
		this.#root = root;
		const alone = async (what: string, work: () => Promise<unknown>, poke?: "patrol" | "mcp") => {
			while (!over(root)) {
				const poked = new Promise<void>((resolve) => {
					if (poke !== undefined) this.#poke[poke] = resolve;
				});
				try {
					await work();
				} catch (error) {
					if (!over(root)) reportError(`server access: ${what}`, error, root);
				}
				await Promise.race([poked, soon(poke === undefined ? 1_000 : PATROL_MS, root)]);
			}
		};
		const scope: Parameters<Rows["run"]>[0] = (fn, context) =>
			this.#runtime().host.root((own) => fn(own as Root), context);
		await Promise.all([
			alone("sessions are not followed", () => this.#sessions.run(scope, root)),
			alone("MCP servers are not followed", () => this.#servers.run(scope, root)),
			alone("what was taken is not looked at", () => this.#patrol(), "patrol"),
			alone("MCP servers are not looked after", () => this.#shut(), "mcp"),
			alone("roles on the machine are seen late", () =>
				// One written by anyone is looked at at once.
				this.#runtime().host.root(
					async (own) => {
						const { pi, device } = this.#roles;
						const { list } = await own.get(ShareList, { workspace: pi, thing: device });
						const watch = await list.watch(own as Root);
						watch.start(async () => this.#poke.patrol());
						await soon(2 ** 30, own as Root);
					},
					root,
					{ principal: { kind: "person", person: this.#roles.owner, name: "" } },
				),
			),
		]);
	}

	#ready(): Root {
		if (this.#root === undefined) throw invalid("args", "server access: still starting");
		return this.#root;
	}

	#rows(): readonly Row[] {
		return this.#sessions.rows.map(({ row, name, parent, attention }) => ({
			session: sessionOf(row as WorkspaceId),
			...{ name, parent, working: attention === "working" },
		}));
	}

	/** What persons decide comes one after the other. */
	#inTurn<T>(work: () => Promise<T>): Promise<T> {
		return this.#lines.in("" as SessionId, work).finally(() => this.#changed());
	}

	/** Kept in the store first: what this believes is never more than what it would know after a restart. */
	async #write(write: Write): Promise<void> {
		await within("the store", this.#store.write({ ...NOTHING, ...write }, this.#ready()));
		for (const session of write.gone ?? []) this.#notes.delete(session);
		for (const note of write.cuts ?? []) this.#notes.set(note.session, note);
		if (write.everyoneAt !== undefined) this.#everyoneAt = write.everyoneAt;
	}

	/**
	 * Keeps what `row` has now, before anything is taken. `openers`: it was born while others were cut, and has nothing of its
	 * own but, maybe, that it is kept out. Nothing is noted of one kept out already, unless everyone is cut.
	 */
	async #picture(row: Row, how: Cut["how"], openers?: string): Promise<Cut | undefined> {
		const { session, name } = row;
		const [own, admins] = await Promise.all([this.#roles.own(session), this.#roles.admins()]);
		const born = openers !== undefined;
		const admin = born ? undefined : admins.get(session);
		const note: Cut = {
			...{ session, name, at: Date.now(), how, row: born && own.row !== "none" ? "" : own.row },
			...{ admin: admin?.role === true, extras: admin?.extras.join("\n") ?? "", lowered: false },
			...{ openers: openers ?? "", trouble: "still", unfinished: true },
		};
		if (how !== "all" && isDenied(note)) return undefined;
		await this.#write({ cuts: [note] });
		return note;
	}

	/** Takes the machine from the session of `note`; `lower`: a person said to take its role over all of Pi too. */
	async #take(note: Cut, act: Noted["act"] | null, { lower = false, who = "" } = {}): Promise<Cut> {
		const { session, name } = note;
		const said: Noted[] = [];
		let now = note;
		let trouble = "";
		this.#stirred.set(session, ++this.#clock);
		try {
			await this.#roles.setRow(session, "none");
			const admin = lower ? (await this.#roles.admins()).get(session) : undefined;
			if (admin !== undefined) {
				// Kept before it goes. One that isn't in the picture goes for good.
				if (admin.role) now = { ...note, lowered: note.admin };
				await this.#write({ cuts: [now] });
				await this.#roles.lower(session, admin);
				said.push({ act: "adminGone", who, name });
			}
			if (await this.#roles.may(session)) trouble = (await this.#roles.admins()).has(session) ? "admin" : "still";
		} catch (error) {
			trouble = words(error);
		}
		if (act === "cutAgain") said.push({ act: trouble === "" ? act : "changed", who, name });
		else if (act !== null && trouble === "") said.push({ act, who, name });
		now = { ...now, trouble, unfinished: true };
		await this.#write({ cuts: [now], notes: said });
		this.#changed();
		return now;
	}

	/** Those without the machine that could have opened `row`, by their ids. */
	async #openersOf(row: Row): Promise<readonly SessionId[]> {
		const made = madeAt(row.session);
		const found: SessionId[] = [];
		await each(
			[...this.#notes.values()].filter((note) => isOut(note) && note.at <= made && note.session !== row.session),
			async ({ session }) => {
				if (await this.#couldOpen(session, row.parent)) found.push(session);
			},
		);
		return found;
	}

	/** Whether the agents of `session` could open one in `parent`. */
	async #couldOpen(session: SessionId, parent: WorkspaceId): Promise<boolean> {
		if ((await this.#placeOf(parent)).kind === COLLIE_PLACE) {
			const [first] = this.#rows()
				.filter((row) => row.parent === parent)
				.sort((a, b) => madeAt(a.session) - madeAt(b.session));
			if (first?.session === session) return true;
		}
		return (await this.#roles.ticks(session, parent, parent)).includes("make");
	}

	async #placeOf(workspace: WorkspaceId): Promise<{ name: string; kind: string }> {
		const had = this.#places.get(workspace);
		if (had !== undefined) return had;
		const place = await this.#roles.asServer("a place", async (own) => {
			const { info } = await own.get(Workspace, { workspace });
			return { name: info.value.name, kind: info.value.kind as string };
		});
		if (place.name !== "") this.#places.set(workspace, place);
		return place;
	}

	/** Makes Pi be as it was decided of one session, or as follows from what was of others. `who` pressed for it. */
	#settle(row: Row, who = ""): Promise<void> {
		const { session } = row;
		return this.#lines.in(session, async () => {
			let note = this.#notes.get(session);
			let act: Noted["act"] | null = note?.trouble === "" ? "cutAgain" : null;
			const fresh = note === undefined;
			const everyoneAt = this.#everyoneAt;
			const late = fresh && madeAt(session) > everyoneAt;
			if (note === undefined) {
				if (everyoneAt === 0 && this.#free.has(session)) return;
				const openers = everyoneAt === 0 ? (await this.#openersOf(row)).join("\n") : late ? "?" : undefined;
				if (openers === "") this.#free.add(session);
				else note = await this.#picture(row, everyoneAt === 0 ? "heir" : "all", openers);
				act = everyoneAt === 0 ? "heirCut" : late ? "bornCut" : null;
			}
			if (!isCut(note)) return;
			if (isOut(note)) {
				const may = fresh || (await this.#roles.may(session));
				const above = may && note.trouble === "admin" && (await this.#roles.admins()).has(session);
				if (may && !above) note = await this.#take(note, act);
				if (may ? note.trouble === "" : note.unfinished) this.#end([session], !late);
			}
			if (note.openers === "?") {
				// Whoever opened it may be in the archive when all is given back: kept from its birth on.
				note = { ...note, openers: (await this.#openersOf(row)).join("\n") };
				await this.#write({ cuts: [note] });
			}
			if (note.how === "all" && this.#everyoneAt === 0) {
				// All was given back while this one was being cut.
				note = { ...note, how: this.#stays(note) ? "heir" : "back" };
				await this.#write({ cuts: [note] });
			}
			if (note.how === "back") await this.#giveBack(note, who);
		});
	}

	/** Writes back the picture. Its note stands until that is done, and all that comes of it is kept. In its line. */
	async #giveBack(note: Cut, who: string): Promise<void> {
		const { session, name, row, lowered, extras } = note;
		const said: Noted[] = [];
		let trouble = "";
		try {
			const late = this.#roles.late(session);
			await this.#roles.setRow(session, row);
			if (late !== undefined) {
				// One that Pi hadn't answered may have been written over it.
				await within("an earlier change of its role", late);
				await this.#roles.setRow(session, row);
			}
			if (lowered) {
				await this.#roles.raise(session, extras === "" ? [] : extras.split("\n"));
				said.push({ act: "adminBack", who, name });
			}
			await this.#mcp.release();
		} catch (error) {
			trouble = words(error);
		}
		// While others are without it, that this one was given it is a person's word, kept.
		const how = trouble === "" ? "given" : "back";
		await this.#write({ cuts: [{ ...note, how, trouble, unfinished: false }], notes: trouble === "" ? said : [] });
		this.#poke.patrol();
	}

	/** Whoever showed up is looked at at once, and waits for nobody. */
	#arrived(): void {
		if (this.#root === undefined || over(this.#root)) return;
		const rows = this.#rows();
		const moved = rows.filter(({ session, parent }) => this.#here.get(session) !== parent);
		// Back from the archive, one is new again; somewhere else, it may use other MCP servers.
		this.#here = new Map([
			...(this.#sessions.whole ? [] : this.#here),
			...rows.map(({ session, parent }) => [session, parent] as const),
		]);
		for (const row of moved) {
			this.#stirred.set(row.session, ++this.#clock);
			void this.#look(row);
		}
		if (moved.length > 0) this.#poke.mcp();
		this.#changed();
	}

	/** One made, moved or gone: what was looked at isn't any more. */
	#heardServers(): void {
		const seen = this.#servers.rows
			.map(({ row, parent }) => `${row} ${parent}`)
			.sort()
			.join("\n");
		if (seen !== this.#serversSeen) this.#serversStirred = ++this.#clock;
		this.#serversSeen = seen;
		this.#poke.mcp();
	}

	/** Settles one, now or at the next round. */
	#look(row: Row, who?: string): Promise<void> {
		return this.#settle(row, who).catch((error) => {
			const root = this.#ready();
			if (!over(root)) reportError("server access: one session is not as it should be yet", error, root);
		});
	}

	async #patrol(): Promise<void> {
		await each(this.#rows(), (row) => this.#look(row));
		await this.#tidy();
	}

	/** Ends what `sessions` run, without holding up anybody. */
	#end(sessions: readonly SessionId[], turns: boolean): void {
		const root = this.#ready();
		this.#poke.mcp();
		const those = sessions.filter((session) => !this.#ending.has(session));
		if (those.length === 0) return;
		for (const session of those) this.#ending.add(session);
		void (async () => {
			try {
				const failed = await this.#running
					.end(those, turns, root)
					.catch((error) => new Map(those.map((session) => [session as string, words(error)])));
				for (const session of those)
					await this.#lines.in(session, async () => {
						const note = this.#notes.get(session);
						const trouble = failed.get(session) ?? "";
						if (isOut(note)) await this.#write({ cuts: [{ ...note, trouble, unfinished: trouble !== "" }] });
					});
			} catch (error) {
				if (!over(root)) reportError("server access: what one runs was not ended", error, root);
			} finally {
				for (const session of those) this.#ending.delete(session);
				this.#changed();
			}
		})();
	}

	/** By a person's word: takes it from `rows`, whatever was given back before. What a standing note says stays. */
	async #cutThose(rows: readonly Row[], how: "one" | "all", lower: boolean, who: string) {
		const done: SessionId[] = [];
		await each(rows, (row) =>
			this.#lines
				.in(row.session, async () => {
					const old = this.#notes.get(row.session);
					let note = isCut(old) ? old : await this.#picture(row, how);
					if (note === undefined) return;
					// Cut by hand, it stays so when all is given back.
					const by = how === "one" ? !isDenied(note) : !isOut(note) || note.how === "away";
					if (by && note.how !== how) {
						note = { ...note, how };
						await this.#write({ cuts: [note] });
					}
					const cut = await this.#take(note, how === "one" ? "cut" : null, { lower, who });
					if (cut.trouble === "") done.push(row.session);
				})
				.catch((error) => reportError("server access: one was not cut yet", error, this.#ready())),
		);
		this.#end(done, true);
	}

	cut(sessions: readonly SessionId[], lower: boolean, who: string): Promise<void> {
		return this.#inTurn(() =>
			this.#cutThose(
				this.#rows().filter(({ session }) => sessions.includes(session)),
				"one",
				lower,
				who,
			),
		);
	}

	cutAll(lower: boolean, who: string): Promise<void> {
		return this.#inTurn(async () => {
			// First of all: from here on, whoever shows up is born without it.
			const everyoneAt = this.#everyoneAt > 0 ? this.#everyoneAt : Date.now();
			await this.#write({ everyoneAt, notes: [{ act: "cutAll", who, name: "" }] });
			await this.#cutThose(this.#rows(), "all", lower, who);
		});
	}

	/** Does what a person decided of `rows`, and lets go of what no longer matters. What fails is told, and tried again. */
	async #finish(rows: readonly Row[], who: string): Promise<void> {
		await each(rows, (row) => this.#look(row, who));
		await this.#tidy();
		await this.#mcp.giveBack(() => this.#without());
	}

	give(session: SessionId, who: string): Promise<void> {
		return this.#inTurn(async () => {
			const row = this.#rows().find((one) => one.session === session);
			await this.#lines.in(session, async () => {
				const note = this.#notes.get(session);
				if (!isCut(note) || isDenied(note) || row === undefined)
					throw invalid("args", "server access: nothing was taken from it here");
				if (note.how === "back") return;
				await this.#write({
					cuts: [{ ...note, how: "back", trouble: "" }],
					notes: [{ act: "given", who, name: note.name }],
				});
			});
			await this.#finish([row!], who);
		});
	}

	/** Whether `note` stays without the machine when all is given back: cut by hand, or opened by one that stays. */
	#stays(note: Cut | undefined, seen = new Set<string>()): boolean {
		if (!isOut(note) || isDenied(note) || seen.has(note.session)) return false;
		if (note.how !== "all") return true;
		seen.add(note.session);
		// Not known yet: it stays, rather than be given what it shouldn't have.
		return note.openers.split("\n").some((id) => id === "?" || this.#stays(this.#notes.get(id as SessionId), seen));
	}

	/** Undoes `cutAll`, and nothing else. */
	restore(who: string): Promise<void> {
		return this.#inTurn(async () => {
			if (this.#everyoneAt === 0) return;
			if (!this.#sessions.whole) throw invalid("args", "server access: Pi's sessions are not all known yet");
			const here = new Set(this.#rows().map(({ session }) => session));
			const all = [...this.#notes.values()].filter(({ how }) => how === "all");
			// In the archive nothing can be given: it is told when one comes back, unless there is nothing to give.
			await this.#write({
				everyoneAt: 0,
				cuts: all.map((note) => ({
					...note,
					how: this.#stays(note) ? "heir" : isDenied(note) || here.has(note.session) ? "back" : "away",
				})),
				notes: [{ act: "restored", who, name: "" }],
			});
			// Those that were being cut right then too.
			await this.#finish(
				this.#rows().filter(({ session }) => this.#notes.has(session) || this.#lines.has(session)),
				who,
			);
		});
	}

	/** Once nobody is without it, forgets whom it was given back. */
	async #tidy(): Promise<void> {
		const notes = [...this.#notes.values()];
		if (notes.length > 0 && this.#everyoneAt === 0 && !notes.some(isCut))
			await this.#write({ gone: notes.map(({ session }) => session) });
	}

	/** Those without the machine now, by what was taken. */
	#without(): Without {
		const there = new Set(this.#rows().map(({ session }) => session));
		const cut = [...this.#notes.values()].filter(isOut).map(({ session }) => session);
		return { here: cut.filter((one) => there.has(one)), away: cut.filter((one) => !there.has(one)) };
	}

	/** Turns off each MCP server with a program here that one without the machine could use. */
	async #shut(): Promise<void> {
		if (!this.#servers.whole) return;
		const servers = this.#servers.rows.map(({ row, name }) => ({ server: row as string as ThingId, name }));
		const began = ++this.#clock;
		await this.#mcp.shut(servers, () => this.#without());
		this.#serversLooked = began;
		this.#changed();
	}

	/** Turns one MCP server on again, once nobody without the machine is left for whom it was turned off. */
	mcpOn(server: ThingId): Promise<void> {
		return this.#inTurn(() => this.#mcp.giveBack(() => this.#without(), server));
	}

	/** Ends one thing a person pressed in the list. It holds up nobody. */
	async end(id: string, who: string): Promise<void> {
		const name = await this.#running.endOne(id, this.#ready());
		if (name !== undefined) await this.#write({ notes: [{ act: "ended", who, name }] });
		this.#changed();
	}

	/** Whether `session`'s agents may ask to be Admin of `workspace`. */
	mayAsk(session: SessionId, workspace: string): boolean {
		return workspace !== this.#roles.pi || !isCut(this.#notes.get(session));
	}

	/** Lets go of a session that was removed. Those it opened while it was cut stay as they are. */
	async forget(session: SessionId): Promise<void> {
		const note = this.#notes.get(session);
		if (note === undefined) return;
		const heirs = this.#stays(note)
			? [...this.#notes.values()].filter(
					({ how, openers }) => how === "all" && openers.split("\n").includes(session),
				)
			: [];
		await this.#write({ gone: [session], cuts: heirs.map((heir) => ({ ...heir, how: "heir" })) });
	}

	async preview(sessions: readonly SessionId[]): Promise<Preview> {
		const root = this.#ready();
		const [admins, seen, terminals] = await Promise.all([
			this.#roles.admins().catch(() => new Map<string, Admin>()),
			this.#running.look(root).catch((): Seen => ({ of: new Map(), nobodys: [] })),
			this.#running.terminals(root),
		]);
		const asked = new Set<string>(sessions);
		const all = this.#rows();
		const may = new Set<SessionId>();
		await each(all, async ({ session }) => {
			if (await this.#roles.may(session).catch(() => true)) may.add(session);
		});
		const rows = all.filter(({ session }) => (asked.size === 0 ? may.has(session) : asked.has(session)));
		const those = new Set<string>(rows.map(({ session }) => session));
		const here: string[] = [];
		await each(rows, async ({ session, name }) => {
			if ((await this.#running.here(session).catch(() => undefined))?.any) here.push(name);
		});
		const opened: { session: SessionId; name: string }[] = [];
		const [one] = sessions;
		if (sessions.length === 1 && one !== undefined) {
			const could = new Map<WorkspaceId, Promise<boolean>>();
			for (const { session, name, parent } of all) {
				if (session === one || !may.has(session) || madeAt(session) < madeAt(one)) continue;
				if (!could.has(parent))
					could.set(
						parent,
						this.#couldOpen(one, parent).catch(() => false),
					);
				if (await could.get(parent)) opened.push({ session, name });
			}
		}
		const theirs = rows.flatMap(({ session }) => seen.of.get(session) ?? []);
		return {
			...{ here: here.sort(), opened },
			mcp: await this.#mcp.usedBy(
				this.#servers.rows.map(({ row, name }) => ({ server: row as string as ThingId, name })),
				rows.map(({ session }) => session),
			),
			admins: rows.filter(({ session }) => admins.has(session)).map(({ name }) => name),
			commands: theirs.filter(({ kind }) => kind === "command").length,
			terminals: terminals?.filter(({ session, sure }) => sure && those.has(session)).length ?? 0,
			programs: theirs.flatMap(({ kind, name }) => (kind === "program" ? [name] : [])),
		};
	}

	/** What the page shows. What doesn't answer is told, and keeps nobody waiting for the rest. */
	async view(): Promise<View> {
		const root = this.#ready();
		const troubles: string[] = [];
		const or = <T>(work: Promise<T>, instead: T): Promise<T> =>
			work.catch((error) => {
				troubles.push(words(error));
				return instead;
			});
		const [log, admins, seen, terminals] = await Promise.all([
			or(within("the store", this.#store.log({}, root)), []),
			or(this.#roles.admins(), new Map<string, Admin>()),
			or(this.#running.look(root), { of: new Map(), nobodys: [] } as Seen),
			this.#running.terminals(root),
		]);
		if (!this.#servers.whole && this.#notes.size > 0) troubles.push("Pi's MCP servers are not all known yet");
		const rows = this.#rows();
		const agents: AgentRow[] = new Array(rows.length);
		await each(rows.entries(), async ([at, { session, name, parent, working }]) => {
			const note = this.#notes.get(session);
			const out = isOut(note);
			const denied = isCut(note) && isDenied(note);
			// Not known, it may: never told as taken.
			const may = await or(this.#roles.may(session), true);
			const left = [...(seen.of.get(session) ?? []), ...(terminals ?? []).filter((one) => one.session === session)];
			agents[at] = {
				...{ session, name, may, working, admin: admins.has(session), left: may ? [] : left.map(bare) },
				place: parent === this.#roles.pi ? "" : (await or(this.#placeOf(parent), { name: "", kind: "" })).name,
				how: denied ? "denied" : (note?.how ?? "free"),
				since: isCut(note) && !denied ? note.at : madeAt(session),
				lowered: isCut(note) && note.lowered,
				opener: (note?.openers.split("\n") ?? [])
					.flatMap((id) => (id === "" ? [] : [this.#notes.get(id as SessionId)?.name ?? ""]))
					.join(", "),
				ending:
					!may &&
					out &&
					(this.#ending.has(session) ||
						(!(this.#servers.whole && this.#servers.rows.length === 0) &&
							Math.max(this.#stirred.get(session) ?? 0, this.#serversStirred) > this.#serversLooked)),
				doors: out ? this.#mcp.doorsOf(session) : [],
				trouble: note === undefined || note.how === "given" ? "" : note.trouble,
			};
		});
		const known = new Set<string>(rows.map(({ session }) => session));
		// Of a session that is archived or gone, nobody answers for it here.
		const orphans = [...seen.of].flatMap(([session, those]) => (known.has(session) ? [] : those));
		const lost = (terminals ?? []).filter(({ session }) => !known.has(session));
		const all = [...this.#notes.values()].filter(({ how }) => how === "all");
		const names = (those: readonly Cut[]) => those.map(({ name }) => name);
		return {
			...{ ready: true, log, trouble: [...new Set(troubles)].join(". "), agents, whole: this.#sessions.whole },
			...{ seesPrograms: canLook, seesTerminals: terminals !== undefined },
			mcpOff: this.#mcp.off([...this.#notes.values()].filter(isOut).map(({ session }) => session)),
			everyone:
				this.#everyoneAt === 0
					? NOBODY
					: {
							at: this.#everyoneAt,
							missing: agents.flatMap(({ may, how, name }) =>
								may && how !== "given" && how !== "back" ? [name] : [],
							),
							admins: names(all.filter((note) => note.lowered && known.has(note.session) && !this.#stays(note))),
							stay: names(
								[...this.#notes.values()].filter((note) => known.has(note.session) && this.#stays(note)),
							),
							away: names(
								all.filter((note) => !known.has(note.session) && !this.#stays(note) && !isDenied(note)),
							),
						},
			loose: [...lost, ...orphans, ...seen.nobodys].map(bare),
			plugins: this.#runtime()
				.plugins.rows()
				.all.flatMap(({ origin, manifest }) => (origin === "earendil" || manifest === null ? [] : [manifest.title]))
				.sort(),
		};
	}
}
