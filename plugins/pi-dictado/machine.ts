// One dictation on the machine that has Hex (or ArgenHex): the only commands this plugin ever runs. Each script is a
// constant and what it is given are a folder the machine itself made, and a model's and a language's id; what a person
// said travels in files of that folder, which only the machine's own account can read and which are deleted here.
//
// Hex's own app, if open, is asked through its CLI: `transcribe` pastes nothing and writes nothing to its history, and
// the model it is to use is told for that one call.
import { type Context, withAbortSignal } from "@earendil-works/pi-roam/v1";
import type { Why } from "./contract.ts";

type Outcome<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: Error };
/** What a machine is asked to do, as far as a dictation needs it. */
export type Env = {
	exec(
		command: readonly string[],
		options: {
			readonly timeout?: number;
			readonly onOutput?: (text: string, context: Context, info: { readonly stream: "stdout" | "stderr" }) => void;
		},
		context: Context,
	): Promise<Outcome<{ readonly exitCode: number }>>;
	writeFile(path: string, content: string | Uint8Array, context: Context): Promise<Outcome<void>>;
	remove(
		path: string,
		options: { readonly recursive?: boolean; readonly force?: boolean },
		context: Context,
	): Promise<Outcome<void>>;
};

export class NoDictation extends Error {
	readonly why: Exclude<Why, "none">;
	constructor(why: Exclude<Why, "none">) {
		super(why);
		this.why = why;
	}
}

/** A machine that says nothing for this long is off, asleep or out of reach. */
export const ANSWERS_MS = 2_000;
/** The same once it answered, asked every little while: together, no more than that. */
const STAYS_MS = 1_500;
/** The longest a take can stay open: a recording's most and some. */
const OPEN_SECONDS = 20 * 60;
const CLEAN_MS = 2_500;
const MISSING = 127;
const MOST_CHARS = 400_000;
const FOLDER = /^\/[^\0\n]*\/pi-dictation\.[A-Za-z0-9]+$/;

const FIND = `
h=\${HOME:-}; [ -n "$h" ] || h=$(cd ~ 2>/dev/null && pwd)
PATH="\${PATH:-/usr/bin:/bin}:$h/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"; export PATH
bin=
for each in argenhex "/Applications/ArgenHex.app/Contents/MacOS/argenhex" "$h/Applications/ArgenHex.app/Contents/MacOS/argenhex" \\
	hex "/Applications/Hex.app/Contents/MacOS/hex" "$h/Applications/Hex.app/Contents/MacOS/hex"; do
	found=$(command -v "$each" 2>/dev/null) || continue
	case $("$found" --version </dev/null 2>/dev/null) in *[Hh][Ee][Xx]*) bin=$found; break ;; esac
done
[ -n "$bin" ] || exit ${MISSING}
`;

/** Makes the take's folder and, to clean, starts the cleanup model while the person still talks. Stays until ended. */
const OPEN = `
umask 077
${FIND}
t=\${TMPDIR:-/tmp}; t=\${t%/}
find "$t/." -maxdepth 1 -type d -name 'pi-dictation.*' -mmin +30 -exec rm -rf {} + 2>/dev/null
d=$(mktemp -d "$t/pi-dictation.XXXXXXXXXX") && mkfifo "$d/in" || exit 71
trap 'rm -rf "$d"' EXIT
trap 'exit 75' HUP INT TERM
m=
[ "$1" = clean ] && for each in "\${HEX_CLEANUP_ES_MODEL_DIR:-}" "$h/Library/Application Support/hex/models/cleanup-es" \\
	"\${XDG_DATA_HOME:-$h/.local/share}/hex/models/cleanup-es"; do
	[ -n "$each" ] && [ -f "$each/runtime.json" ] && m=$each && break
done
if [ -n "$m" ]; then "$bin" dev cleanup-eval --model-dir "$m" <>"$d/in" 2>/dev/null &
else cat <>"$d/in" >/dev/null &
fi
printf 'open\\t%s\\t%s\\t%s\\n' "\${m:+clean}" "$d" "$bin"
wait
`;

const HEAR = `
trap 'rm -f "$1/audio.wav"' EXIT
if [ -n "$3" ]; then "$2" transcribe "$1/audio.wav" --language "$4" --model "$3" --json </dev/null 2>/dev/null
else "$2" transcribe "$1/audio.wav" --language "$4" --json </dev/null 2>/dev/null
fi
`;

const CLEAN = `cat "$1/text.json" >"$1/in"; rm -f "$1/text.json"`;

const MODELS = `${FIND}
"$bin" model list --json </dev/null 2>/dev/null
`;

const script = (body: string, ...given: readonly string[]) => ["/bin/sh", "-c", body, "pi-dictation", ...given];

/** `work` under `context`, given up after `ms`. */
async function within<T>(
	ms: number,
	context: Context,
	work: (context: Context) => Promise<T>,
	late: () => Error = () => new NoDictation("asleep"),
): Promise<T> {
	const stop = new AbortController();
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		return await Promise.race([
			work(withAbortSignal(stop.signal, context)),
			new Promise<never>((_, reject) => {
				timer = setTimeout(() => reject(late()), ms);
			}),
		]);
	} finally {
		clearTimeout(timer);
		stop.abort();
	}
}

/** A take open on a machine. */
export class Take {
	readonly #env: Env;
	readonly #folder: string;
	readonly #bin: string;
	readonly #stop: AbortController;
	/** Whether the machine has the cleanup model. */
	readonly cleans: boolean;
	#answer: ((line: string) => void) | undefined;
	#ended = false;

	private constructor(env: Env, stop: AbortController, opened: Opened) {
		this.#env = env;
		this.#stop = stop;
		this.#folder = opened.folder;
		this.#bin = opened.bin;
		this.cleans = opened.cleans;
	}

	/** Opens one, or says in `ANSWERS_MS` why there is none. `reach` connects to the machine. */
	static async open(
		reach: (context: Context) => Promise<Env | undefined>,
		clean: boolean,
		context: Context,
	): Promise<Take> {
		const stop = new AbortController();
		const kept = withAbortSignal(stop.signal, context);
		let take: Take | undefined;
		const opening = (async () => {
			const env = await reach(kept).catch((error: unknown) => {
				if (error instanceof NoDictation) throw error;
				return undefined;
			});
			if (env === undefined) throw new NoDictation("asleep");
			const opened = await new Promise<Opened>((resolve, reject) => {
				let output = "";
				env.exec(
					script(OPEN, clean ? "clean" : "plain"),
					{
						timeout: OPEN_SECONDS,
						onOutput: (text, _context, { stream }) => {
							if (stream !== "stdout" || output.length > MOST_CHARS) return;
							output += text;
							for (let end = output.indexOf("\n"); end >= 0; end = output.indexOf("\n")) {
								const line = output.slice(0, end);
								output = output.slice(end + 1);
								if (take !== undefined) take.#answer?.(line);
								else {
									const opened = openedOf(line);
									if (opened === undefined) reject(new NoDictation("failed"));
									else resolve(opened);
								}
							}
						},
					},
					kept,
				).then(
					(ran) => {
						if (take !== undefined) take.#ended = true;
						reject(
							new NoDictation(!ran.ok ? "asleep" : ran.value.exitCode === MISSING ? "notInstalled" : "failed"),
						);
					},
					() => reject(new NoDictation("asleep")),
				);
			});
			take = new Take(env, stop, opened);
			return take;
		})();
		try {
			return await within(ANSWERS_MS, context, () => opening);
		} catch (error) {
			stop.abort();
			// It may still open late: nothing stays behind there.
			opening.then(
				(late) => late.close(context),
				() => undefined,
			);
			throw error instanceof NoDictation ? error : new NoDictation("failed");
		}
	}

	/** Whether what it runs there is still running, as far as is known without asking. */
	get alive(): boolean {
		return !this.#ended && !this.#stop.signal.aborted;
	}

	/** What `wav` says, in the words of the machine's model; `""` when nobody spoke. */
	hear(wav: Uint8Array, model: string, language: string, context: Context): Promise<string> {
		return this.#watched(context, async (kept) => {
			const path = `${this.#folder}/audio.wav`;
			if (!(await this.#env.writeFile(path, wav, kept)).ok) throw new NoDictation("asleep");
			for (let tries = 0; ; tries++) {
				const reply = await this.#transcribed(model, language, kept);
				if (reply !== undefined) return reply;
				if (tries === 4) throw new NoDictation("busy");
				await new Promise((done) => setTimeout(done, 600));
				if (!(await this.#env.writeFile(path, wav, kept)).ok) throw new NoDictation("asleep");
			}
		});
	}

	async #transcribed(model: string, language: string, context: Context): Promise<string | undefined> {
		let output = "";
		const ran = await this.#env.exec(
			script(HEAR, this.#folder, this.#bin, model, language),
			{
				onOutput: (text, _context, { stream }) => {
					if (stream === "stdout" && output.length < MOST_CHARS) output += text;
				},
			},
			context,
		);
		if (!ran.ok) throw new NoDictation("asleep");
		return replyOf(output);
	}

	/** What the cleanup model would do with each token of `text`; `undefined` when it doesn't say in time. */
	async actions(text: string, context: Context): Promise<readonly string[] | undefined> {
		if (!this.cleans || !this.alive) return undefined;
		const said = new Promise<string>((resolve) => {
			this.#answer = resolve;
		});
		try {
			return await within(CLEAN_MS, context, async (kept) => {
				const line = `${JSON.stringify({ id: 1, text })}\n`;
				if (!(await this.#env.writeFile(`${this.#folder}/text.json`, line, kept)).ok) return undefined;
				const ran = await this.#env.exec(script(CLEAN, this.#folder), {}, kept);
				return ran.ok ? actionsOf(await said) : undefined;
			});
		} catch {
			return undefined;
		} finally {
			this.#answer = undefined;
		}
	}

	/** Ends it: nothing of it stays on the machine. */
	async close(context: Context): Promise<void> {
		const folder = this.#folder;
		await within(ANSWERS_MS * 5, context, (kept) =>
			this.#env.remove(folder, { recursive: true, force: true }, kept),
		).catch(() => undefined);
		this.#stop.abort();
	}

	/** `work`, while the machine keeps answering: one that goes to sleep in the middle is told as soon as one opening. */
	async #watched<T>(context: Context, work: (context: Context) => Promise<T>): Promise<T> {
		const stop = new AbortController();
		const kept = withAbortSignal(stop.signal, context);
		const watch = async (): Promise<never> => {
			for (;;) {
				if (stop.signal.aborted) return new Promise<never>(() => undefined);
				const there = await within(STAYS_MS, context, (each) => this.#env.exec(["/bin/sh", "-c", ":"], {}, each));
				if (!there.ok) throw new NoDictation("asleep");
				await new Promise((done) => setTimeout(done, 400));
			}
		};
		try {
			return await Promise.race([work(kept), watch()]);
		} catch (error) {
			throw error instanceof NoDictation ? error : new NoDictation("asleep");
		} finally {
			stop.abort();
		}
	}
}

type Opened = { readonly folder: string; readonly bin: string; readonly cleans: boolean };
function openedOf(line: string): Opened | undefined {
	const [head, cleans, folder, bin] = line.split("\t");
	if (head !== "open" || folder === undefined || !FOLDER.test(folder) || bin?.startsWith("/") !== true)
		return undefined;
	return { folder, bin, cleans: cleans === "clean" };
}

const FAILURES: Readonly<Record<string, Exclude<Why, "none">>> = {
	busy: "busy",
	"model-unavailable": "model",
	"unknown-model": "model",
	"unsupported-language": "model",
};

/** The transcript of Hex's reply; `undefined` while it is busy with another. */
export function replyOf(output: string): string | undefined {
	let reply: { status?: unknown; text?: unknown; code?: unknown };
	try {
		reply = JSON.parse(output) as typeof reply;
	} catch {
		throw new NoDictation("failed");
	}
	if (reply.status === "transcript" && typeof reply.text === "string") return reply.text.replace(/\s+/g, " ").trim();
	const code = String(reply.code);
	if (code === "no-speech") return "";
	if (code === "busy") return undefined;
	throw new NoDictation(FAILURES[code] ?? "failed");
}

function actionsOf(line: string): readonly string[] | undefined {
	try {
		const { actions, trace } = JSON.parse(line) as { actions?: unknown; trace?: unknown };
		if (Array.isArray(trace) && trace.length > 0) return undefined;
		const [first] = Array.isArray(actions) ? (actions as unknown[]) : [];
		return Array.isArray(first) && first.every((each) => typeof each === "string") ? first : undefined;
	} catch {
		return undefined;
	}
}

export type Model = { readonly id: string; readonly name: string; readonly languages: readonly string[] };

/** The speech models installed there. */
export async function modelsOf(env: Env, context: Context): Promise<Model[]> {
	let output = "";
	const ran = await env.exec(
		script(MODELS),
		{
			timeout: 20,
			onOutput: (text, _context, { stream }) => {
				if (stream === "stdout" && output.length < MOST_CHARS) output += text;
			},
		},
		context,
	);
	if (!ran.ok) throw new NoDictation("asleep");
	if (ran.value.exitCode === MISSING) throw new NoDictation("notInstalled");
	return installedOf(output);
}

export function installedOf(output: string): Model[] {
	try {
		const { models } = JSON.parse(output) as { models?: unknown };
		return (Array.isArray(models) ? models : []).flatMap((each: Record<string, unknown>) =>
			each.installed === true && typeof each.id === "string" && typeof each.name === "string"
				? [
						{
							id: each.id,
							name: each.name,
							languages: Array.isArray(each.languages) ? each.languages.map(String) : [],
						},
					]
				: [],
		);
	} catch {
		throw new NoDictation("failed");
	}
}
