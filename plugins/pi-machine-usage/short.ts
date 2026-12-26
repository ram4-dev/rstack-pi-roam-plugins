// When a machine is really short of something. It starts under one mark and ends over a higher one, so a figure that
// moves around a mark doesn't blink; the CPU never counts: busy for a while is what it is for.
import type { MachineUsage, Now } from "./contract.ts";

const GB = 1024;
/** Memory that a program can still get: under a tenth of it, or 1 GB where that is less. */
const MEMORY = { share: 0.1, most: 1 * GB, over: 1.5 };
/** Disk: under a tenth of it, or 10 GB where that is less. */
const DISK = { share: 0.1, most: 10 * GB, over: 1.25 };
/** Memory comes and goes in a second: it takes this many turns in a row either way. */
const TURNS = 2;

type Mark = typeof MEMORY;
const isShort = (was: boolean, left: number, total: number, { share, most, over }: Mark) =>
	left < Math.min(total * share, most) * (was ? over : 1);

export class Short {
	#memory = false;
	#disk = false;
	#turns = 0;
	#now: MachineUsage["short"] = [];

	get now(): MachineUsage["short"] {
		return this.#now;
	}

	/** `pressed`: the system itself says its memory is at its worst. */
	tell({ memoryLeft, memoryTotal, disk }: Now, pressed: boolean): void {
		const memory = pressed || isShort(this.#memory, memoryLeft, memoryTotal, MEMORY);
		this.#turns = memory === this.#memory ? 0 : this.#turns + 1;
		if (this.#turns >= TURNS) {
			this.#memory = memory;
			this.#turns = 0;
		}
		this.#disk = disk !== null && isShort(this.#disk, disk.left, disk.total, DISK);
		if (this.#memory !== this.#now.includes("memory") || this.#disk !== this.#now.includes("disk"))
			this.#now = [...(this.#memory ? (["memory"] as const) : []), ...(this.#disk ? (["disk"] as const) : [])];
	}
}
