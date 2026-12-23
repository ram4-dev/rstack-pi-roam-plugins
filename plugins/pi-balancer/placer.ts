// Opens sessions where there is room: finds the asker's machines, chooses (`choose.ts`), keeps the place, then runs the
// make. One choice at a time in the whole Pi, from the count to the place kept, so two at once never both take the last
// one; the makes themselves run side by side.

import {
	BACKGROUND_CONTEXT,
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
import { BalancerStore } from "./store.ts";
import { takenNow, workplaceOf } from "./taken.ts";

type Root = Ctx<PiRoamPrincipal>;

/** Who asks, and where the session is to be made: the machines are those they may use there. */
export type Asker = { readonly principal: PiRoamPrincipal; readonly workspace: WorkspaceId };

export type PlaceAsked = Wanted & {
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
	| { readonly opened: false; readonly why: string; readonly discarded: readonly Discarded[] };

const machineIn = (location: LocationChoiceInput): MachineId =>
	location.kind === "folder" ? location.location.machine : location.machine;

/** How long a machine may take to say whether it has a folder. */
const FOLDER_MS = 8_000;

export class Placer {
	readonly #gauge = new Gauge();
	readonly #line = lines<"choice">();
	readonly #server: () => Server;

	constructor(server: () => Server) {
		this.#server = server;
	}

	/** Runs `make` where `asked` fits best, its place kept from before; nothing is run when it fits nowhere. */
	async place(
		asker: Asker,
		asked: PlaceAsked,
		make: (location: LocationChoiceInput) => Promise<SessionId>,
		root: Root,
	): Promise<Placed> {
		check(asked);
		const { usual, folder } = asked;
		const store = await root.get(BalancerStore, {});
		const discarded: Discarded[] = [];
		const tried = new Set<MachineId>();
		for (;;) {
			// Measured before its turn: a slow machine holds up nobody else's choice. Fresh for 30 seconds, so the turn
			// itself reads what this read.
			await this.#machines(asker, root);
			const kept = await this.#line("choice", async () => {
				root.abortSignal?.throwIfAborted();
				const { all, config } = await this.#machines(asker, root);
				const worker = asked.workerMachine === undefined ? [] : machineNamed(all, asked.workerMachine).ids;
				const only = asked.machine === undefined ? undefined : machineNamed(all, asked.machine);
				const left = all.filter(
					(one) => (only === undefined || one === only) && !one.ids.some((id) => tried.has(id)),
				);
				const choice = choose(config, left, asked, worker);
				const best = choice.ranked[0];
				if (best === undefined) return { choice, best: undefined, id: "" };
				const id = uuidv7();
				await store.hold({ id, machine: best.ids[0]! }, root);
				return { choice, best, id };
			});
			const { choice, best, id } = kept;
			const others = () => [...discarded, ...choice.discarded];
			if (best === undefined)
				return {
					opened: false,
					why: asked.machine === undefined ? "no machine can take it now" : `"${asked.machine}" can't take it now`,
					discarded: others(),
				};
			const giveBack = () =>
				this.#server()
					.host.root(
						async (ctx) => (await ctx.get(BalancerStore, {})).drop({ ids: [id] }, ctx),
						BACKGROUND_CONTEXT,
					)
					.catch((error: unknown) =>
						reportError("balancer: a place not used is kept until it expires", error, BACKGROUND_CONTEXT),
					);
			const machine = best.ids[0]!;
			let location: LocationChoiceInput = { kind: "scratch", machine };
			if (folder !== undefined) {
				try {
					location = {
						kind: "folder",
						location: await inTime(
							FOLDER_MS,
							(context) => placedLocation(asker.workspace, { machine, folder }, root, context),
							root,
						),
					};
				} catch (error) {
					await giveBack();
					root.abortSignal?.throwIfAborted();
					discarded.push({ machine: best.name, why: `can't open ${folder}: ${why(error)}` });
					for (const each of best.ids) tried.add(each);
					continue;
				}
			} else if (usual != null && best.ids.includes(machineIn(usual))) location = usual;
			let session: SessionId;
			try {
				session = await make(location);
			} catch (error) {
				await giveBack();
				throw error;
			}
			await store.made({ id, session }, root);
			if (asked.role === "architect") await store.lead({ session }, root);
			const at = await workplaceOf(session, root);
			return {
				opened: true,
				session,
				machine: best.name,
				folder: at?.folder ?? null,
				why: reason(choice),
				discarded: others(),
			};
		}
	}

	/** The asker's machines as they are now, each with why it wouldn't take what is `wanted`. */
	async now(asker: Asker, wanted: Wanted, root: Root): Promise<MachinesNow> {
		check(wanted);
		const { all, config, file, unmatched } = await this.#machines(asker, root);
		const worker = wanted.workerMachine === undefined ? [] : machineNamed(all, wanted.workerMachine).ids;
		const machines = all.map((one) => ({
			machine: one.ids[0]!,
			name: one.name,
			alsoAs: [...one.alsoAs],
			rule: one.rule,
			limit: limitOf(one.rule, one.measured),
			sessions: one.sessions,
			measured: one.measured,
			busy: [...one.busy],
			why: refusal(config, one, wanted, worker),
		}));
		if (file === null) return { file, machines };
		const { path, status, problem } = file;
		return { file: { path, status, problem, unmatched: [...unmatched] }, machines };
	}

	/** Every id of the machine `asked` names, by id or name, among those `asker` sees: the one to open on first. */
	async idsOf(asker: Asker, asked: string, root: Root): Promise<readonly MachineId[]> {
		return machineNamed((await this.#machines(asker, root)).all, asked).ids;
	}

	/** Where a session of Pi's owner made with no machine chosen is to start now; `null`: This device. */
	async start(root: Root): Promise<MachineId | null> {
		const things = await root.get(Things, {});
		const [workspace, person] = await Promise.all([things.pi({}, root), things.owner({}, root)]);
		const { all, config } = await this.#machines(
			{ principal: { kind: "person", person, name: "" }, workspace },
			root,
		);
		return anyway(config, all)?.ids[0] ?? null;
	}

	/** Asks every machine of Pi who it is, so a change shows before anyone asks for a place. */
	async confirm(root: Root): Promise<void> {
		const things = await root.get(Things, {});
		const [workspace, person] = await Promise.all([things.pi({}, root), things.owner({}, root)]);
		await this.#machines({ principal: { kind: "person", person, name: "" }, workspace }, root);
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
		const { config: before, barred, unmatched } = governed(set.config, file, ofPi);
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
		const config = withChanges(before, changed);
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
			const sum = (of: "sessions" | "fresh") => group.reduce((all, id) => all + (taken.get(id)?.[of] ?? 0), 0);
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
				},
			];
		});
		return { all, config, file, unmatched };
	}
}

type Seen = {
	readonly all: readonly Machine[];
	/** The settings as they apply. */
	readonly config: Config;
	readonly file: FileView | null;
	readonly unmatched: readonly string[];
};

type Machine = Candidate<MachineId> & { readonly names: readonly string[]; readonly alsoAs: readonly string[] };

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
