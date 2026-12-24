// The questions a harness's CLI answers on the machine it is signed in on: its own command for its limits, which calls
// no model. Its credential never leaves that machine, and only the line with the limits is read.
import type { Context } from "@earendil-works/pi-roam/v1";
import { KINDS, type LimitWindow } from "./contract.ts";
import { claudeCodeUsage, codexUsage, NoLimits, READ_ID } from "./read.ts";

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

const CLAUDE = `
clean "$bin" -p /usage --output-format stream-json --verbose --no-session-persistence --strict-mcp-config \\
	--setting-sources "" </dev/null 2>/dev/null | grep '"usage_report"'
exit 0
`;

/** `codex app-server` answers while its input is open: it is held until the answer came. */
const CODEX = `
{
	printf '%s\\n' '{"id":1,"method":"initialize","params":{"clientInfo":{"name":"pi-roam-limits","title":"Pi Roam Limits","version":"0.1.0"}}}'
	printf '%s\\n' '{"method":"initialized"}'
	printf '%s\\n' '{"id":${READ_ID},"method":"account/rateLimits/read"}'
	n=0
	while [ ! -e "$dir/done" ] && [ $n -lt 30 ]; do sleep 1; n=$((n + 1)); done
} | clean "$bin" app-server 2>/dev/null | while IFS= read -r line; do
	case "$line" in *'"id":${READ_ID},'*|*'"id":${READ_ID}}'*) printf '%s\\n' "$line"; : > "$dir/done"; break ;; esac
done
exit 0
`;

type Question = { readonly program: string; readonly body: string; readonly read: (output: string) => LimitWindow[] };
const QUESTIONS: Readonly<Record<string, Question>> = {
	[KINDS.claudeCode]: { program: "claude", body: CLAUDE, read: claudeCodeUsage },
	[KINDS.codex]: { program: "codex", body: CODEX, read: codexUsage },
};

/** Whether a machine can tell the limits of a provider of `kind`. */
export const machineTells = (kind: string): boolean => Object.hasOwn(QUESTIONS, kind);

export async function askMachine(kind: string, env: Runs, context: Context): Promise<LimitWindow[]> {
	const { program, body, read } = QUESTIONS[kind]!;
	let output = "";
	const ran = await env.exec(
		["/bin/sh", "-c", `${PRELUDE}${body}`, "pi-limits", program],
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
	return read(output);
}
