// Whether the machine Pi runs on has room to wake an agent: its worker is a process there. Only memory counts: a busy
// CPU makes it slower, and a server with two cores is busy for hours. Read again every half minute while something
// waits, so a peak holds a message back only as long as it lasts.

import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";

const MB = 1024;
/** A worker takes about 150 MB; the rest is for the machine not to swap. */
const NEEDED_MB = 250;

/** Why it has none, from what Linux tells; `null`: it has. */
export function shortOf(meminfo: string, pressure: string): string | null {
	const kb = (name: string) => Number(new RegExp(`^${name}:\\s+(\\d+) kB`, "m").exec(meminfo)?.[1]);
	const available = kb("MemAvailable");
	if (!Number.isFinite(available)) return null;
	const left = Math.round(available / MB);
	if (left < NEEDED_MB) return `${left} MB`;
	// Work stood waiting for memory: a share of the last ten seconds, and little of it left.
	const waited = Number(/^some avg10=([\d.]+)/m.exec(pressure)?.[1] ?? 0);
	return waited >= 20 && available < kb("MemTotal") * 0.15 ? `${left} MB` : null;
}

export async function roomHere(): Promise<string | null> {
	try {
		if (process.platform === "linux")
			return shortOf(
				await readFile("/proc/meminfo", "utf8"),
				await readFile("/proc/pressure/memory", "utf8").catch(() => ""),
			);
		if (process.platform === "darwin") {
			const { stdout } = await promisify(execFile)("sysctl", ["-n", "kern.memorystatus_vm_pressure_level"], {
				timeout: 5_000,
			});
			// 1 normal, 2 warning, 4 critical.
			return Number(stdout) >= 4 ? "macOS" : null;
		}
	} catch {
		// It can't tell: no reason to hold anything back.
	}
	return null;
}
