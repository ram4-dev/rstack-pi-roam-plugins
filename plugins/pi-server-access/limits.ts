// How long this waits for anything of Pi's. A cut that waits is no cut: whatever doesn't answer is said, and tried again.

import type { Context } from "@earendil-works/pi-roam/v1";

export const PATIENCE_MS = 8_000;

export async function within<T>(what: string, work: Promise<T>, ms = PATIENCE_MS): Promise<T> {
	let timer: NodeJS.Timeout | undefined;
	// It may still fail once nobody waits for it.
	work.catch(() => undefined);
	try {
		return await Promise.race([
			work,
			new Promise<never>((_resolve, reject) => {
				timer = setTimeout(() => reject(new Error(`${what}: no answer in ${ms / 1000} s`)), ms);
			}),
		]);
	} finally {
		clearTimeout(timer);
	}
}

/** `work` for each of `all`, `width` at a time: one that waits holds up nobody but its turn. */
export async function each<T>(all: Iterable<T>, work: (one: T) => Promise<unknown>, width = 16): Promise<void> {
	const left = [...all];
	await Promise.all(
		Array.from({ length: Math.min(width, left.length) }, async () => {
			while (left.length > 0) await work(left.shift() as T);
		}),
	);
}

/** One thing at a time about each `K`; the others go on. */
export class Lines<K> {
	readonly #last = new Map<K, Promise<unknown>>();

	in<T>(key: K, work: () => Promise<T>): Promise<T> {
		const turn = (this.#last.get(key) ?? Promise.resolve()).then(work, work);
		const quiet = turn.catch(() => undefined);
		this.#last.set(key, quiet);
		void quiet.then(() => {
			if (this.#last.get(key) === quiet) this.#last.delete(key);
		});
		return turn;
	}

	has = (key: K): boolean => this.#last.has(key);
}

export const over = (context: Context): boolean => context.abortSignal?.aborted === true;
export const soon = (ms: number, context: Context) =>
	new Promise<void>((resolve) => {
		const end = () => {
			clearTimeout(timer);
			resolve();
		};
		const timer = setTimeout(end, ms);
		context.abortSignal?.addEventListener("abort", end, { once: true });
	});
export const words = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 300);
