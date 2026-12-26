// The microphone as 16-bit samples at the rate Hex reads. Chrome and Safari record in different file formats, so none is
// used: the page takes the samples themselves, and nothing has to be decoded on the way.
import { RATE } from "./contract.ts";

/** Why there is no microphone. */
export type NoMicrophone = "denied" | "noDevice" | "insecure";
export class MicrophoneError extends Error {
	readonly why: NoMicrophone;
	constructor(why: NoMicrophone) {
		super(why);
		this.why = why;
	}
}

/** Samples at a time: some 45 ms, so a page busy for a moment loses none. */
const PIECE = 2_048;

/** Samples at `from` a second given at `RATE`, a piece at a time: what is over `RATE`'s reach is filtered out first. */
export class Resampler {
	readonly #step: number;
	readonly #half: number;
	readonly #cut: number;
	#held = new Float32Array(0);
	#at: number;

	constructor(from: number) {
		this.#step = from / RATE;
		this.#cut = Math.min(1, 1 / this.#step) * 0.92;
		this.#half = Math.ceil(12 * Math.max(1, this.#step));
		this.#at = 0;
		// As if silence came before: the first sample has its neighbours.
		this.#held = new Float32Array(this.#half);
		this.#at = this.#half;
	}

	push(piece: Float32Array): Int16Array<ArrayBuffer> {
		const all = new Float32Array(this.#held.length + piece.length);
		all.set(this.#held);
		all.set(piece, this.#held.length);
		const made: number[] = [];
		while (this.#at + this.#half < all.length) {
			const middle = Math.floor(this.#at);
			let sum = 0;
			let weight = 0;
			for (let i = middle - this.#half + 1; i <= middle + this.#half; i++) {
				const x = i - this.#at;
				const angle = Math.PI * x * this.#cut;
				const window = 0.5 + 0.5 * Math.cos((Math.PI * x) / (this.#half + 1));
				const share = (x === 0 ? 1 : Math.sin(angle) / angle) * window;
				sum += (all[i] ?? 0) * share;
				weight += share;
			}
			made.push(Math.max(-32_768, Math.min(32_767, Math.round((sum / weight) * 32_767))));
			this.#at += this.#step;
		}
		const from = Math.max(0, Math.floor(this.#at) - this.#half);
		this.#held = all.slice(from);
		this.#at -= from;
		return Int16Array.from(made);
	}
}

/** A browser that won't let sound start says nothing: it isn't waited for longer than this. */
const soon = (started: Promise<void>) =>
	Promise.race([
		started,
		new Promise<never>((_, reject) => setTimeout(() => reject(new Error("dictation: no sound")), 3_000)),
	]);

let opening: AudioContext | undefined;
/** A finger lets sound start when it lifts, not when it lands: called then, for a recording still opening. */
export const wake = (): void => void opening?.resume().catch(() => undefined);

export type Recorder = { readonly stop: () => void };

/**
 * Starts to record: `onSamples` gets each piece with how loud it is, 0 to 1; `onCut` runs if the system takes the
 * microphone away (a call). Call it in the press itself: a phone lets sound start only there.
 */
export async function record(
	onSamples: (samples: Int16Array<ArrayBuffer>, level: number) => void,
	onCut: () => void,
	signal: AbortSignal,
): Promise<Recorder> {
	if (!window.isSecureContext || navigator.mediaDevices === undefined) throw new MicrophoneError("insecure");
	const audio = new AudioContext();
	opening = audio;
	let stream: MediaStream | undefined;
	const stop = () => {
		for (const track of stream?.getTracks() ?? []) track.stop();
		if (audio.state !== "closed") void audio.close().catch(() => undefined);
	};
	try {
		void audio.resume().catch(() => undefined);
		stream = await navigator.mediaDevices.getUserMedia({
			audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
		});
		signal.throwIfAborted();
		// A phone may have refused it before the microphone was given.
		if (audio.state !== "running") await soon(audio.resume());
		const resampler = new Resampler(audio.sampleRate);
		// The old way to read samples, which every browser keeps. The new one, a worklet, is a script file of its own, and
		// Pi's page runs no script that isn't a facet's.
		const tap = audio.createScriptProcessor(PIECE, 1, 1);
		tap.onaudioprocess = ({ inputBuffer }) => {
			const data = inputBuffer.getChannelData(0);
			let sum = 0;
			for (const sample of data) sum += sample * sample;
			// Speech is some -50 to -15 dB.
			const loud = 10 * Math.log10(sum / data.length + 1e-9);
			onSamples(resampler.push(data), Math.max(0, Math.min(1, (loud + 55) / 40)));
		};
		audio.createMediaStreamSource(stream).connect(tap);
		// Its output is silence: connected because browsers run it only then.
		tap.connect(audio.destination);
		stream.getAudioTracks()[0]?.addEventListener("ended", onCut, { once: true });
		return {
			stop: () => {
				tap.onaudioprocess = null;
				stop();
			},
		};
	} catch (error) {
		stop();
		if (signal.aborted) throw error;
		const { name } = error as DOMException;
		if (name === "NotAllowedError" || name === "SecurityError") throw new MicrophoneError("denied");
		// What it was goes to the browser's console: the person is told what they can do.
		console.warn("dictation: no microphone", error);
		throw new MicrophoneError("noDevice");
	} finally {
		if (opening === audio) opening = undefined;
	}
}
