// How long this waits for anything of Pi's, and how a loan's time is told. A cut that waits is no cut: whatever doesn't
// answer is said, and tried again.

import type { Context } from "@earendil-works/pi-roam/v1";
import { LOAN_MS } from "./contract.ts";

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
export async function each<T>(all: readonly T[], work: (one: T) => Promise<unknown>, width = 16): Promise<void> {
	const left = [...all];
	await Promise.all(
		Array.from({ length: Math.min(width, left.length) }, async () => {
			for (let one = left.shift(); one !== undefined; one = left.shift()) await work(one);
		}),
	);
}

export const over = (context: Context): boolean => context.abortSignal?.aborted === true;
export const soon = (ms: number, context: Context) =>
	new Promise<void>((resolve) => {
		const end = () => {
			clearTimeout(timer);
			resolve();
		};
		const timer = setTimeout(end, Math.max(0, Math.min(ms, 2 ** 30)));
		context.abortSignal?.addEventListener("abort", end, { once: true });
	});

export type Loan = { readonly since: number; readonly until: number; readonly spent: number };
/** What is left of a loan at `now`, by the clock and by the time it surely ran: a clock set back gives none away. */
export const loanLeft = ({ since, until, spent }: Loan, now: number): number =>
	now < since ? 0 : Math.min(until - now, until - since - spent);
export const loanMs = (): number => Number(process.env.RAM4_SERVER_ACCESS_LOAN_MS ?? LOAN_MS);
