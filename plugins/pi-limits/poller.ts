// Asks for the limits, one question at a time, only while someone looks, and keeps the last answer in memory: nothing
// is written. One that fails is asked less and less often, and never before it said.
import { BACKGROUND_CONTEXT, type Context, withAbortSignal } from "@earendil-works/pi-roam/v1";
import type { LimitWindow, Why } from "./contract.ts";
import { NoLimits } from "./read.ts";

const MINUTE_MS = 60_000;

/** One question: whose limits (`key`), how often at most, and how to ask. */
export type Ask = {
	readonly key: string;
	readonly everyMs: number;
	readonly read: (context: Context) => Promise<LimitWindow[]>;
};

export type Known = {
	readonly state: "ok" | "silent" | "failed";
	readonly why: Why;
	/** When it last told its windows; 0: never. */
	readonly at: number;
	readonly windows: readonly LimitWindow[];
};
type Turn = { known: Known | undefined; asked: number; next: number; failures: number };

/** What it says when it has no limit, however often it is asked: no failure. */
const SILENT: ReadonlySet<Why> = new Set([
	"none",
	"apiKey",
	"chatgpt",
	"ownAddress",
	"noBudget",
	"noReport",
	"unknown",
]);

export type Pace = { readonly pauseMs: number; readonly longestMs: number; readonly againMs: number };
const PACE: Pace = { pauseMs: 3_000, longestMs: 4 * 60 * MINUTE_MS, againMs: MINUTE_MS };

export class Poller {
	readonly #pace: Pace;
	readonly #told: (line: string) => void;
	readonly #turns = new Map<string, Turn>();
	/** What each holder looks at. */
	readonly #wanted = new Map<object, readonly Ask[]>();
	readonly #listeners = new Set<() => void>();
	#timer: NodeJS.Timeout | undefined;
	#asking = false;
	#closed = false;

	/** `told` hears each change of how a question goes: its key and one word, never an answer. */
	constructor(told: (line: string) => void, pace: Pace = PACE) {
		this.#told = told;
		this.#pace = pace;
	}

	known(key: string): Known | undefined {
		return this.#turns.get(key)?.known;
	}

	listen(changed: () => void): () => void {
		this.#listeners.add(changed);
		return () => void this.#listeners.delete(changed);
	}

	/** `holder` looks at `asks` from now on; none: it stopped looking. */
	want(holder: object, asks: readonly Ask[]): void {
		if (asks.length === 0) this.#wanted.delete(holder);
		else this.#wanted.set(holder, asks);
		this.#plan();
	}

	/** Asks `keys` now, but one asked a moment ago or that said to wait. */
	refresh(keys: readonly string[]): void {
		const now = Date.now();
		for (const key of keys) {
			const turn = this.#turns.get(key);
			if (turn === undefined || turn.known?.why === "tooMany") continue;
			if (now - turn.asked >= this.#pace.againMs) turn.next = now;
		}
		this.#plan();
	}

	close(): void {
		this.#closed = true;
		clearTimeout(this.#timer);
	}

	/** The question whose time comes first. */
	#first(): { readonly ask: Ask; readonly at: number } | undefined {
		let first: { ask: Ask; at: number } | undefined;
		for (const asks of this.#wanted.values())
			for (const ask of asks) {
				const at = this.#turns.get(ask.key)?.next ?? 0;
				if (first === undefined || at < first.at) first = { ask, at };
			}
		return first;
	}

	#plan(): void {
		clearTimeout(this.#timer);
		if (this.#closed || this.#asking) return;
		const first = this.#first();
		if (first === undefined) return;
		this.#timer = setTimeout(() => void this.#ask(first.ask), Math.max(0, first.at - Date.now()));
		this.#timer.unref();
	}

	async #ask(ask: Ask): Promise<void> {
		this.#asking = true;
		const turn = this.#turns.get(ask.key) ?? { known: undefined, asked: 0, next: 0, failures: 0 };
		this.#turns.set(ask.key, turn);
		const before = turn.known;
		turn.asked = Date.now();
		let waitMs = ask.everyMs;
		try {
			const context = withAbortSignal(AbortSignal.timeout(MINUTE_MS), BACKGROUND_CONTEXT);
			const windows = await ask.read(context);
			turn.failures = 0;
			turn.known = { state: "ok", why: "none", at: Date.now(), windows };
			// A window about to be renewed: what it says then is what matters.
			const renewed = windows
				.map(({ resetsAt }) => resetsAt + MINUTE_MS - Date.now())
				.filter((ms) => ms > MINUTE_MS);
			waitMs = Math.min(waitMs, ...renewed);
		} catch (error) {
			const why = error instanceof NoLimits ? error.why : "network";
			if (SILENT.has(why)) {
				turn.failures = 0;
				turn.known = { state: "silent", why, at: 0, windows: [] };
			} else {
				turn.failures++;
				turn.known = { state: "failed", why, at: before?.at ?? 0, windows: before?.windows ?? [] };
				waitMs = Math.min(this.#pace.longestMs, ask.everyMs * 2 ** (turn.failures - 1));
			}
			if (error instanceof NoLimits) waitMs = Math.max(waitMs, error.waitMs);
		}
		turn.next = Date.now() + waitMs;
		const { state, why } = turn.known;
		if (before?.state !== state || before.why !== why) this.#told(`${ask.key} ${state === "ok" ? "ok" : why}`);
		for (const changed of this.#listeners) changed();
		await new Promise<void>((done) => setTimeout(done, this.#pace.pauseMs).unref());
		this.#asking = false;
		this.#plan();
	}
}
