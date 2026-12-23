// Asking a machine about one harness: installed, its version, signed in and, when asked, its models. The server asks
// for the picker, a session's worker before a turn.
import type { Context } from "@earendil-works/pi-roam/v1";
import type { Listed } from "../contract.ts";
import type { HarnessStatus } from "../harnesses.ts";
import type { Cli } from "./harness.ts";
import { askCommand, MISSING } from "./launch.ts";

/** What a machine runs commands with (its `ExecutionEnv`, as far as asking needs it). */
export type Runs = {
	exec(
		command: readonly string[],
		options: { readonly timeout: number; readonly onOutput: (text: string, context: Context, info: { readonly stream: "stdout" | "stderr" }) => void },
		context: Context,
	): Promise<{ readonly ok: true; readonly value: { readonly exitCode: number } } | { readonly ok: false; readonly error: Error }>;
};

export type Answer = {
	readonly status: Exclude<HarnessStatus, "offline">;
	/** What the CLI said, when it isn't ready. */
	readonly detail: string;
	readonly version: string;
	readonly models: readonly Listed[];
};

/** The first start of a CLI just installed, or on a busy machine, takes many seconds. */
const SECONDS = 30;

const answer = (status: Answer["status"], detail = "", version = "", models: readonly Listed[] = []): Answer => ({
	status,
	detail: detail.trim().slice(0, 300),
	version,
	models,
});

/** Asks through `env`; `offline` is the caller's to tell: this rejects when the machine doesn't run the command. */
export async function ask(cli: Cli, env: Runs, what: "check" | "models", context: Context): Promise<Answer> {
	let out = "";
	let err = "";
	const body = `echo "@version $(clean "$bin" --version 2>/dev/null | tail -n 1)"\n${cli.ask}`;
	const ran = await env.exec(
		askCommand(cli.facts.program, body, what, ...(cli.askArgs ?? [])),
		{
			timeout: SECONDS,
			onOutput: (text, _context, { stream }) => {
				if (stream === "stdout") out += text;
				else err = (err + text).slice(-2_000);
			},
		},
		context,
	);
	if (!ran.ok) {
		context.abortSignal?.throwIfAborted();
		if (/timeout|timed out/i.test(`${(ran.error as { code?: string }).code} ${ran.error.message}`))
			return answer("failed", `no answer in ${SECONDS} s`, versionIn(out));
		throw ran.error;
	}
	return read(cli, out, err, ran.value.exitCode, what);
}

const versionIn = (out: string) => /^@version (.*)$/m.exec(out)?.[1]?.trim() ?? "";

/** Reads what the script printed. */
export function read(cli: Cli, out: string, err: string, code: number, what: "check" | "models"): Answer {
	if (code === MISSING.code && err.includes(MISSING.text)) return answer("notInstalled");
	const version = versionIn(out);
	const old = /^@old (.*)$/m.exec(out)?.[1];
	if (old !== undefined) return answer("failed", old, version);
	if (/^@signed no$/m.test(out)) return answer("signedOut", "", version);
	if (!/^@signed yes$/m.test(out)) return answer("failed", err || "it didn't say whether it is signed in", version);
	if (what === "check") return answer("ready", "", version);
	try {
		const models = cli.models(out.split(/^@models$/m)[1]?.trim() ?? "");
		return models.length === 0 ? answer("failed", err || "it listed no models", version) : answer("ready", "", version, models);
	} catch (error) {
		return answer("failed", err || (error as Error).message, version);
	}
}
