// What a harness's CLI is to the turns and to the server: how to ask about it, how to run a turn, how to read one.
import type { Listed } from "../contract.ts";
import type { HarnessFacts } from "../harnesses.ts";
import type { Launch } from "./launch.ts";

/** What the session lets its agent do, from the tools the request offers. */
export type Allowed = { readonly read: boolean; readonly write: boolean; readonly run: boolean };

export type TurnEvent = { readonly kind: "text"; readonly text: string } | { readonly kind: "tool"; readonly line: string };
export type TurnEnd = { readonly output: number };

/** One request: `allowed` undefined for one without tools (a title, a summary), in an empty folder of its own. */
export type Turn = {
	readonly model: string;
	readonly allowed: Allowed | undefined;
	/** The folder it works in. */
	readonly cwd: string;
	/** An empty folder of this turn's, removed after it. */
	readonly temp: string;
	/** The CLI's version on the machine. */
	readonly version: string;
};

/** Reads a turn's lines as they come: `line` for each, `end` once the CLI exited. */
export type Reader = {
	/** Whether a tool ran, or may have started to. */
	readonly worked: boolean;
	/** What the CLI keeps of this turn, by its own id. */
	readonly session: string | undefined;
	line(line: string): void;
	/** The turn's end; throws, in words, when it didn't end well. */
	end(stderr: string, code: number): TurnEnd;
};

export type Cli = {
	readonly facts: HarnessFacts;
	/**
	 * The shell part that asks about it, `$bin` found and `clean` running it as a turn does: it prints `@signed yes` or
	 * `@signed no`, or `@old <why>`; with `$1` = `models`, then `@models` and what lists them.
	 */
	readonly ask: string;
	/** Arguments of `ask` after `models` or `check`. */
	readonly askArgs?: readonly string[];
	models(listed: string): readonly Listed[];
	/** How a turn starts; throws, in words, when the session's tools allow none. */
	launch(turn: Turn): Launch;
	/** What it reads on stdin. */
	input(prompt: string): string;
	reader(emit: (event: TurnEvent) => void): Reader;
	/** What removes `session` from the CLI's own list, where it can't be told to keep none. */
	forget?(session: string, version: string): Launch | undefined;
};

/** A tool's line in the chat: its name and the first thing it was given. */
export function toolLine(name: string, input: unknown, failed: boolean): TurnEvent {
	const what =
		typeof input === "string"
			? input
			: Object.values((input ?? {}) as Record<string, unknown>).find((value) => typeof value === "string");
	const shown = typeof what === "string" ? ` ${what.replace(/\s+/g, " ").replaceAll("`", "'").slice(0, 300)}` : "";
	return { kind: "tool", line: `\`${name}${shown}\`${failed ? " (failed or not allowed)" : ""}` };
}

/** A line's JSON object; `undefined` for anything else (a notice). */
export function eventOf<T extends object>(line: string): Partial<T> | undefined {
	if (line.trim() === "") return undefined;
	try {
		const event: unknown = JSON.parse(line);
		return typeof event === "object" && event !== null ? (event as Partial<T>) : undefined;
	} catch {
		return undefined;
	}
}

/** Why a turn failed, for people: what the CLI said, short. */
export function failed(facts: HarnessFacts, ...why: readonly (string | undefined)[]): Error {
	const said = why.map((each) => each?.trim()).find(Boolean) ?? "it ended without a result";
	return new Error(`${facts.name} did not finish the turn: ${said.slice(0, 600)}`);
}

/** The major version in what `--version` prints ("opencode v2.6.6", "1.19.6"). */
export function majorOf(version: string): number {
	return Number(/(\d+)\.\d+/.exec(version)?.[1] ?? Number.NaN);
}
