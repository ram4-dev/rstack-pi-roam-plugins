// What a machine has now, measured by a read-only script on it: macOS and Linux tell it differently. With it, who the
// machine is: Pi may show one by two ways (Radius and This device), and it has one set of places.

import type { Context } from "@earendil-works/pi-roam/v1";
import type { MachineHost } from "@earendil-works/pi-roam/v1/server/environments";
import type { Measured } from "./contract.ts";

/** Each part under a line of its own. The CPU takes two samples a second apart: the first counts since the start. */
const SCRIPT = `LC_ALL=C; export LC_ALL
heavy() {
	echo "@heavy"
	turn=$(command -v heavy-turn || echo "$HOME/.local/bin/heavy-turn")
	[ -x "$turn" ] || return
	if command -v timeout >/dev/null; then timeout 3 "$turn" --report; else "$turn" --report; fi
}
echo "@os"; uname -s
echo "@host"; uname -n
echo "@cores"; getconf _NPROCESSORS_ONLN
echo "@disk"; df -Pk .
case "$(uname -s)" in
Darwin)
	echo "@id"; ioreg -rd1 -c IOPlatformExpertDevice | grep IOPlatformUUID
	echo "@load"; sysctl -n vm.loadavg
	echo "@total"; sysctl -n hw.memsize
	echo "@swap"; sysctl -n vm.swapusage
	echo "@pressure"; sysctl -n kern.memorystatus_vm_pressure_level
	echo "@memory"; vm_stat
	echo "@cpu"; top -l 2 -n 0 -s 1 | grep '^CPU usage'
	heavy ;;
Linux)
	echo "@id"; cat /etc/machine-id
	echo "@load"; cat /proc/loadavg
	echo "@pressure"; cat /proc/pressure/memory
	echo "@waiting"; cat /proc/pressure/cpu
	echo "@memory"; grep -E '^(MemTotal|MemAvailable|SwapTotal|SwapFree):' /proc/meminfo
	echo "@cpu"; grep '^cpu ' /proc/stat; sleep 1; grep '^cpu ' /proc/stat
	heavy ;;
esac 2>/dev/null
exit 0`;

const GB = 1024 ** 3;
/**
 * Linux: memory is short when some work stood waiting for it this share of the last minute, in percent, and little of
 * it is left: work held to a limit of its own waits too, on a machine with plenty.
 */
const PRESSED_PERCENT = 10;
const LITTLE_LEFT = 0.25;
/** The last minute's share of a `/proc/pressure` file, in percent; NaN where there is none. */
const waited = (lines: readonly string[]) => Number(/^some avg10=[\d.]+ avg60=([\d.]+)/.exec(lines[0] ?? "")?.[1]);

/** A command that has its turn on a machine (rstack's `heavy-turn --report`), in GB. */
export type Heavy = {
	readonly what: string;
	readonly usedGb: number;
	/** What it was let have and doesn't use yet. */
	readonly pendingGb: number;
	readonly folder: string;
};
/** What a machine told: its measure, its identity (`null`: it has none to tell), and the heavy commands there. */
export type Told = { readonly measured: Measured; readonly identity: string | null; readonly heavy: readonly Heavy[] };

/** Measures `host`, its disk the one its home is on; rejects when it can't tell. */
export async function measure(host: MachineHost, context: Context): Promise<Told> {
	return readMeasure(await outputOf(host, SCRIPT, context));
}

/** What `script` says on `host`; rejects when it can't run there. */
export async function outputOf(host: MachineHost, script: string, context: Context): Promise<string> {
	if (host.platform !== "posix") throw new Error("only macOS and Linux can be measured");
	let output = "";
	const ran = await host.env.exec(
		["sh", "-c", script],
		{
			cwd: host.home,
			onOutput: (text, _context, { stream }) => {
				if (stream === "stdout") output += text;
			},
		},
		context,
	);
	if (!ran.ok) throw ran.error;
	return output;
}

/** Reads the script's output; throws, naming the part, for one that must be there and isn't. */
export function readMeasure(output: string): Told {
	const parts = new Map<string, string[]>();
	let lines: string[] = [];
	for (const line of output.split("\n")) {
		if (line.startsWith("@")) {
			lines = [];
			parts.set(line.slice(1).trim(), lines);
		} else if (line.trim() !== "") lines.push(line.trim());
	}
	const part = (name: string) => parts.get(name) ?? [];
	const known = (value: number | undefined, what: string): number => {
		if (value === undefined || !Number.isFinite(value)) throw new Error(`the machine didn't tell its ${what}`);
		return value;
	};
	const os = part("os")[0];
	if (os !== "Darwin" && os !== "Linux") throw new Error(`only macOS and Linux can be measured, not ${os ?? "this"}`);
	const mac = os === "Darwin";
	const cores = known(Number(part("cores")[0]), "cores");
	const idle = known(mac ? macIdle(part("cpu")) : linuxIdle(part("cpu")), "CPU use");
	// What runs and waits per core: a second's sample alone misses a machine busy in bursts.
	const load = Number(/[\d.]+/.exec(part("load")[0] ?? "")?.[0] ?? 0) / cores;
	const kb = (name: string) =>
		Number(new RegExp(`^${name}:\\s+(\\d+) kB`, "m").exec(part("memory").join("\n"))?.[1]) * 1024;
	const swap = mac ? macSwap(part("swap")) : kb("SwapTotal") - kb("SwapFree");
	const pressure = mac
		? Number(part("pressure")[0]) >= 2
		: waited(part("pressure")) >= PRESSED_PERCENT && kb("MemAvailable") <= kb("MemTotal") * LITTLE_LEFT;
	const waiting = waited(part("waiting"));
	const heavy = heavyOf(part("heavy"));
	const swapTotal = mac ? 0 : kb("SwapTotal");
	const told = mac ? /"([^"]+)"$/.exec(part("id")[0] ?? "")?.[1] : part("id")[0];
	const measured: Measured = {
		cores,
		cpuPercent: round(Math.max(100 - idle, Math.min(100, load * 100))),
		ramGb: round(known(mac ? macMemory(part("memory")) : kb("MemAvailable"), "memory") / GB),
		ramTotalGb: round(known(mac ? Number(part("total")[0]) : kb("MemTotal"), "memory") / GB),
		swapUsedGb: Number.isFinite(swap) ? round(swap / GB) : 0,
		memoryPressure: pressure,
		loadPerCore: round(load),
		cpuWaitPercent: Number.isFinite(waiting) ? round(waiting) : null,
		// The last line's fourth column, in KiB: a long device name keeps to its line with -P.
		diskGb: round((known(Number(part("disk").at(-1)?.split(/\s+/)[3]), "disk") * 1024) / GB),
		swapTotalGb: Number.isFinite(swapTotal) ? round(swapTotal / GB) : 0,
		promisedGb: round(heavy.reduce((sum, { pendingGb }) => sum + pendingGb, 0)),
	};
	// One that says what can't be isn't believed: it would be filled up on its word.
	const { ramGb, ramTotalGb, diskGb, cpuPercent } = measured;
	if (cores < 1 || ramTotalGb <= 0 || ramGb < 0 || ramGb > ramTotalGb || diskGb < 0 || cpuPercent < 0)
		throw new Error(`it says what can't be: ${ramGb} GB of RAM available of ${ramTotalGb}, ${cores} cores`);
	return { measured, identity: identityOf(mac, told, part("host")[0] ?? ""), heavy };
}

/** `heavy-turn --report`: `run`, pid, seconds, and in MB what it was let have, its cap and what it uses, tab by tab. */
function heavyOf(lines: readonly string[]): Heavy[] {
	return lines.flatMap((line) => {
		const [state, , , reserve, , used, , what = "", folder = "-"] = line.split("\t");
		const [mb, uses] = [Number(reserve), Number(used)];
		if (state !== "run" || !(mb >= 0) || !(uses >= 0)) return [];
		return [{ what, folder, usedGb: round(uses / 1024), pendingGb: round(Math.max(0, mb - uses) / 1024) }];
	});
}

/**
 * Who a machine is: a Mac by its hardware; Linux with its host name too, as machines cloned from one image may share the
 * id. `null`: it has none to tell (a container without one, an image not started yet).
 */
function identityOf(mac: boolean, id: string | undefined, host: string): string | null {
	if (id === undefined || id === "uninitialized") return null;
	return mac ? id : `${id}|${host}`;
}

/**
 * Whether `now` is another machine than `before`: one given a new host name is the same, and one that couldn't tell
 * before may be. One that can't tell any more is another: a machine doesn't lose its id.
 */
export const isAnother = (before: string, now: string): boolean =>
	before !== "" && before.split("|")[0] !== now.split("|")[0];

const round = (value: number) => Math.round(value * 10) / 10;

/** `total = 2048.00M  used = 1033.25M  free = 1014.75M  (encrypted)`. */
function macSwap(lines: readonly string[]): number {
	return Number(/used = ([\d.]+)M/.exec(lines[0] ?? "")?.[1]) * 1024 ** 2;
}
/** `CPU usage: 15.1% user, 7.20% sys, 77.77% idle`, the newest. */
function macIdle(lines: readonly string[]): number | undefined {
	const idle = /([\d.]+)% idle/.exec(lines.at(-1) ?? "")?.[1];
	return idle === undefined ? undefined : Number(idle);
}

/** Free, speculative and inactive pages: what an app gets without swapping. */
function macMemory(lines: readonly string[]): number | undefined {
	const size = /page size of (\d+) bytes/.exec(lines[0] ?? "")?.[1];
	const pages = (name: string) => {
		const line = lines.find((each) => each.startsWith(`Pages ${name}:`));
		return line === undefined ? Number.NaN : Number.parseInt(line.slice(line.indexOf(":") + 1), 10);
	};
	return size === undefined ? undefined : Number(size) * (pages("free") + pages("speculative") + pages("inactive"));
}

/** The idle part (idle and iowait) of the time between two `cpu` lines of /proc/stat. */
function linuxIdle(lines: readonly string[]): number | undefined {
	const [before, after] = lines.map((line) => line.split(/\s+/).slice(1, 9).map(Number));
	if (before === undefined || after === undefined) return undefined;
	const spent = after.map((value, at) => value - (before[at] ?? 0));
	const total = spent.reduce((sum, value) => sum + value, 0);
	return total <= 0 ? undefined : (((spent[3] ?? 0) + (spent[4] ?? 0)) / total) * 100;
}
