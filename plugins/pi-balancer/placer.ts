// Opens sessions where there is room: finds the asker's machines, chooses (`choose.ts`), keeps the place, then runs the
// make. One choice at a time in the whole Pi, from the count to the place kept, so two at once never both take the last
// one; the makes themselves run side by side.

import {
	BACKGROUND_CONTEXT,
	type Context,
	type Ctx,
	foldName,
	idOf,
	invalid,
	type PiRoamPrincipal,
	reportError,
	type SessionId,
	until,
	uuidv7,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { placedLocation } from "@earendil-works/pi-roam/v1/server/environments";
import type { LocationChoiceInput } from "@earendil-works/pi-roam/v1/sessions";
import { anyway, type Candidate, choose, reason, refusal } from "./choose.ts";
import {
	BalancerKind,
	type BusyRules,
	type Config,
	type Discarded,
	type FileView,
	type MachineRule,
	type MachinesNow,
	NEW_MACHINE,
	REPO_PATTERN,
	type Wanted,
} from "./contract.ts";
import { refresh } from "./file.ts";
import { Gauge, inTime, rowsFor, rowsOfPi, type Server, why } from "./gauge.ts";
import { governed } from "./governed.ts";
import { limitOf } from "./limits.ts";
import { lines } from "./lines.ts";
import type { Heavy, Told } from "./measure.ts";
import { BalancerStore, type Kept } from "./store.ts";
import { takenNow, workplaceOf } from "./taken.ts";

type Root = Ctx<PiRoamPrincipal>;

/** Who asks, and where the session is to be made: the machines are those they may use there. */
export type Asker = { readonly principal: PiRoamPrincipal; readonly workspace: WorkspaceId };

export type PlaceAsked = Wanted & {
	/** What its work will need, in GB. */
	readonly ramGb?: number | undefined;
	readonly machine?: string | undefined;
	readonly folder?: string | undefined;
	/** Where the asker's sessions start, used when its machine is chosen; else a new folder. */
	readonly usual?: LocationChoiceInput | null | undefined;
};

export type Placed =
	| {
			readonly opened: true;
			readonly session: SessionId;
			readonly machine: string;
			readonly folder: string | null;
			readonly why: string;
			readonly discarded: readonly Discarded[];
	  }
	| {
			readonly opened: false;
			readonly why: string;
			/** It waits: its place in the queue, 1 for the next. */
			readonly place?: number;
			readonly discarded: readonly Discarded[];
	  };

/** How a session that may wait is known in the queue; `extra`: what its `origin` keeps with it. */
export type Ticket = {
	readonly id: string;
	readonly origin: string;
	readonly name: string;
	readonly by: string;
	readonly urgent?: boolean | undefined;
	readonly extra?: string;
};

/** How it is said that a folder isn't on a machine: that one is of no use to who asked, and nothing failed there. */
export const noFolder = (folder: string) => `can't open ${folder}: `;

type Picking = {
	/** Keeps its place on the machine chosen; answers the place's id. */
	readonly keep: (best: Machine, why: string) => Promise<string>;
	/** Those before it. */
	readonly others?: readonly Kept[];
	readonly held?: ReadonlyMap<string, string>;
	/** Those already known not to have the folder, by id, and why. */
	readonly lacks?: ReadonlyMap<string, string>;
	/** Told of each machine found without it. */
	readonly without?: (ids: readonly MachineId[], why: string) => void;
};
type Picked =
	| {
			readonly best: Machine;
			readonly kept: string;
			readonly location: LocationChoiceInput;
			readonly why: string;
			readonly discarded: readonly Discarded[];
	  }
	| {
			readonly best: undefined;
			readonly discarded: readonly Discarded[];
			readonly later: readonly MachineId[];
			/** What it waits for: why each machine it may use can't take it now; with none, why each never may. */
			readonly why: string;
	  };

/** Why nothing takes one, in a line. */
export const whyOf = (discarded: readonly Discarded[]): string =>
	discarded.map(({ machine, why }) => `${machine}: ${why}`).join("; ") || "no machine here may take it";

/** Where the row at `index` of those waiting is. */
export const placeOf = (waiting: readonly Kept[], index: number) => ({
	place: index + 1,
	why: waiting[index]!.why,
});

const machineIn = (location: LocationChoiceInput): MachineId =>
	location.kind === "folder" ? location.location.machine : location.machine;

/** How long a machine may take to say whether it has a folder. */
const FOLDER_MS = 8_000;
/** How long a machine where a session could not be opened takes no other. */
const REST_MS = 5 * 60_000;

export class Placer {
	readonly #gauge = new Gauge();
	readonly #line = lines<"choice">();
	readonly #resting = new Map<MachineId, number>();
	readonly #server: () => Server;
	/** Whether one that waits goes before those that come now: not while whoever would make it isn't here. */
	readonly #counts: (row: Kept) => boolean;

	constructor(server: () => Server, counts: (row: Kept) => boolean = () => true) {
		this.#server = server;
		this.#counts = counts;
	}

	/**
	 * Runs `make` where `asked` fits best, its place kept from before; nothing is run when it fits nowhere. With a
	 * `ticket`, one that only lacks room waits in the queue, and one given its machine there is made on it.
	 */
	async place(
		asker: Asker,
		asked: PlaceAsked,
		make: (location: LocationChoiceInput) => Promise<SessionId>,
		root: Root,
		ticket?: Ticket,
	): Promise<Placed> {
		check(asked);
		const store = await root.get(BalancerStore, {});
		if (ticket !== undefined) {
			const waiting = await store.waiting({}, root);
			const at = waiting.findIndex((row) => row.id === ticket.id);
			const row = waiting[at];
			if (row !== undefined && row.machine === "") return { opened: false, ...placeOf(waiting, at), discarded: [] };
			if (row !== undefined) {
				const machine = row.machine as MachineId;
				const { all } = await this.#machines(asker, root);
				const best = all.find((one) => one.ids.includes(machine));
				if (best === undefined) throw new Error("its machine is gone");
				const location = await this.#locationOn(asker, asked, best, root);
				const placed = await this.#makeOn(best, row.id, location, asked, make, root);
				await store.unqueue({ id: row.id, held: true }, root);
				return { opened: true, ...placed, why: row.reason, discarded: [] };
			}
		}
		const picked = await this.pick(asker, asked, root, {
			keep: async (best) => {
				const id = uuidv7();
				await store.hold({ id, machine: best.ids[0]!, ramGb: asked.ramGb ?? 0 }, root);
				return id;
			},
			// Whoever waits for a machine this one could take goes first.
			others: (await store.waiting({}, root)).filter((row) => row.machine === "" && this.#counts(row)),
		});
		if (picked.best === undefined) {
			const why =
				asked.machine === undefined ? "no machine can take it now" : `"${asked.machine}" can't take it now`;
			const { discarded, later } = picked;
			if (ticket === undefined || later.length === 0) return { opened: false, why, discarded };
			await store.enqueue(
				{
					row: {
						...{ id: ticket.id, origin: ticket.origin, name: ticket.name, by: ticket.by },
						...{ asker: JSON.stringify(asker), asked: JSON.stringify(asked), extra: ticket.extra ?? "" },
						...{ urgent: ticket.urgent === true, why: picked.why, fits: [...later] },
					},
				},
				root,
			);
			const waiting = await store.waiting({}, root);
			const at = waiting.findIndex((row) => row.id === ticket.id);
			return { opened: false, ...placeOf(waiting, at), discarded };
		}
		const { best, kept, location, why, discarded } = picked;
		const placed = await this.#makeOn(best, kept, location, asked, make, root);
		return { opened: true, ...placed, why, discarded };
	}

	/**
	 * The machine `asked` fits best now, kept with `keep` in the same turn; one whose folder isn't there is out. `later`:
	 * with none, the machines it may use once they have room. `held`: why some take nothing for it now, by id.
	 */
	async pick(
		asker: Asker,
		asked: PlaceAsked,
		root: Root,
		{ keep, others = [], held = new Map(), lacks = new Map(), without }: Picking,
	): Promise<Picked> {
		const discarded: Discarded[] = [];
		const tried = new Set<MachineId>();
		for (;;) {
			// Measured before its turn: a slow machine holds up nobody else's choice. Fresh for 30 seconds, so the turn
			// itself reads what this read.
			await this.#machines(asker, root);
			const { choice, best, kept } = await this.#line("choice", async () => {
				root.abortSignal?.throwIfAborted();
				const { all, config } = await this.#machines(asker, root);
				const worker = asked.workerMachine === undefined ? [] : machineNamed(all, asked.workerMachine).ids;
				const only = asked.machine === undefined ? undefined : machineNamed(all, asked.machine);
				const now = Date.now();
				const left = all
					.filter((one) => (only === undefined || one === only) && !one.ids.some((id) => tried.has(id)))
					.map((one) => {
						const first = others.find((row) => row.fits.some((id) => one.ids.includes(id)));
						const failed = one.ids.some((id) => (this.#resting.get(id) ?? 0) > now);
						const why =
							one.ids.map((id) => held.get(id)).find((each) => each !== undefined) ??
							(first !== undefined
								? "another session waits for it first"
								: failed
									? "a session could not be opened there a moment ago"
									: undefined);
						const without = one.ids.map((id) => lacks.get(id)).find((each) => each !== undefined);
						if (without !== undefined) return { ...one, lacks: without };
						return why === undefined ? one : { ...one, held: why };
					});
				const choice = choose(config, left, asked, worker);
				const best = choice.ranked[0];
				if (best === undefined) return { choice, best: undefined, kept: "" };
				return { choice, best, kept: await keep(best, reason(choice)) };
			});
			if (best === undefined) {
				const all = [...discarded, ...choice.discarded];
				const mayUse = all.filter(({ machine }) => choice.later.some(({ name }) => name === machine));
				return {
					best: undefined,
					discarded: all,
					later: choice.later.flatMap(({ ids }) => [...ids]),
					why: whyOf(mayUse.length === 0 ? all : mayUse),
				};
			}
			try {
				const location = await this.#locationOn(asker, asked, best, root);
				return { best, kept, location, why: reason(choice), discarded: [...discarded, ...choice.discarded] };
			} catch (error) {
				await this.#giveBack(kept);
				root.abortSignal?.throwIfAborted();
				const said = why(error);
				discarded.push({ machine: best.name, why: said });
				without?.(best.ids, said);
				for (const each of best.ids) tried.add(each);
			}
		}
	}

	/** In a context of the server's own, or `principal`'s. */
	asServer<T>(fn: (root: Root) => Promise<T>, context: Context, principal?: PiRoamPrincipal): Promise<T> {
		const { host } = this.#server();
		return (principal === undefined ? host.root(fn, context) : host.root(fn, context, { principal })) as Promise<T>;
	}

	/** What `script` says on one of Pi's machines. */
	async run(machine: MachineId, script: string, root: Root): Promise<string> {
		const pi = await (await root.get(Things, {})).pi({}, root);
		return this.#gauge.run(this.#server(), pi, machine, script, root);
	}

	/** Takes nothing for a while: what was to open there failed. */
	rest(machine: MachineId): void {
		this.#resting.set(machine, Date.now() + REST_MS);
	}

	#giveBack(id: string): Promise<unknown> {
		return this.#server()
			.host.root(async (ctx) => (await ctx.get(BalancerStore, {})).drop({ ids: [id] }, ctx), BACKGROUND_CONTEXT)
			.catch((error: unknown) =>
				reportError("balancer: a place not used is kept until it expires", error, BACKGROUND_CONTEXT),
			);
	}

	async #locationOn(
		asker: Asker,
		{ folder, usual }: PlaceAsked,
		{ ids }: Machine,
		root: Root,
	): Promise<LocationChoiceInput> {
		const machine = ids[0]!;
		if (folder !== undefined)
			return {
				kind: "folder",
				location: await inTime(
					FOLDER_MS,
					(context) => placedLocation(asker.workspace, { machine, folder }, root, context),
					root,
				).catch((error: unknown) => {
					root.abortSignal?.throwIfAborted();
					throw new Error(`${noFolder(folder)}${why(error)}`);
				}),
			};
		return usual != null && ids.includes(machineIn(usual)) ? usual : { kind: "scratch", machine };
	}

	/** Makes it on `best`, where its place is held under `id`. */
	async #makeOn(
		best: Machine,
		id: string,
		location: LocationChoiceInput,
		asked: PlaceAsked,
		make: (location: LocationChoiceInput) => Promise<SessionId>,
		root: Root,
	) {
		const store = await root.get(BalancerStore, {});
		let session: SessionId;
		try {
			session = await make(location);
		} catch (error) {
			await this.#giveBack(id);
			throw error;
		}
		await store.made({ id, session }, root);
		if (asked.role === "architect") await store.lead({ session }, root);
		const at = await workplaceOf(session, root);
		return { session, machine: best.name, folder: at?.folder ?? null };
	}

	/** The asker's machines as they are now, each with why it wouldn't take what is `wanted`. */
	async now(asker: Asker, wanted: Wanted & Pick<PlaceAsked, "ramGb">, root: Root): Promise<MachinesNow> {
		check(wanted);
		const { all, config, file, unmatched } = await this.#machines(asker, root);
		const worker = wanted.workerMachine === undefined ? [] : machineNamed(all, wanted.workerMachine).ids;
		const machines = all.map((one) => ({
			machine: one.ids[0]!,
			name: one.name,
			alsoAs: [...one.alsoAs],
			rule: one.rule,
			limit: limitOf(one.rule),
			sessions: one.sessions,
			measured: one.measured,
			busy: [...one.busy],
			why: refusal(config, one, wanted, worker),
		}));
		if (file === null) return { file, machines };
		const { path, status, problem } = file;
		return { file: { path, status, problem, unmatched: [...unmatched] }, machines };
	}

	/** Pi's own machines, as its owner sees them: each with what it has and what is on it. */
	async everywhere(root: Root): Promise<Seen> {
		const things = await root.get(Things, {});
		const [workspace, person] = await Promise.all([things.pi({}, root), things.owner({}, root)]);
		return this.#machines({ principal: { kind: "person", person, name: "" }, workspace }, root);
	}

	/** Every id of the machine `asked` names, by id or name, among those `asker` sees: the one to open on first. */
	async idsOf(asker: Asker, asked: string, root: Root): Promise<readonly MachineId[]> {
		return machineNamed((await this.#machines(asker, root)).all, asked).ids;
	}

	/** Where a session of Pi's owner made with no machine chosen is to start now; `null`: This device. */
	async start(root: Root): Promise<MachineId | null> {
		const { all, config } = await this.everywhere(root);
		return anyway(config, all)?.ids[0] ?? null;
	}

	/** Asks every machine of Pi who it is, so a change shows before anyone asks for a place. */
	async confirm(root: Root): Promise<void> {
		await this.everywhere(root);
	}

	/** Notes that `session` leads others, so it takes no place. */
	async lead(session: SessionId, root: Root): Promise<void> {
		await (await root.get(BalancerStore, {})).lead({ session }, root);
	}

	/** The machines `asker` sees, those that are one and the same as one. */
	async #machines({ principal, workspace }: Asker, root: Root): Promise<Seen> {
		const server = this.#server();
		// Before each choice: none is made by a file that says something else now.
		await refresh(server.home, root);
		const things = await root.get(Things, {});
		const store = await root.get(BalancerStore, {});
		const [set, pi, seen, ofPi] = await Promise.all([
			settingsNow(root),
			things.pi({}, root),
			rowsFor(server, principal, workspace, root),
			rowsOfPi(server, root),
		]);
		const rows = new Map([...ofPi, ...seen].map((row) => [row.machine, row]));
		const { file } = set;
		const { config: before, barred, unmatched, most } = governed(set.config, file, ofPi);
		const isSeen = (id: MachineId) => seen.some((row) => row.machine === id);
		// Those not let in are asked who they are too: one may be an excluded machine under another name.
		const ids = [...rows.keys()];
		const wanted = ids.filter((id) => {
			const rule = before.machines[id];
			return isSeen(id) && rule?.receives === "on" && !rule.paused;
		});
		const strangers = ids.filter((id) => !wanted.includes(id));
		const read = async (at: WorkspaceId, each: readonly MachineId[], asks: readonly MachineId[]) =>
			this.#gauge.read(server, at, each, asks, root);
		const inPi = (id: MachineId) => ofPi.some((row) => row.machine === id);
		// Reached where each is there: Pi's own from Pi, one of a place below from the asker's.
		const reads = new Map([
			...(await Promise.all([
				read(pi, wanted.filter(inPi), strangers.filter(inPi)),
				read(
					workspace,
					wanted.filter((id) => !inPi(id)),
					strangers.filter((id) => !inPi(id)),
				),
			]).then((both) => both.flatMap((each) => [...each]))),
		]);
		// Only what each told this server makes two one: what is stored may be of a machine that is no longer behind its id.
		const who = this.#gauge.who();
		await store.confirm(
			{
				told: ids.flatMap((id) => (who.has(id) ? [{ machine: id, identity: who.get(id)!.identity ?? "" }] : [])),
				hardware: ids.flatMap((id) => {
					const made = who.get(id)?.measured;
					return made === undefined ? [] : [{ machine: id, cores: made.cores, ramTotalGb: made.ramTotalGb }];
				}),
				set: ids.filter((id) => set.config.machines[id] !== undefined),
			},
			root,
		);
		// The file names a machine by its name, whichever answers to it; what a person set was for the one before.
		const changed = file === null ? (await store.all({}, root)).changed : [];
		// Again, now that each told how much RAM it has: its usual minimum goes by that.
		const sized = governed(set.config, file, ofPi, (id) => who.get(id as MachineId)?.measured.ramTotalGb).config;
		const config = withChanges(sized, changed);
		const barredBy = (id: MachineId) => (file === null || inPi(id) ? (barred[id] ?? null) : "absent");
		const ruleOf = (id: MachineId): MachineRule => config.machines[id] ?? NEW_MACHINE;

		const groups = new Map<string, MachineId[]>();
		for (const id of ids) {
			const key = who.get(id)?.identity ?? `id:${id}`;
			groups.set(key, [...(groups.get(key) ?? []), id]);
		}
		const taken = await takenNow(root);
		const workable = (id: MachineId) => {
			const row = seen.find((each) => each.machine === id);
			return row !== undefined && row.access === "use" && row.agentsWork;
		};
		const all = [...groups.values()].flatMap((group): Machine[] => {
			const visible = group.filter(isSeen);
			if (visible.length === 0) return [];
			// The way in: one let in, that works for the asker and answered.
			const good = (id: MachineId) =>
				Number(ruleOf(id).receives === "on") * 4 + Number(workable(id)) * 2 + Number(reads.get(id)?.told != null);
			const ways = [...visible].sort((a, b) => good(b) - good(a));
			const way = ways[0]!;
			const rules = group.map(ruleOf);
			const receives = rules.some((rule) => rule.receives === "never") ? "never" : ruleOf(way).receives;
			const measured = reads.get(way);
			const sum = (of: "sessions" | "fresh" | "needed") =>
				group.reduce((all, id) => all + (taken.get(id)?.[of] ?? 0), 0);
			return [
				{
					ids: [...ways, ...group.filter((id) => !ways.includes(id))],
					name: rows.get(way)!.name,
					names: visible.map((id) => rows.get(id)!.name),
					alsoAs: ways.slice(1).map((id) => rows.get(id)!.name),
					rule: { ...ruleOf(way), receives, paused: rules.some((rule) => rule.paused) },
					busy: group.flatMap((id) => set.busy[id] ?? []),
					// The way's own: a name the file doesn't have keeps out no machine it has under another.
					barred: barredBy(way),
					changed: changed.includes(way) && receives !== "never",
					access: workable(way),
					measured: measured?.told?.measured ?? null,
					problem: measured?.problem ?? null,
					sessions: sum("sessions"),
					fresh: sum("fresh"),
					ramTotalGb: who.get(way)?.measured.ramTotalGb,
					promised: promisedOn(sum("needed"), measured?.told ?? null),
					most: most[way],
					heavy: measured?.told?.heavy ?? [],
				},
			];
		});
		return { all, config, file, unmatched };
	}
}

export type Seen = {
	readonly all: readonly Machine[];
	/** The settings as they apply. */
	readonly config: Config;
	readonly file: FileView | null;
	readonly unmatched: readonly string[];
};

export type Machine = Candidate<MachineId> & {
	readonly names: readonly string[];
	readonly alsoAs: readonly string[];
	/** The heavy commands on it now. */
	readonly heavy: readonly Heavy[];
};

/** What is promised there and not used yet: by the sessions' word, but for what heavy commands use of it already. */
function promisedOn(needed: number, told: Told | null): number {
	if (told === null) return needed;
	const used = told.heavy.reduce((sum, { usedGb }) => sum + usedGb, 0);
	return Math.max(told.measured.promisedGb, needed - used);
}

/** The machine `asked` names: by any of its ids, or by a name only it has. */
function machineNamed(all: readonly Machine[], asked: string): Machine {
	const byId = all.find((one) => one.ids.some((id) => id === asked));
	const found =
		byId === undefined ? all.filter((one) => one.names.some((name) => foldName(name) === foldName(asked))) : [byId];
	if (found.length === 1) return found[0]!;
	throw invalid(
		"args",
		found.length === 0
			? `balancer: no machine here is named or has the id "${asked}"`
			: `balancer: ${found.length} machines here are named "${asked}": give the id of one`,
	);
}

function check({ role, repo, workerMachine }: Wanted): void {
	if (repo !== undefined && !REPO_PATTERN.test(repo)) throw invalid("args", "balancer: `repo` is owner/name");
	if (workerMachine !== undefined && role !== "verifier")
		throw invalid("args", "balancer: `workerMachine` is for choosing a verifier's machine");
}

/** `config` with the machines another one answers for off, but those never to be chosen: what it was set for is gone. */
export function withChanges(config: Config, changed: readonly MachineId[]): Config {
	const machines = { ...config.machines };
	for (const id of changed) {
		const rule = machines[id];
		if (rule?.receives === "on") machines[id] = { ...rule, receives: "off" };
	}
	return { ...config, machines };
}

type Settings = {
	readonly config: Config;
	readonly file: FileView | null;
	readonly spread: boolean;
	readonly busy: BusyRules;
};

/** What people set, and rstack's file, now. */
export async function settingsNow(root: Root): Promise<Settings> {
	const things = await root.get(Things, {});
	const one = await root.get(OneThing, { kind: BalancerKind.name });
	const id = await until(one.thing, (thing) => thing !== "", root);
	const thing = idOf(BalancerKind, { thing: id as never, kind: BalancerKind.name, implements: "" as never })!;
	const held = await root.get(BalancerKind.contract, { workspace: await things.pi({}, root), thing });
	const read = withTicks(held, "read")!;
	return {
		config: read.config.value,
		file: read.file.value,
		spread: read.spread.value,
		busy: read.busy.value,
	};
}
