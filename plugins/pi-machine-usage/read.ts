// What a machine told (`script.ts`) into figures. It comes from another machine, so nothing in it is trusted: a size
// limit, every number checked, and one that isn't there is missing, never 0.
import type { Now } from "./contract.ts";

const MB = 1024 ** 2;
/** A turn is under 2 KB. */
const MOST_CHARS = 32_768;
/** Longer than this between two turns, and the CPU's average says nothing of now. */
export const LONGEST_MS = 90_000;
/** What Linux counts a process's start in: the same on every architecture it runs Pi on. */
const TICKS = 100;

/** A turn as told: each line's first word and the rest. */
export type Turn = ReadonlyMap<string, string>;

/** Cuts what arrives into turns; throws for one that is too long. */
export class Turns {
	#rest = "";
	#disk: string | undefined;

	/** Every turn that ends in `text`. The disk is told when it is known, between any two lines. */
	feed(text: string): Turn[] {
		this.#rest += text;
		const lines = this.#rest.split("\n");
		let from = 0;
		const turns: Turn[] = [];
		for (let at = 0; at < lines.length - 1; at++) {
			if (lines[at]!.startsWith("disk ")) this.#disk = lines[at]!.slice(5);
			if (lines[at] !== "@end") continue;
			const turn = new Map<string, string>();
			for (const line of lines.slice(from, at)) {
				const [, name, value] = /^(Pages \w+|[\w.]+):?\s+(.*)$/.exec(line.trim()) ?? [];
				if (name !== undefined && value !== undefined && name !== "disk") turn.set(name, value);
			}
			if (this.#disk !== undefined) turn.set("disk", this.#disk);
			turns.push(turn);
			from = at + 1;
		}
		this.#rest = lines.slice(from).join("\n");
		if (this.#rest.length > MOST_CHARS) throw new Error("machine usage: it told more than it should");
		return turns;
	}
}

/** What stays from one turn to the next: what is told seldom, and the counters the CPU comes from. */
export type Kept = {
	readonly slow: Turn;
	readonly cpu: Counter | undefined;
	readonly at: number;
	readonly startedAt: number | null;
};
/** Time in use over time there was, since some moment. */
type Counter = { readonly kind: "machine" | "part"; readonly used: number; readonly all: number };

const SLOW = ["os", "cores", "init", "cpuset", "disk", "hw.logicalcpu", "hw.memsize", "kern.boottime"];

/** A machine whose system isn't one of those read here, or tells neither its memory nor its CPU. */
export class CannotMeasure extends Error {}

/** A turn's figures, told at `at`; `pressed`: macOS says its memory is at its worst. */
export function readTurn(
	turn: Turn,
	before: Kept | undefined,
	at: number,
): { readonly now: Now; readonly pressed: boolean; readonly kept: Kept } {
	const slow = new Map(before?.slow);
	for (const name of SLOW) if (turn.has(name)) slow.set(name, turn.get(name)!);
	const os = slow.get("os");
	if (os !== "Linux" && os !== "Darwin") throw new CannotMeasure("machine usage: only Linux and macOS");
	const told = os === "Linux" ? linux(turn, slow, at) : mac(turn, slow);
	const { total, left } = told.memory;
	if (!(total > 0) || !(left >= 0)) throw new CannotMeasure("machine usage: it doesn't tell its memory");
	const since = at - (before?.at ?? 0);
	const cpu =
		"idle" in told
			? told.idle === undefined
				? null
				: 100 - told.idle
			: since > LONGEST_MS
				? null
				: spent(before?.cpu, told.counter);
	// The clocks of two machines drift: the same start isn't told anew at each turn.
	const same = before?.startedAt != null && Math.abs(before.startedAt - (told.startedAt ?? 0)) < 60_000;
	const startedAt = same ? before.startedAt : told.startedAt === undefined ? null : Math.round(told.startedAt);
	return {
		now: {
			cpu: cpu === null || !Number.isFinite(cpu) ? null : Math.round(Math.min(100, Math.max(0, cpu))),
			memoryTotal: Math.round(total / MB),
			memoryLeft: Math.round(Math.min(total, left) / MB),
			swapTotal: whole(told.swap.total / MB),
			swapUsed: whole(Math.min(told.swap.total, told.swap.used) / MB),
			load: told.load === undefined ? null : Math.round(told.load * 10) / 10,
			disk: diskOf(slow.get("disk")),
			cores: Math.round(told.cores * 100) / 100,
			startedAt,
		},
		pressed: told.pressed,
		kept: { slow, at, cpu: "counter" in told ? told.counter : undefined, startedAt },
	};
}

type Told = {
	readonly memory: { readonly total: number; readonly left: number };
	readonly swap: { readonly total: number; readonly used: number };
	readonly load: number | undefined;
	readonly cores: number;
	/** Epoch ms. */
	readonly startedAt: number | undefined;
	readonly pressed: boolean;
} & ({ readonly counter: Counter | undefined } | { readonly idle: number | undefined });

const whole = (value: number) => (Number.isFinite(value) && value > 0 ? Math.round(value) : 0);
/** The number `text` starts with; `undefined`: none, or not one a machine can tell. */
function number(text: string | undefined): number | undefined {
	const value = text === undefined ? Number.NaN : Number.parseFloat(text);
	return Number.isFinite(value) && value >= 0 ? value : undefined;
}
const words = (text: string | undefined) => text?.trim().split(/\s+/) ?? [];

/** The percent in use between two of the same machine's counters; `null`: not known. */
function spent(before: Counter | undefined, now: Counter | undefined): number | null {
	if (before === undefined || now === undefined || before.kind !== now.kind) return null;
	const all = now.all - before.all;
	const used = now.used - before.used;
	// Less than before: it started again.
	return all > 0 && used >= 0 ? (used / all) * 100 : null;
}

function linux(turn: Turn, slow: Turn, at: number): Told {
	const kb = (name: string) => (number(turn.get(name)) ?? Number.NaN) * 1024;
	const up = number(turn.get("up"));
	const cores = Math.max(1, number(slow.get("cores")) ?? 1);
	const limits = partOf(turn, slow, cores);

	// user, nice, system, idle, iowait, irq, softirq, steal: what a guest uses is in the first two already.
	const times = words(turn.get("stat")).slice(1, 9).map(Number);
	const all = times.reduce((sum, value) => sum + value, 0);
	const host: Counter | undefined =
		times.length >= 4 && Number.isFinite(all)
			? { kind: "machine", used: all - times[3]! - (times[4] ?? 0), all }
			: undefined;
	const part: Counter | undefined =
		limits.cores < cores && limits.spent !== undefined && up !== undefined
			? { kind: "part", used: limits.spent, all: up * limits.cores }
			: undefined;

	const machine = { total: kb("MemTotal"), left: kb("MemAvailable") };
	const { limit, held } = limits;
	const inside = limit !== undefined && held !== undefined && limit < machine.total;
	const swap = { total: kb("SwapTotal"), used: kb("SwapTotal") - kb("SwapFree") };
	// Since the system's start; a container's first process began later than its host.
	const began = Number(/^.*\)\s+(.*)$/.exec(slow.get("init") ?? "")?.[1]?.split(/\s+/)[19]) / TICKS;
	return {
		counter: part ?? host,
		memory: inside ? { total: limit, left: Math.max(0, Math.min(limit - held, machine.left)) } : machine,
		swap:
			inside && limits.swap !== undefined
				? { total: Math.min(limits.swap.most, swap.total), used: limits.swap.used }
				: swap,
		load: part !== undefined || inside ? undefined : number(turn.get("load")),
		cores: part === undefined ? cores : limits.cores,
		startedAt: up === undefined ? undefined : at - (began <= up ? up - began : up) * 1000,
		pressed: false,
	};
}

/** What a container may use, where it has limits of its own (cgroup v2, or v1), in bytes and seconds of CPU. */
function partOf(turn: Turn, slow: Turn, hostCores: number) {
	const [most, period] = words(turn.get("quota") ?? `${turn.get("quota1") ?? ""} ${turn.get("period1") ?? ""}`);
	const quota = (number(most) ?? Number.NaN) / (number(period) ?? Number.NaN);
	const micros = number(words(turn.get("spent"))[1]);
	const nanos = number(turn.get("spent1"));
	const left = ["active_file", "inactive_file", "slab_reclaimable"].reduce(
		(sum, name) => sum + (number(turn.get(name)) ?? number(turn.get(`total_${name}`)) ?? 0),
		0,
	);
	const held = number(turn.get("held"));
	const swapUsed = number(turn.get("swapheld"));
	return {
		cores: Math.min(hostCores, countOf(slow.get("cpuset")) ?? hostCores, quota > 0 ? quota : hostCores),
		spent: micros !== undefined ? micros / 1e6 : nanos !== undefined ? nanos / 1e9 : undefined,
		limit: number(turn.get("limit")),
		// The files it read are given back when a program needs the room.
		held: held === undefined ? undefined : Math.max(0, held - left),
		swap:
			swapUsed === undefined
				? undefined
				: { most: number(turn.get("swapmax")) ?? Number.POSITIVE_INFINITY, used: swapUsed },
	};
}

/** How many `0-2,5` names. */
function countOf(list: string | undefined): number | undefined {
	let count = 0;
	for (const [, from, to] of (list ?? "").matchAll(/(\d+)(?:-(\d+))?/g))
		count += Number(to ?? from) - Number(from) + 1;
	return count > 0 ? count : undefined;
}

function mac(turn: Turn, slow: Turn): Told {
	const size = number(/page size of (\d+)/.exec(turn.get("Mach") ?? "")?.[1]);
	const pages = (name: string) => number(turn.get(`Pages ${name}`)) ?? Number.NaN;
	const swap = turn.get("vm.swapusage") ?? "";
	const mega = (name: string) => (number(new RegExp(`${name} = ([\\d.]+)M`).exec(swap)?.[1]) ?? 0) * MB;
	// The last six columns, whatever disks come before: user, system, idle, and the load's three.
	const columns = words(turn.get("iostat")).slice(-6);
	const booted = number(/sec = (\d+)/.exec(slow.get("kern.boottime") ?? "")?.[1]);
	return {
		idle: columns.length === 6 ? number(columns[2]) : undefined,
		memory: {
			total: number(slow.get("hw.memsize")) ?? Number.NaN,
			left: (size ?? Number.NaN) * (pages("free") + pages("speculative") + pages("inactive")),
		},
		swap: { total: mega("total"), used: mega("used") },
		load: number(/[\d.]+/.exec(turn.get("vm.loadavg") ?? "")?.[0]),
		cores: Math.max(1, number(slow.get("hw.logicalcpu")) ?? 1),
		startedAt: booted === undefined ? undefined : booted * 1000,
		pressed: (number(turn.get("kern.memorystatus_vm_pressure_level")) ?? 0) >= 4,
	};
}

/** `df -Pk`'s line: its size, used and left, before the percent; a device's name may have spaces. */
function diskOf(line: string | undefined): Now["disk"] {
	const [, total, left] = /\s(\d+)\s+\d+\s+(-?\d+)\s+\d+%/.exec(line ?? "") ?? [];
	if (total === undefined || Number(total) === 0) return null;
	return { total: whole(Number(total) / 1024), left: whole(Number(left) / 1024) };
}
