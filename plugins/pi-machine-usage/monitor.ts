// Measures the machines: each on its own, once whoever looks. While someone looks, one program stays on the machine and
// tells every 3 seconds; while nobody does, it is asked once a minute, for the last hour's chart, and a day after the
// last look not even that. All of it is in memory.
import {
	awaitWithContext,
	BACKGROUND_CONTEXT,
	type Context,
	type WorkspaceId,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { MachineHost } from "@earendil-works/pi-roam/v1/server/environments";
import { HOUR_SLOTS, type Hour, type MachineUsage, SLOT_MS } from "./contract.ts";
import { History } from "./history.ts";
import { CannotMeasure, type Kept, readTurn, Turns } from "./read.ts";
import { command } from "./script.ts";
import { Short } from "./short.ts";

export type Pace = {
	/** Between two turns while someone looks, in seconds. */
	readonly every: number;
	/** The turns of one program, before another takes over. */
	readonly turns: number;
	/** Between two measures while nobody looks. */
	readonly quietMs: number;
	/** How long after the last look it is still measured. */
	readonly keepMs: number;
	/** A page reloaded or hidden for a moment doesn't stop it. */
	readonly lingerMs: number;
	/** The longest to reach a machine and hear it once. */
	readonly firstMs: number;
	/** The longest between two turns. */
	readonly silentMs: number;
	/** Before asking again one that failed; twice as long each time, up to `longestMs`. */
	readonly againMs: number;
	readonly longestMs: number;
	/** The least between two notices to who looks. */
	readonly noticeMs: number;
};
export const PACE: Pace = {
	every: 3,
	turns: 100,
	quietMs: 60_000,
	keepMs: 24 * 3_600_000,
	lingerMs: 10_000,
	firstMs: 15_000,
	silentMs: 12_000,
	againMs: 10_000,
	longestMs: 60_000,
	noticeMs: 1_500,
};
/** While nobody looks, one that doesn't answer is tried less and less, up to this. */
const QUIET_LONGEST_MS = 10 * 60_000;
/** After its last turn a program only waits for the disk's answer, which may never come. */
const LAST_MS = 2_000;
/** One that can't be measured may be after an update of it or of this: while someone looks, it is tried this often. */
const CANNOT_MS = 60_000;

export type Reach = (workspace: WorkspaceId, machine: MachineId, context: Context) => Promise<MachineHost | undefined>;
export type View = Omit<MachineUsage, "machine" | "name">;

type Watched = {
	readonly id: MachineId;
	/** Where it is reached from. */
	workspace: WorkspaceId;
	/** When someone last looked. */
	seen: number;
	/** What runs on it, and whether for who looks. */
	running: { readonly stop: AbortController; readonly live: boolean } | undefined;
	timer: NodeJS.Timeout | undefined;
	failures: number;
	state: MachineUsage["state"];
	/** When it last answered; 0: never. */
	heard: number;
	/** When it was found not to answer, if it never had. */
	missed: number;
	now: MachineUsage["now"];
	kept: Kept | undefined;
	readonly history: History;
	readonly short: Short;
};

const UNKNOWN: View = { state: "waiting", since: 0, now: null, short: [], recent: [] };

export class Monitor {
	readonly #reach: Reach;
	readonly #pace: Pace;
	readonly #told: (line: string) => void;
	readonly #machines = new Map<MachineId, Watched>();
	/** What each one looks at. */
	readonly #lookers = new Map<object, ReadonlySet<MachineId>>();
	readonly #listeners = new Set<() => void>();
	#notice: NodeJS.Timeout | undefined;
	#noticed = 0;
	#closed = false;

	/** `told` hears when a machine stops answering or answers again: its id and one word. */
	constructor(reach: Reach, told: (line: string) => void, pace: Pace = PACE) {
		this.#reach = reach;
		this.#told = told;
		this.#pace = pace;
	}

	/** `looker` looks at `machines`, reached from `workspace`, from now on; none: it stopped looking. */
	look(looker: object, workspace: WorkspaceId, machines: readonly MachineId[]): void {
		if (this.#closed) return;
		const before = this.#lookers.get(looker);
		if (machines.length === 0) this.#lookers.delete(looker);
		else this.#lookers.set(looker, new Set(machines));
		const now = Date.now();
		for (const id of machines) {
			const watched = this.#machines.get(id) ?? this.#add(id, workspace);
			watched.workspace = workspace;
			watched.seen = now;
			// One it already looked at is measured, or waits for its turn to be tried again.
			if (!watched.running?.live && !before?.has(id)) this.#start(watched, true);
		}
		for (const id of before ?? []) {
			const watched = this.#machines.get(id);
			if (watched === undefined || this.#isLookedAt(id)) continue;
			watched.seen = now;
			this.#later(watched, this.#pace.lingerMs, () => this.#rest(watched));
		}
	}

	view(id: MachineId): View {
		const watched = this.#machines.get(id);
		if (watched === undefined) return UNKNOWN;
		const { state, heard, missed, now, short, history } = watched;
		return {
			state,
			since: state === "off" ? heard || missed : 0,
			now: state === "on" ? now : null,
			short: state === "on" ? short.now : [],
			recent: history.recent(Date.now()),
		};
	}

	hour(id: MachineId): Hour {
		return (this.#machines.get(id)?.history ?? new History()).hour(Date.now());
	}

	listen(changed: () => void): () => void {
		this.#listeners.add(changed);
		return () => void this.#listeners.delete(changed);
	}

	/** Ends all of it, on every machine too. */
	close(): void {
		this.#closed = true;
		clearTimeout(this.#notice);
		for (const watched of this.#machines.values()) this.#stop(watched);
		this.#machines.clear();
		this.#lookers.clear();
		this.#listeners.clear();
	}

	#add(id: MachineId, workspace: WorkspaceId): Watched {
		const watched: Watched = {
			...{ id, workspace, seen: 0, running: undefined, timer: undefined, failures: 0, state: "waiting" },
			...{ heard: 0, missed: 0, now: null, kept: undefined, history: new History(), short: new Short() },
		};
		this.#machines.set(id, watched);
		return watched;
	}

	#isLookedAt(id: MachineId): boolean {
		for (const machines of this.#lookers.values()) if (machines.has(id)) return true;
		return false;
	}

	#later(watched: Watched, ms: number, then: () => void): void {
		clearTimeout(watched.timer);
		watched.timer = setTimeout(then, ms);
		watched.timer.unref();
	}

	#stop(watched: Watched): void {
		clearTimeout(watched.timer);
		const { running } = watched;
		watched.running = undefined;
		running?.stop.abort();
	}

	/** Nobody looks at it any more. */
	#rest(watched: Watched): void {
		if (this.#isLookedAt(watched.id)) return;
		this.#stop(watched);
		// What it had is of before from here on.
		watched.now = null;
		if (watched.state === "on") watched.state = "waiting";
		this.#changed();
		this.#quietly(watched, this.#pace.quietMs);
	}

	/** The next measure while nobody looks, or none, and what it told is let go of once it is older than the chart. */
	#quietly(watched: Watched, ms: number): void {
		if (Date.now() - watched.seen < this.#pace.keepMs)
			this.#later(watched, ms, () => {
				this.#start(watched, this.#isLookedAt(watched.id));
			});
		else
			this.#later(watched, HOUR_SLOTS * SLOT_MS, () => {
				if (!this.#isLookedAt(watched.id)) this.#machines.delete(watched.id);
			});
	}

	#start(watched: Watched, live: boolean): void {
		if (this.#closed) return;
		this.#stop(watched);
		const stop = new AbortController();
		const running = { stop, live };
		watched.running = running;
		const mine = () => watched.running === running;
		this.#run(watched, live, stop, mine).then(
			() => {
				if (!mine()) return;
				watched.running = undefined;
				if (this.#isLookedAt(watched.id)) this.#start(watched, true);
				else this.#rest(watched);
			},
			(error: unknown) => {
				if (mine()) this.#failed(watched, error);
			},
		);
	}

	/** Reaches it and hears its turns; ends when they do, rejects when it stops telling them. */
	async #run(watched: Watched, live: boolean, stop: AbortController, mine: () => boolean): Promise<void> {
		const { every, turns, quietMs, firstMs, silentMs } = this.#pace;
		const asked = live
			? { turns, every, slow: Math.max(1, Math.round(60 / every)) }
			: { turns: 1, every: 5, slow: 1 };
		let problem: unknown = new Error("machine usage: no answer in time");
		const give = (error: unknown) => {
			problem = error;
			stop.abort();
		};
		const late = () => give(new Error("machine usage: it went silent"));
		let limit = setTimeout(late, firstMs);
		const context = withAbortSignal(stop.signal, BACKGROUND_CONTEXT);
		const told = new Turns();
		let count = 0;
		let good = 0;
		const hear = (text: string) => {
			if (!mine() || stop.signal.aborted) return;
			try {
				for (const turn of told.feed(text)) {
					count++;
					if (count > asked.turns) throw new Error("machine usage: it told more than it was asked");
					clearTimeout(limit);
					limit = setTimeout(late, count === asked.turns ? LAST_MS : silentMs);
					const at = Date.now();
					const { now, pressed, kept } = readTurn(turn, watched.kept, at);
					this.#heard(watched, now, pressed, kept, at);
					good++;
				}
			} catch (error) {
				give(error);
			}
		};
		try {
			const work = async () => {
				const host = await this.#reach(watched.workspace, watched.id, context);
				if (host === undefined) throw new Error("machine usage: it isn't there");
				if (host.platform !== "posix") throw new CannotMeasure("machine usage: only Linux and macOS");
				const ran = await host.env.exec(
					command(asked),
					{
						cwd: host.home,
						timeout: (quietMs + asked.turns * every * 2000) / 1000,
						onOutput: (text, _context, { stream }) => {
							if (stream === "stdout") hear(text);
						},
					},
					context,
				);
				// What it told counts, whatever came after: a disk that doesn't answer keeps its program from ending.
				if (!ran.ok && good === 0) throw ran.error;
				if (good === 0) throw new Error("machine usage: it told nothing");
			};
			await awaitWithContext(work(), context);
		} catch (error) {
			if (good > 0 && (!live || count === asked.turns)) return;
			throw stop.signal.aborted ? problem : error;
		} finally {
			clearTimeout(limit);
			// Also what a disk that is gone keeps waiting there.
			stop.abort();
		}
	}

	#heard(watched: Watched, now: NonNullable<MachineUsage["now"]>, pressed: boolean, kept: Kept, at: number): void {
		if (watched.state === "off") this.#told(`${watched.id} on`);
		watched.kept = kept;
		watched.heard = at;
		watched.failures = 0;
		watched.missed = 0;
		watched.short.tell(now, pressed);
		watched.history.add(at, now.cpu, Math.round((1 - now.memoryLeft / now.memoryTotal) * 100));
		const live = watched.running?.live === true;
		watched.state = live ? "on" : "waiting";
		watched.now = live ? now : null;
		if (live) this.#changed();
	}

	#failed(watched: Watched, error: unknown): void {
		const { againMs, longestMs } = this.#pace;
		const cannot = error instanceof CannotMeasure;
		const state = cannot ? "cannot" : "off";
		if (watched.state !== state) this.#told(`${watched.id} ${state}`);
		watched.running = undefined;
		watched.state = state;
		watched.now = null;
		watched.kept = undefined;
		watched.missed ||= Date.now();
		watched.history.cut();
		const ms = againMs * 2 ** Math.min(watched.failures++, 8);
		this.#changed();
		if (this.#isLookedAt(watched.id))
			this.#later(watched, cannot ? CANNOT_MS : Math.min(longestMs, ms), () => this.#start(watched, true));
		else this.#quietly(watched, Math.min(QUIET_LONGEST_MS, Math.max(this.#pace.quietMs, ms)));
	}

	/** Tells who looks, a few machines' news at a time. */
	#changed(): void {
		if (this.#closed || this.#notice !== undefined || this.#listeners.size === 0) return;
		const wait = Math.max(50, this.#noticed + this.#pace.noticeMs - Date.now());
		this.#notice = setTimeout(() => {
			this.#notice = undefined;
			this.#noticed = Date.now();
			for (const changed of this.#listeners) changed();
		}, wait);
		this.#notice.unref();
	}
}
