// The last hour of a machine in memory, a column every 10 seconds; nothing is written to disk. A column nobody measured
// is `null`: the chart leaves its gap.
import { HOUR_SLOTS, type Hour, type Line, RECENT_SLOTS, SLOT_MS } from "./contract.ts";
import { LONGEST_MS } from "./read.ts";

type Column = { cpu: number; cpus: number; memory: number; count: number };

export class History {
	readonly #columns = new Map<number, Column>();
	#last: number | undefined;

	/**
	 * What was measured at `at`, in percent. The columns since the measure before have it too: the CPU is the average
	 * over that time. After `cut` they stay empty.
	 */
	add(at: number, cpu: number | null, memory: number): void {
		const slot = Math.floor(at / SLOT_MS);
		const before =
			this.#last !== undefined && at - this.#last <= LONGEST_MS ? Math.floor(this.#last / SLOT_MS) : slot;
		for (let each = Math.min(slot, before + 1); each <= slot; each++) {
			const column = this.#columns.get(each) ?? { cpu: 0, cpus: 0, memory: 0, count: 0 };
			this.#columns.set(each, {
				cpu: column.cpu + (cpu ?? 0),
				cpus: column.cpus + (cpu === null ? 0 : 1),
				memory: column.memory + memory,
				count: column.count + 1,
			});
		}
		this.#last = at;
		if (this.#columns.size > HOUR_SLOTS + 60)
			for (const each of this.#columns.keys()) if (each < slot - HOUR_SLOTS) this.#columns.delete(each);
	}

	/** It stopped answering: what comes next doesn't fill the time until then. */
	cut(): void {
		this.#last = undefined;
	}

	/** The CPU of the last 10 minutes, up to the last whole column. */
	recent(now: number): Line {
		return this.#line(now, RECENT_SLOTS, ({ cpu, cpus }) => (cpus === 0 ? null : Math.round(cpu / cpus)));
	}

	hour(now: number): Hour {
		return {
			until: Math.floor(now / SLOT_MS) * SLOT_MS,
			cpu: this.#line(now, HOUR_SLOTS, ({ cpu, cpus }) => (cpus === 0 ? null : Math.round(cpu / cpus))),
			memory: this.#line(now, HOUR_SLOTS, ({ memory, count }) => Math.round(memory / count)),
		};
	}

	#line(now: number, slots: number, of: (column: Column) => number | null): Line {
		const end = Math.floor(now / SLOT_MS);
		return Array.from({ length: slots }, (_, at) => {
			const column = this.#columns.get(end - slots + at);
			return column === undefined ? null : of(column);
		});
	}
}
