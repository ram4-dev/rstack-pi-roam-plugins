// One turn of a harness's CLI on the session's machine: checked, started, read as it comes, ended and cleaned up.
import { type Context, withAbortSignal } from "@earendil-works/pi-roam/v1";
import type { ExecutionEnv } from "@earendil-works/pi-roam/v1/worker";
import type { MachineProcess, MachineProcessStarter } from "@earendil-works/pi-roam/v1/worker/environments";
import { type Answer, ask } from "./cli/ask.ts";
import type { Allowed, Cli, TurnEnd, TurnEvent } from "./cli/harness.ts";
import { commandOf } from "./cli/launch.ts";

/** Where a turn runs: the machine by id and name, the session's folder on it, and its environment there. */
export type Place = {
	readonly machine: string;
	readonly name: string;
	readonly folder: string;
	readonly env: ExecutionEnv;
	/** The session worker's own context: reaching another machine asks the server through it. */
	readonly context: Context;
};

export type Request = {
	readonly model: string;
	/** The prompt, given the folder the turn works in. */
	readonly prompt: string;
	/** `undefined`: a request without tools. */
	readonly allowed: Allowed | undefined;
};

/** A check serves the next turns for a minute. */
const SERVES_MS = 60_000;
const checks = new Map<string, { readonly at: number; readonly answer: Answer }>();

/** Why `cli` can't run on `place`, in words. */
export function unusable(cli: Cli, name: string, { status, detail }: Pick<Answer, "status" | "detail">): Error {
	const { facts } = cli;
	switch (status) {
		case "notInstalled":
			return new Error(`${facts.name} is not installed on ${name}.`);
		case "signedOut":
			return new Error(`${facts.name} is not signed in on ${name}: run \`${facts.signIn}\` there.`);
		default:
			return new Error(`${facts.name} can't be used on ${name}: ${detail}.`);
	}
}

const offline = (cli: Cli, name: string) =>
	new Error(`${name} can't be reached now, so ${cli.facts.name} can't work there.`);

/** Whether `cli` can run on `place` now; throws, in words, when not. */
async function check(cli: Cli, place: Place, context: Context): Promise<Answer> {
	const key = `${place.machine}\n${cli.facts.id}`;
	const kept = checks.get(key);
	if (kept !== undefined && Date.now() - kept.at < SERVES_MS) return kept.answer;
	const answer = await ask(cli, place.env, "check", context).catch((error: unknown) => {
		context.abortSignal?.throwIfAborted();
		throw Object.assign(offline(cli, place.name), { cause: error });
	});
	if (answer.status !== "ready") throw unusable(cli, place.name, answer);
	checks.set(key, { at: Date.now(), answer });
	return answer;
}

/** Forgets what was checked, for a test. */
export const forgetChecks = () => checks.clear();

/** Words a passing failure has: Pi asks again by itself for an error that reads like one (pi-ai's `utils/retry`). */
const PASSING =
	/\d{3}|time|connect|network|server|error|unavail|overload|busy|limit|retry|try again|stream|socket|fetch|terminat|upstream|provider|request|capacity|demand|quota|closed|reset|\bE[A-Z]{4,}/i;

/** The error of a turn that may have changed something: worded so that Pi never runs it again by itself. */
export function partway(name: string, why: string): Error {
	const said = why === "" || PASSING.test(why) ? "" : ` (${why.replace(/\.+$/, "")})`;
	return new Error(`${name} stopped partway, after using tools${said}. Check what it changed before asking again.`);
}

/** Runs `request` with `cli` on `place`, telling `emit` what comes. */
export async function runTurn(
	cli: Cli,
	place: Place,
	start: MachineProcessStarter["start"],
	request: Request,
	emit: (event: TurnEvent) => void,
	signal: AbortSignal | undefined,
): Promise<TurnEnd> {
	const context = signal === undefined ? place.context : withAbortSignal(signal, place.context);
	signal?.throwIfAborted();
	const { version } = await check(cli, place, context);
	const made = await place.env.createTempDir("pi-harness-", context);
	signal?.throwIfAborted();
	if (!made.ok) throw Object.assign(offline(cli, place.name), { cause: made.error });
	const temp = made.value;
	const reader = cli.reader(emit);
	try {
		const { allowed, model, prompt } = request;
		// The folder a request without tools sees is empty: the turn's own files, if it has any, are beside it.
		const cwd = allowed === undefined ? `${temp}/empty` : place.folder;
		if (allowed === undefined) {
			const empty = await place.env.createDir(cwd, undefined, context);
			if (!empty.ok) throw empty.error;
		}
		const launch = cli.launch({ model, allowed, cwd, temp: `${temp}/own`, version });
		const ended = await run(
			(options) => start(place.env, { argv: commandOf(cli.facts.program, cwd, launch), ...options }, context),
			cli.input(prompt),
			(line) => reader.line(line),
			signal,
		);
		signal?.throwIfAborted();
		if (ended.kind === "lost") {
			// What it was doing when the machine went is not known: with tools that change things, it may have used them.
			if (reader.worked || allowed?.write || allowed?.run) throw partway(cli.facts.name, `${place.name} went away`);
			throw offline(cli, place.name);
		}
		return reader.end(ended.stderr, ended.code);
	} catch (error) {
		signal?.throwIfAborted();
		checks.delete(`${place.machine}\n${cli.facts.id}`);
		if (reader.worked) {
			const why = error instanceof Error ? error.message : String(error);
			throw why.includes("stopped partway") ? error : partway(cli.facts.name, why);
		}
		// Signed out or gone since the last check: that says more than what the CLI made of it.
		await check(cli, place, context);
		throw error;
	} finally {
		void clean(cli, place, temp, reader.session, version);
	}
}

/** Removes what the turn left on the machine: its folder, and its session where the CLI keeps one. Best effort. */
async function clean(cli: Cli, place: Place, temp: string, session: string | undefined, version: string): Promise<void> {
	const forget = session === undefined ? undefined : cli.forget?.(session, version);
	await Promise.allSettled([
		place.env.remove(temp, { recursive: true, force: true }, place.context),
		forget === undefined
			? undefined
			: place.env.exec(commandOf(cli.facts.program, place.folder, forget), { timeout: 60 }, place.context),
	]);
}

type Ended = { readonly kind: "exited"; readonly code: number; readonly stderr: string } | { readonly kind: "lost" };

/** Runs one program to its end: `input` on its stdin, `line` for each line of its stdout, whole whatever its chunks. */
export async function run(
	start: (options: {
		readonly onStdout: (bytes: Uint8Array) => void;
		readonly onStderr: (bytes: Uint8Array) => void;
	}) => Promise<MachineProcess>,
	input: string,
	line: (line: string) => void,
	signal: AbortSignal | undefined,
): Promise<Ended> {
	const [out, err] = [new TextDecoder(), new TextDecoder()];
	let rest = "";
	let stderr = "";
	const read = (text: string) => {
		const lines = (rest + text).split("\n");
		rest = lines.pop() ?? "";
		for (const each of lines) line(each);
	};
	const program = await start({
		onStdout: (bytes) => read(out.decode(bytes, { stream: true })),
		onStderr: (bytes) => {
			stderr = (stderr + err.decode(bytes, { stream: true })).slice(-4_000);
		},
	});
	// Its whole process group, at once.
	const stop = () => program.close();
	signal?.addEventListener("abort", stop, { once: true });
	if (signal?.aborted) stop();
	try {
		program.write(input);
		program.closeStdin();
		const code = await program.exited;
		read(out.decode());
		if (rest !== "") line(rest);
		return { kind: "exited", code, stderr };
	} catch {
		return { kind: "lost" };
	} finally {
		signal?.removeEventListener("abort", stop);
	}
}
