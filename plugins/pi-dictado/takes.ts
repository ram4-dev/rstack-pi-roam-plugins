// A field's dictation on the page: what is being recorded, and what becomes of it. The recording stays here, in the
// page's memory, until there is a text or the person throws it away: a machine that is off loses nothing.
import { BACKGROUND_CONTEXT, type Context } from "@earendil-works/pi-roam/v1";
import { useSyncExternalStore } from "react";
import { CHUNK_SAMPLES, type Heard, type Language, MOST_SECONDS, RATE, type Why } from "./contract.ts";
import { MicrophoneError, type NoMicrophone, type Recorder, record } from "./recorder.ts";
import type { Term } from "./vocabulary.ts";

/** The server's part, as a call of it is made now. */
export type Remote = {
	begin(args: { machines: string[]; clean: boolean }, ctx: Context): Promise<{ take: string }>;
	opened(args: { take: string }, ctx: Context): Promise<{ why: Why; machine: string }>;
	record(args: { take: string; from: number; samples: string }, ctx: Context): Promise<null>;
	finish(
		args: { take: string; model: string; language: Language; terms: { write: string; heard: string[] }[] },
		ctx: Context,
	): Promise<Heard>;
	drop(args: { take: string }, ctx: Context): Promise<null>;
};

export type Settings = {
	readonly machine: string;
	readonly other: string;
	readonly model: string;
	readonly language: Language;
	readonly clean: boolean;
	readonly terms: readonly Term[];
};

/** The field a dictation is written in. */
export type Field = {
	/** Puts `text` where the caret is, beside what is written. */
	insert(text: string): void;
	/** Changes `from`, as it was put, for `to`; `false` once the person changed it. */
	replace(from: string, to: string): boolean;
};

export type Phase =
	| { readonly kind: "idle" }
	/** `unanswered`: its machine isn't there, known while the person still talks. */
	| { readonly kind: "listening"; readonly since: number; readonly unanswered?: { why: Why; machine: string } }
	| { readonly kind: "working" }
	/** Written; what was left out of it, and which of the two is in the field. */
	| { readonly kind: "written"; readonly heard: Heard; readonly original: boolean }
	/** Heard while its field was away: written when it is back. */
	| { readonly kind: "waiting"; readonly heard: Heard }
	| { readonly kind: "silence" }
	/** Not heard: the recording is here. */
	| { readonly kind: "kept"; readonly why: Why; readonly machine: string; readonly seconds: number }
	| { readonly kind: "noMicrophone"; readonly why: NoMicrophone }
	| { readonly kind: "noMachine" };

const IDLE: Phase = { kind: "idle" };
/** Less than this is a slip of the finger. */
const LEAST_SECONDS = 0.4;
const call = BACKGROUND_CONTEXT;

type Live = { take: string; sent: number; readonly sending: { last: Promise<unknown> } };

export class Dictated {
	#phase: Phase = IDLE;
	readonly #listeners = new Set<() => void>();
	readonly #meters = new Set<(level: number) => void>();
	#samples: Int16Array<ArrayBuffer>[] = [];
	#count = 0;
	#recorder: Recorder | undefined;
	#starting: AbortController | undefined;
	#live: Promise<Live> | undefined;
	#field: Field | undefined;
	/** Goes up whenever what was under way stops mattering. */
	#turn = 0;
	remote: Remote | undefined;
	settings: Settings | undefined;

	get phase(): Phase {
		return this.#phase;
	}
	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};
	/** How loud it is, as it is heard: too often for a render each. */
	meter(show: (level: number) => void): () => void {
		this.#meters.add(show);
		return () => void this.#meters.delete(show);
	}
	#become(phase: Phase): void {
		this.#phase = phase;
		for (const listener of this.#listeners) listener();
	}

	/** The field is shown; what it answers takes it away. */
	placed(field: Field): () => void {
		this.#field = field;
		if (this.#phase.kind === "waiting") this.#write(this.#phase.heard);
		return () => {
			if (this.#field !== field) return;
			this.#field = undefined;
			// A microphone nobody sees is off.
			if (this.#phase.kind === "listening") this.#keep("none", "");
		};
	}

	async start(): Promise<void> {
		// What is kept waits for the person: another recording would take its place.
		if (["listening", "working", "kept"].includes(this.#phase.kind) || this.#starting !== undefined) return;
		const { settings } = this;
		if (settings === undefined || settings.machine === "") return this.#become({ kind: "noMachine" });
		this.#forget();
		const turn = this.#turn;
		const starting = new AbortController();
		this.#starting = starting;
		try {
			const recorder = await record(
				(samples, level) => this.#take(samples, level),
				() => void this.finish(),
				starting.signal,
			);
			if (turn !== this.#turn) return recorder.stop();
			this.#recorder = recorder;
			this.#become({ kind: "listening", since: Date.now() });
			this.#live = this.#begin();
			const live = await this.#live.catch(() => undefined);
			if (live === undefined || turn !== this.#turn) return;
			const { why, machine } = await this.remote!.opened({ take: live.take }, call);
			const { phase } = this;
			if (why !== "none" && turn === this.#turn && phase.kind === "listening")
				this.#become({ ...phase, unanswered: { why, machine } });
		} catch (error) {
			if (turn === this.#turn && error instanceof MicrophoneError)
				this.#become({ kind: "noMicrophone", why: error.why });
		} finally {
			if (this.#starting === starting) this.#starting = undefined;
		}
	}

	#take(samples: Int16Array<ArrayBuffer>, level: number): void {
		this.#samples.push(samples);
		this.#count += samples.length;
		for (const show of this.#meters) show(level);
		if (this.#count >= MOST_SECONDS * RATE) return void this.finish();
		// Sent while it is recorded, so that only its end is left to send.
		const live = this.#live;
		if (live !== undefined)
			live.then(
				(live) => {
					if (this.#count - live.sent >= RATE) this.#send(live, false);
				},
				() => undefined,
			);
	}

	async #begin(): Promise<Live> {
		const { remote, settings } = this;
		if (remote === undefined || settings === undefined) throw new Error("dictation: not connected");
		const machines = [settings.machine, ...(settings.other === "" ? [] : [settings.other])];
		const { take } = await remote.begin({ machines, clean: settings.clean && settings.language === "es" }, call);
		return { take, sent: 0, sending: { last: Promise.resolve() } };
	}

	/** Sends what isn't sent yet, in order. */
	#send(live: Live, all: boolean): void {
		const samples = joined(this.#samples, this.#count);
		while (this.#count - live.sent >= (all ? 1 : RATE)) {
			const from = live.sent;
			const piece = samples.subarray(from, Math.min(this.#count, from + CHUNK_SAMPLES));
			live.sent += piece.length;
			live.sending.last = live.sending.last.then(() =>
				this.remote!.record({ take: live.take, from, samples: base64Of(piece) }, call),
			);
			live.sending.last.catch(() => undefined);
		}
	}

	/** What was recorded, heard and written. */
	async finish(): Promise<void> {
		if (this.#phase.kind !== "listening" && this.#phase.kind !== "kept") {
			// Let go before the microphone opened.
			if (this.#starting !== undefined) this.cancel();
			return;
		}
		const again = this.#phase.kind === "kept";
		this.#recorder?.stop();
		this.#recorder = undefined;
		if (this.#count < LEAST_SECONDS * RATE) return this.cancel();
		const turn = this.#turn;
		this.#become({ kind: "working" });
		let heard: Heard | undefined;
		// What began while it was recorded, if it still stands; else all of it once more.
		for (const live of again ? [undefined] : [this.#live, undefined])
			try {
				const now = await (live ?? this.#begin());
				this.#send(now, true);
				await now.sending.last;
				const { model, language, terms } = this.settings!;
				heard = await this.remote!.finish(
					{
						take: now.take,
						model,
						language,
						terms: terms.map(({ write, heard }) => ({ write, heard: [...heard] })),
					},
					call,
				);
				break;
			} catch {
				if (turn !== this.#turn) return;
			}
		if (turn !== this.#turn) return;
		this.#live = undefined;
		if (heard === undefined) return this.#keep("gone", "");
		if (heard.why !== "none") return this.#keep(heard.why, heard.machine);
		this.#forget();
		if (heard.text === "") return this.#become({ kind: "silence" });
		if (this.#field === undefined) return this.#become({ kind: "waiting", heard });
		this.#write(heard);
	}

	#write(heard: Heard): void {
		this.#field?.insert(heard.text);
		this.#become(heard.removed.length === 0 ? IDLE : { kind: "written", heard, original: false });
	}

	/** Puts what was heard in place of the clean text, or back. */
	swap(): void {
		if (this.#phase.kind !== "written") return;
		const { heard, original } = this.#phase;
		const [from, to] = original ? [heard.raw, heard.text] : [heard.text, heard.raw];
		this.#become(this.#field?.replace(from, to) === true ? { kind: "written", heard, original: !original } : IDLE);
	}

	#keep(why: Why, machine: string): void {
		this.#recorder?.stop();
		this.#recorder = undefined;
		this.#drop();
		if (this.#count < LEAST_SECONDS * RATE) this.cancel();
		else this.#become({ kind: "kept", why, machine, seconds: Math.max(1, Math.round(this.#count / RATE)) });
	}

	/** Nothing of it stays, here or there. */
	cancel(): void {
		this.#forget();
		this.#become(IDLE);
	}

	#drop(): void {
		const { remote } = this;
		this.#live?.then(({ take }) => remote?.drop({ take }, call)).catch(() => undefined);
		this.#live = undefined;
	}
	#forget(): void {
		this.#turn++;
		this.#starting?.abort();
		this.#starting = undefined;
		this.#recorder?.stop();
		this.#recorder = undefined;
		this.#drop();
		this.#samples = [];
		this.#count = 0;
	}
}

function joined(pieces: Int16Array<ArrayBuffer>[], count: number): Int16Array<ArrayBuffer> {
	if (pieces.length === 1) return pieces[0]!;
	const all = new Int16Array(count);
	let at = 0;
	for (const piece of pieces) {
		all.set(piece, at);
		at += piece.length;
	}
	pieces.splice(0, pieces.length, all);
	return all;
}

/** Every browser's numbers are little-endian, as the server reads them. */
function base64Of(samples: Int16Array<ArrayBuffer>): string {
	const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);
	let text = "";
	for (let at = 0; at < bytes.length; at += 8_192) text += String.fromCharCode(...bytes.subarray(at, at + 8_192));
	return btoa(text);
}

/** Each field's dictation, by the field's name: one shown again finds its own. */
const FIELDS = new Map<string, Dictated>();
export function dictatedOf(field: string): Dictated {
	let found = FIELDS.get(field);
	if (found === undefined) {
		found = new Dictated();
		FIELDS.set(field, found);
	}
	return found;
}

export const usePhase = (dictated: Dictated): Phase => useSyncExternalStore(dictated.subscribe, () => dictated.phase);
