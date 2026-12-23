// The harnesses beside Pi's own: what every facet and the page say about them. How each runs is in `cli/`.

/** A harness's id: its part of a kind's name, and what the picker browses by. */
export type HarnessId = "claude-code" | "codex" | "opencode" | "antigravity";

export type HarnessFacts = {
	readonly id: HarnessId;
	/** Its name, also its provider's: how the page tells its rows apart. */
	readonly name: string;
	/** The program's name, found on the machine's own paths (`cli/launch.ts`). */
	readonly program: string;
	/** What a person runs on the machine to sign in. */
	readonly signIn: string;
	/** What Pi takes a model to hold when the CLI doesn't say: Pi compacts the chat before a handoff grows past it. */
	readonly contextWindow: number;
};

export const CLAUDE: HarnessFacts = {
	id: "claude-code",
	name: "Claude Code",
	program: "claude",
	signIn: "claude auth login",
	contextWindow: 200_000,
};
export const CODEX: HarnessFacts = {
	id: "codex",
	name: "Codex",
	program: "codex",
	signIn: "codex login --device-auth",
	contextWindow: 200_000,
};
export const OPENCODE: HarnessFacts = {
	id: "opencode",
	name: "OpenCode",
	program: "opencode",
	signIn: "~/.opencode/bin/opencode auth login",
	contextWindow: 128_000,
};
export const ANTIGRAVITY: HarnessFacts = {
	id: "antigravity",
	name: "Antigravity",
	program: "agy",
	signIn: "agy login --no-browser",
	contextWindow: 200_000,
};

/** In the order the picker lists them, after Pi. */
export const HARNESSES: readonly HarnessFacts[] = [CLAUDE, CODEX, OPENCODE, ANTIGRAVITY];

/**
 * What a harness is on a machine: `ready`, or why not. `failed`: it answered something else (`detail` says what), an
 * old version among it.
 */
export const STATUSES = ["ready", "notInstalled", "signedOut", "offline", "failed"] as const;
export type HarnessStatus = (typeof STATUSES)[number];
