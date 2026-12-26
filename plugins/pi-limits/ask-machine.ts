// The questions a harness's CLI answers on the machine it is signed in on: its own commands for whose account it is and
// for its limits, which call no model. Its credential never leaves that machine, and only those lines are read.
import type { Context } from "@earendil-works/pi-roam/v1";
import type { Account } from "./account.ts";
import { KINDS, type LimitWindow } from "./contract.ts";
import { claudeCodeAccount, claudeCodeUsage, codexAccount, codexUsage, NoLimits, READ_ID, WHO_ID } from "./read.ts";

/** What a machine runs commands with, as far as asking needs it. */
export type Runs = {
	exec(
		command: readonly string[],
		options: {
			readonly timeout: number;
			readonly onOutput: (text: string, context: Context, info: { readonly stream: "stdout" | "stderr" }) => void;
		},
		context: Context,
	): Promise<
		| { readonly ok: true; readonly value: { readonly exitCode: number } }
		| { readonly ok: false; readonly error: Error }
	>;
};

const SECONDS = 45;
const MOST_CHARS = 400_000;
const MISSING = 127;

/**
 * Finds the program where the Harnesses plugin does, and gives it none of the environment Pi runs in. The CLI works in
 * an empty folder: a project's own settings and hooks say nothing here.
 */
const PRELUDE = `
name=$1
h=\${HOME:-}; [ -n "$h" ] || h=$(cd ~ 2>/dev/null && pwd)
p="$h/.local/bin:$h/.opencode/bin:$h/.claude/local:$h/.bun/bin:$h/.volta/bin:$h/.asdf/shims:$h/.npm-global/bin"
p="$p:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
for d in "$h"/.nvm/versions/node/*/bin "$h"/.local/share/fnm/node-versions/*/installation/bin; do
	[ -d "$d" ] && p="$p:$d"
done
[ -z "\${PATH:-}" ] || p="$p:$PATH"
PATH=$p; export PATH
bin=$(command -v "$name" 2>/dev/null) || bin=
case "$bin" in /*) ;; *) exit ${MISSING} ;; esac
u=\${USER:-$(id -un)}
dir=$(mktemp -d) || exit 1
trap 'rm -rf "$dir"' EXIT
mkdir "$dir/work" && cd "$dir/work" || exit 1
clean() {
	env -i HOME="$h" PATH="$p" USER="$u" LOGNAME="$u" LANG="\${LANG:-C.UTF-8}" TMPDIR="\${TMPDIR:-/tmp}" TERM=dumb NO_COLOR=1 "$@"
}
`;

/** A CLI from before `auth status` has no `--json` for it: it refuses, and asks no model. */
const CLAUDE_WHO = `
clean "$bin" auth status --json </dev/null 2>/dev/null | tr -d '\\n'
echo
`;
const CLAUDE_LIMITS = `
clean "$bin" -p /usage --output-format stream-json --verbose --no-session-persistence --strict-mcp-config \\
	--setting-sources "" </dev/null 2>/dev/null | grep '"usage_report"'
`;

/** `codex app-server` answers while its input is open: it is held until all of `questions` were answered. */
const codexAsks = (questions: Readonly<Record<number, string>>) => `
{
	printf '%s\\n' '{"id":1,"method":"initialize","params":{"clientInfo":{"name":"pi-roam-limits","title":"Pi Roam Limits","version":"0.2.0"}}}'
	printf '%s\\n' '{"method":"initialized"}'
${Object.entries(questions)
	.map(([id, method]) => `	printf '%s\\n' '{"id":${id},"method":${method}}'`)
	.join("\n")}
	n=0
	while [ ! -e "$dir/done" ] && [ $n -lt 30 ]; do sleep 1; n=$((n + 1)); done
} | clean "$bin" app-server 2>/dev/null | {
	left=${Object.keys(questions).length}
	while [ $left -gt 0 ] && IFS= read -r line; do
		case "$line" in
			${Object.keys(questions)
				.map((id) => `*'"id":${id},'*|*'"id":${id}}'*`)
				.join("|")}) printf '%s\\n' "$line"; left=$((left - 1)) ;;
		esac
	done
	: > "$dir/done"
}
`;
const WHO = { [WHO_ID]: '"account/read","params":{}' };
const LIMITS = { [READ_ID]: '"account/rateLimits/read"' };

type Question = {
	readonly program: string;
	readonly who: string;
	/** Whose they are is asked again with them: someone may have signed in as another since. */
	readonly limits: string;
	readonly account: (output: string) => Account | undefined;
	readonly read: (output: string) => LimitWindow[];
};
const QUESTIONS: Readonly<Record<string, Question>> = {
	[KINDS.claudeCode]: {
		...{ program: "claude", who: CLAUDE_WHO, limits: `${CLAUDE_WHO}${CLAUDE_LIMITS}` },
		...{ account: claudeCodeAccount, read: claudeCodeUsage },
	},
	[KINDS.codex]: {
		...{ program: "codex", who: codexAsks(WHO), limits: codexAsks({ ...WHO, ...LIMITS }) },
		...{ account: codexAccount, read: codexUsage },
	},
};

/** Whether a machine can tell the limits of a provider of `kind`. */
export const machineTells = (kind: string): boolean => Object.hasOwn(QUESTIONS, kind);

/** Whose account a machine is signed in with; one signed in that can't say as whom: `noAccount`. */
export async function whoOnMachine(kind: string, env: Runs, context: Context): Promise<Account> {
	const { program, who, account } = QUESTIONS[kind]!;
	const found = account(await answerOf(program, who, env, context));
	if (found === undefined) throw new NoLimits("noAccount");
	return found;
}

/** A machine's limits, and whose they are as far as it says. */
export async function askMachine(
	kind: string,
	env: Runs,
	context: Context,
): Promise<{ readonly account: Account | undefined; readonly windows: LimitWindow[] }> {
	const { program, limits, account, read } = QUESTIONS[kind]!;
	const output = await answerOf(program, limits, env, context);
	return { account: account(output), windows: read(output) };
}

async function answerOf(program: string, body: string, env: Runs, context: Context): Promise<string> {
	let output = "";
	const ran = await env.exec(
		["/bin/sh", "-c", `${PRELUDE}${body}exit 0\n`, "pi-limits", program],
		{
			timeout: SECONDS,
			onOutput: (text, _context, { stream }) => {
				if (stream === "stdout" && output.length < MOST_CHARS) output += text;
			},
		},
		context,
	);
	if (!ran.ok) throw new NoLimits("offline");
	if (ran.value.exitCode === MISSING) throw new NoLimits("notInstalled");
	return output;
}
