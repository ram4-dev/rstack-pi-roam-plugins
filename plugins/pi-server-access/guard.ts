// Takes the machine from sessions' agents, and gives back what it took. Three things, and no more:
//
// - A note per session (`Cut`), written before anything is taken: what it had. While it stands, what it says never changes.
// - `#owed`: whether a session should be without the machine now. It has a note, or it is taken from everyone, or one
//   without it could have opened it.
// - `#settle`: makes one session be as it should. It only ever takes. Whoever shows up goes through it, and all do again
//   from time to time.
//
// It never gives on its own. Only `give` and `restore`, which a person presses, write back what a note says, and only
// where Pi still is as this left it; what a person changed in Pi meanwhile is left alone, and told.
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
import { each, over, soon, within, words } from "./limits.ts";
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
/** Whether the note says that it was taken: the others say that it is not this plugin's to take, or not now. */
const isCut = (note: Cut | undefined): note is Cut =>
	note !== undefined && note.how !== "given" && note.how !== "denied";

export class Guard {
	readonly #runtime: () => ServerRuntime;
	readonly #roles: Roles;
	readonly #running: Running;
	readonly #mcp: Mcp;
	readonly #listeners = new Set<() => void>();
	readonly #sessions = new Rows(AllSessions.name, () => this.#arrived());
	readonly #servers = new Rows(AllMcp.name, () => this.#heardServers());
	readonly #lines = new Map<SessionId, Promise<unknown>>();
	readonly #places = new Map<WorkspaceId, { name: string; kind: string }>();
	readonly #ending = new Set<SessionId>();
	/** Those there now that were looked at when they showed up, and where each was. */
	#here = new Map<SessionId, WorkspaceId>();
	/** Those without the machine for which the MCP servers were looked at, and where each was then. */
	readonly #checked = new Map<SessionId, WorkspaceId>();
	/** Those cut since the last look at the MCP servers began. */
	readonly #unlooked = new Set<SessionId>();
	#serversSeen = "";
	/** Those that nobody without the machine could have opened. */
	readonly #free = new Set<SessionId>();
	readonly #poke = { patrol: () => {}, mcp: () => {} };
	/** What persons decide comes one after the other. */
	#queue: Promise<unknown> = Promise.resolve();
	#root: Root | undefined;
	#store!: Reference<typeof Store>;
	/** What the store has, which only this writes. */
	#notes = new Map<SessionId, Cut>();
	#everyoneAt = 0;

	constructor(runtime: () => ServerRuntime) {
		this.#runtime = runtime;
		this.#roles = new Roles(runtime);
		this.#running = new Running(runtime, this.#roles);
		this.#mcp = new Mcp(this.#roles, (write) => this.#write(write));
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

	#inTurn<T>(work: () => Promise<T>): Promise<T> {
		const turn = this.#queue.then(work, work);
		this.#queue = turn.catch(() => undefined);
		return turn.finally(() => this.#changed());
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

	/** Kept in the store first: what this believes is never more than what it would know after a restart. */
	async #write(write: Write): Promise<void> {
		await within("the store", this.#store.write({ ...NOTHING, ...write }, this.#ready()));
		for (const session of write.gone ?? []) this.#notes.delete(session);
		for (const note of write.cuts ?? []) this.#notes.set(note.session, note);
		if (write.everyoneAt !== undefined) this.#everyoneAt = write.everyoneAt;
	}

	/** Notes what `row` has now, before it is taken. One that Pi gives nothing has nothing to be taken, nor given back. */
	async #note(row: Pick<Row, "session" | "name">, how: Cut["how"], openers = ""): Promise<Cut> {
		const { session, name } = row;
		const [own, admins] = await Promise.all([this.#roles.own(session), this.#roles.admins()]);
		const admin = admins.get(session);
		const note: Cut = {
			...{ session, name, at: Date.now(), how: own.row === "none" && !own.may ? "denied" : how, row: own.row },
			...{
				admin: admin?.role === true,
				extras: admin?.extras.join("\n") ?? "",
				lowered: false,
				openers,
				taken: false,
			},
			...{ trouble: own.may ? "still" : "", unfinished: true },
		};
		await this.#write({ cuts: [note] });
		return note;
	}

	/** Takes the machine from the session of `note`; `lower`: a person said to take its role over all of Pi too. */
	async #take(
		note: Cut,
		{ lower, who, act }: { lower: boolean; who: string; act: Noted["act"] | null },
	): Promise<Cut> {
		const { session, name } = note;
		const said: Noted[] = [];
		let now = note;
		let trouble = "";
		try {
			await this.#roles.setRow(session, "none");
			now = { ...note, taken: true };
			const admin = lower ? (await this.#roles.admins()).get(session) : undefined;
			if (admin !== undefined) {
				if (admin.role) {
					// Noted before it goes. One that a person gave it since the note is taken by a person too.
					now = { ...now, admin: true, extras: admin.extras.join("\n"), lowered: true };
					await this.#write({ cuts: [now] });
				}
				await this.#roles.lower(session, admin);
				said.push({ act: "adminGone", who, name });
			}
			if (await this.#roles.may(session)) trouble = (await this.#roles.admins()).has(session) ? "admin" : "still";
		} catch (error) {
			trouble = words(error);
		}
		if (trouble === "" && act !== null) said.push({ act, who, name });
		now = { ...now, trouble };
		await this.#write({ cuts: [now], notes: said });
		this.#checked.delete(session);
		this.#unlooked.add(session);
		this.#changed();
		return now;
	}

	/** Those without the machine that could have opened `row`, by their ids. */
	async #openersOf(row: Row): Promise<readonly SessionId[]> {
		const made = madeAt(row.session);
		const found: SessionId[] = [];
		await each(
			[...this.#notes.values()].filter((note) => isCut(note) && note.at <= made && note.session !== row.session),
			async ({ session }) => {
				if (await this.#couldOpen(session, row.parent)) found.push(session);
			},
		);
		return found;
	}

	/** Whoever opened it may be in the archive when all is given back: kept from its birth on. */
	async #keepOpeners(row: Row): Promise<void> {
		const openers = (await this.#openersOf(row)).join("\n");
		await this.#write({ cuts: [{ ...this.#notes.get(row.session)!, openers }] });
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

	/**
	 * Makes one session be as it should: without the machine if it is owed. It takes, and never gives. A person's change in
	 * Pi of one that was cut is left alone.
	 */
	#settle(row: Row): Promise<void> {
		const { session } = row;
		return this.#line(session, async () => {
			let note = this.#notes.get(session);
			const quiet = { lower: false, who: "" };
			if (note === undefined) {
				if (this.#everyoneAt > 0) {
					const late = madeAt(session) > this.#everyoneAt;
					let cut = await this.#note(row, "all", late ? "?" : "");
					if (cut.how === "all") cut = await this.#take(cut, { ...quiet, act: late ? "bornCut" : null });
					if (late) await this.#keepOpeners(row);
					if (isCut(cut) && cut.trouble === "") this.#end([session], !late);
					return;
				}
				if (this.#free.has(session)) return;
				const openers = await this.#openersOf(row);
				if (openers.length === 0) {
					this.#free.add(session);
					return;
				}
				const heir = await this.#note(row, "heir", openers.join("\n"));
				if (heir.how === "heir") await this.#take(heir, { ...quiet, act: "heirCut" });
				this.#end([session], false);
				return;
			}
			if (note.how === "given") return;
			if (note.openers === "?") {
				await this.#keepOpeners(row);
				note = this.#notes.get(session)!;
			}
			const own = await this.#roles.own(session);
			if (!own.may) {
				if (isCut(note) && (note.unfinished || note.trouble !== "")) this.#end([session], true);
				return;
			}
			if (own.person && note.taken) {
				// This kept it out and never writes one that lets in while a note stands: it is a person's word.
				if (note.trouble !== "changed") await this.#write({ cuts: [{ ...note, trouble: "changed" }] });
				return;
			}
			if (note.trouble === "admin" && (await this.#roles.admins()).has(session)) return;
			if (note.how === "denied") {
				// Pi didn't give it before and does now. Only while it is taken from everyone is it cut: from now, with what it
				// has now.
				if (this.#everyoneAt === 0 || own.person) return;
				note = await this.#note(row, "all");
				if (!isCut(note)) return;
			}
			// It was never taken: what it has now is what it had.
			else if (!note.taken) note = { ...note, row: own.row };
			const again = await this.#take(note, { ...quiet, act: note.taken ? "cutAgain" : null });
			if (again.trouble === "") this.#end([session], true);
		});
	}

	/** Whoever showed up is looked at at once, and waits for nobody. */
	#arrived(): void {
		if (this.#root === undefined || over(this.#root)) return;
		const rows = this.#rows();
		let moved = false;
		for (const row of rows) {
			if (this.#here.get(row.session) === row.parent) continue;
			void this.#look(row);
			moved = true;
		}
		// Back from the archive, one is new again; somewhere else, it may use other MCP servers.
		this.#here = new Map([
			...(this.#sessions.whole ? [] : this.#here),
			...rows.map(({ session, parent }) => [session, parent] as const),
		]);
		for (const [session, parent] of this.#checked)
			if (this.#here.get(session) !== parent) this.#checked.delete(session);
		if (moved) this.#poke.mcp();
		this.#changed();
	}

	/** One made, moved or gone: what was looked at isn't any more. */
	#heardServers(): void {
		const seen = this.#servers.rows
			.map(({ row, parent }) => `${row} ${parent}`)
			.sort()
			.join("\n");
		if (seen !== this.#serversSeen) this.#checked.clear();
		this.#serversSeen = seen;
		this.#poke.mcp();
	}

	/** Settles one, now or at the next round. */
	#look(row: Row): Promise<void> {
		return this.#settle(row).catch((error) => {
			const root = this.#ready();
			if (!over(root)) reportError("server access: one session is not as it should be yet", error, root);
		});
	}

	async #patrol(): Promise<void> {
		await each(this.#rows(), (row) => this.#look(row));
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
					await this.#line(session, async () => {
						const note = this.#notes.get(session);
						const trouble = failed.get(session) ?? "";
						if (isCut(note)) await this.#write({ cuts: [{ ...note, trouble, unfinished: trouble !== "" }] });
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
	async #cutThose(rows: readonly Pick<Row, "session" | "name">[], how: "one" | "all", lower: boolean, who: string) {
		const done: SessionId[] = [];
		await each(rows, (row) =>
			this.#line(row.session, async () => {
				const old = this.#notes.get(row.session);
				const stands = isCut(old);
				let note = stands ? old : await this.#note(row, how);
				// Cut by hand, it stays so when all is given back.
				if (how === "one" && isCut(note)) note = { ...note, how };
				// A person let it in since, in Pi, and cuts it again: what they gave it is what it had.
				if (note.trouble === "changed") note = { ...note, row: (await this.#roles.own(row.session)).row };
				if (!isCut(note)) return;
				const cut = await this.#take(note, { lower, who, act: how === "one" ? "cut" : null });
				if (cut.trouble === "") done.push(row.session);
			}).catch((error) => reportError("server access: one was not cut yet", error, this.#ready())),
		);
		this.#end(done, true);
	}

	cut(sessions: readonly SessionId[], lower: boolean, who: string): Promise<void> {
		return this.#inTurn(() => {
			const names = new Map(this.#rows().map(({ session, name }) => [session, name]));
			const rows = sessions.map((session) => ({ session, name: names.get(session) ?? "" }));
			return this.#cutThose(rows, "one", lower, who);
		});
	}

	cutAll(lower: boolean, who: string): Promise<void> {
		return this.#inTurn(async () => {
			// First of all: from here on, whoever shows up is born without it.
			const everyoneAt = this.#everyoneAt > 0 ? this.#everyoneAt : Date.now();
			await this.#write({ everyoneAt, notes: [{ act: "cutAll", who, name: "" }] });
			await this.#cutThose(this.#rows(), "all", lower, who);
		});
	}

	/**
	 * Gives one back what its note says it had, no more, and only where Pi is as this left it. What a person changed since is
	 * left as it is, and told in the log. In its line.
	 */
	async #give(note: Cut, who: string, quiet = false): Promise<void> {
		const { session, name, row, lowered, extras } = note;
		const said: Noted[] = [];
		const [own, admins] = await Promise.all([this.#roles.own(session), this.#roles.admins()]);
		// What administers Pi gets in over the row this wrote, which is there still.
		const left = !note.taken || (!own.person && (!own.may || admins.has(session)));
		if (left && note.taken && row !== "none") await this.#roles.setRow(session, row);
		if (!left || !quiet) said.push({ act: left ? "given" : "changed", who, name });
		if (lowered) {
			const changed = admins.has(session) || (await this.#roles.onPi(session));
			if (!changed) await this.#roles.raise(session, extras === "" ? [] : extras.split("\n"));
			said.push({ act: changed ? "adminChanged" : "adminBack", who, name });
		}
		// While others are without it, that this one was given it is a person's word, kept.
		const given: Cut = { ...note, how: "given", at: Date.now(), trouble: "", unfinished: false };
		await this.#write({ cuts: [given], notes: said });
	}

	give(session: SessionId, who: string): Promise<void> {
		return this.#inTurn(async () => {
			await this.#line(session, async () => {
				const note = this.#notes.get(session);
				if (!isCut(note)) throw invalid("args", "server access: nothing was taken from it here");
				await this.#give(note, who);
			});
			await this.#tidy();
		});
	}

	/** Whether `note` stays without the machine when all is given back: cut by hand, or opened by one that stays. */
	#stays(note: Cut | undefined, seen = new Set<string>()): boolean {
		if (!isCut(note) || seen.has(note.session)) return false;
		if (note.how !== "all") return true;
		seen.add(note.session);
		// Not known yet: it stays, rather than be given what it shouldn't have.
		return note.openers.split("\n").some((id) => id === "?" || this.#stays(this.#notes.get(id as SessionId), seen));
	}

	/** Undoes `cutAll`, and nothing else. Stopped halfway, it goes on when it is pressed again. */
	restore(who: string): Promise<void> {
		return this.#inTurn(async () => {
			if (this.#everyoneAt === 0) return;
			if (!this.#sessions.whole) throw invalid("args", "server access: Pi's sessions are not all known yet");
			const failed: unknown[] = [];
			// Those that go on being born are given it too, until none is left.
			for (let round = 0; round < 5; round++) {
				const here = new Set(this.#rows().map(({ session }) => session));
				const back = [...this.#notes.values()].filter(
					(note) => note.how === "all" && here.has(note.session) && !this.#stays(note),
				);
				if (back.length === 0 || failed.length > 0) break;
				await each(back, ({ session }) =>
					this.#line(session, async () => {
						const note = this.#notes.get(session);
						if (note?.how === "all") await this.#give(note, who, true);
					}).catch((error) => {
						failed.push(error);
					}),
				);
			}
			if (failed.length > 0) throw failed[0];
			const here = new Set(this.#rows().map(({ session }) => session));
			const rest = [...this.#notes.values()].filter(({ how }) => how === "all");
			await this.#write({
				everyoneAt: 0,
				// One in the archive can't be given anything there: it is told when it comes back. The others stay for whom
				// opened them.
				cuts: rest.map((note) => ({
					...note,
					how: this.#stays(note) ? "heir" : here.has(note.session) ? "all" : "away",
				})),
				notes: [{ act: "restored", who, name: "" }],
			});
			await this.#tidy();
		});
	}

	/** Forgets what no longer matters, and turns on the MCP servers that nobody without the machine could use. */
	async #tidy(): Promise<void> {
		const notes = [...this.#notes.values()];
		if (this.#everyoneAt === 0 && !notes.some(isCut))
			await this.#write({ gone: notes.map(({ session }) => session) });
		await this.#mcp.giveBack(() => this.#without());
	}

	/** Those without the machine now, by what was taken. */
	#without(): Without {
		const there = new Set(this.#rows().map(({ session }) => session));
		const cut = [...this.#notes.values()].filter(isCut).map(({ session }) => session);
		return { here: cut.filter((one) => there.has(one)), away: cut.filter((one) => !there.has(one)) };
	}

	/** Turns off each MCP server with a program here that one without the machine could use. */
	async #shut(): Promise<void> {
		if (!this.#servers.whole) return;
		const servers = this.#servers.rows.map(({ row, name, parent }) => ({
			...{ server: row as string as ThingId, name, place: parent },
		}));
		const seen = this.#serversSeen;
		this.#unlooked.clear();
		const were = this.#rows().filter(({ session }) => isCut(this.#notes.get(session)));
		await this.#mcp.shut(servers, () => this.#without());
		// Unless one moved, or a server did, meanwhile.
		if (seen === this.#serversSeen)
			for (const { session, parent } of were)
				if (this.#here.get(session) === parent && !this.#unlooked.has(session)) this.#checked.set(session, parent);
		this.#changed();
	}

	/** Turns one MCP server on again, once nobody without the machine is left for whom it was turned off. */
	mcpOn(server: ThingId): Promise<void> {
		return this.#inTurn(async () => {
			await this.#mcp.giveBack(() => this.#without(), server);
		});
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
			// Not known, it may: never told as taken.
			const may = await or(this.#roles.may(session), true);
			const left = [...(seen.of.get(session) ?? []), ...(terminals ?? []).filter((one) => one.session === session)];
			agents[at] = {
				...{ session, name, may, working, admin: admins.has(session), left: may ? [] : left.map(bare) },
				place: parent === this.#roles.pi ? "" : (await or(this.#placeOf(parent), { name: "", kind: "" })).name,
				how: note?.how ?? "free",
				since: isCut(note) ? note.at : madeAt(session),
				lowered: isCut(note) && note.lowered,
				opener: (note?.openers.split("\n") ?? [])
					.flatMap((id) => (id === "" ? [] : [this.#notes.get(id as SessionId)?.name ?? ""]))
					.join(", "),
				ending:
					!may &&
					isCut(note) &&
					(this.#ending.has(session) ||
						(!(this.#servers.whole && this.#servers.rows.length === 0) && this.#checked.get(session) !== parent)),
				doors: isCut(note) ? this.#mcp.doorsOf(session) : [],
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
			mcpOff: this.#mcp.off([...this.#notes.values()].filter(isCut).map(({ session }) => session)),
			everyone:
				this.#everyoneAt === 0
					? NOBODY
					: {
							at: this.#everyoneAt,
							missing: agents.flatMap(({ may, how, trouble, name }) =>
								may && how !== "given" && trouble !== "changed" ? [name] : [],
							),
							admins: names(all.filter((note) => note.lowered && known.has(note.session) && !this.#stays(note))),
							stay: names(
								[...this.#notes.values()].filter((note) => known.has(note.session) && this.#stays(note)),
							),
							away: names(all.filter((note) => !known.has(note.session) && !this.#stays(note))),
						},
			loose: [...lost, ...orphans, ...seen.nobodys].map(bare),
			plugins: this.#runtime()
				.plugins.rows()
				.all.flatMap(({ origin, manifest }) => (origin === "earendil" || manifest === null ? [] : [manifest.title]))
				.sort(),
		};
	}
}
