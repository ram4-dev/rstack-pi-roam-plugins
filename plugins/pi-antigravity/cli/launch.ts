// How a harness's CLI starts, the same on every machine: one POSIX script finds the program on the paths CLIs install
// to, and runs it with an environment of its own. Nothing of the starting process's environment passes, so on This
// device Pi's variables and keys never reach a CLI. The program replaces the shell, so closing it ends all it started.

/** The paths, most personal first, then where Node's version managers put `node`, then the machine's own PATH. */
const PRELUDE = `
name=$1; cwd=$2; shift 2
h=\${HOME:-}; [ -n "$h" ] || h=$(cd ~ 2>/dev/null && pwd)
p="$h/.local/bin:$h/.opencode/bin:$h/.claude/local:$h/.bun/bin:$h/.volta/bin:$h/.asdf/shims:$h/.npm-global/bin:$h/.local/share/pi-antigravity"
p="$p:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
for d in "$h"/.nvm/versions/node/*/bin "$h"/.local/share/fnm/node-versions/*/installation/bin; do
	[ -d "$d" ] && p="$p:$d"
done
[ -z "\${PATH:-}" ] || p="$p:$PATH"
PATH=$p; export PATH
u=\${USER:-$(id -un)}
s=\${SHELL:-}; case "$s" in */bash|*/zsh) ;; *) s=/bin/sh; [ -x /bin/bash ] && s=/bin/bash ;; esac
bin=$(command -v "$name" 2>/dev/null) || bin=
case "$bin" in /*) ;; *) echo "pi-harness: missing" >&2; exit 127 ;; esac
clean() {
	env -i HOME="$h" PATH="$p" USER="$u" LOGNAME="$u" SHELL="$s" LANG="\${LANG:-C.UTF-8}" TMPDIR="\${TMPDIR:-/tmp}" TERM=dumb NO_COLOR=1 "$@"
}
`;

/** Runs the program in `cwd`: what follows are variables (`K=V`), then `@bin`, then its arguments. */
const RUN = `${PRELUDE}
cd "$cwd" || { echo "pi-harness: no folder" >&2; exit 126; }
for a in "$@"; do
	shift
	if [ "$a" = "@bin" ]; then set -- "$@" "$bin"; else set -- "$@" "$a"; fi
done
exec env -i HOME="$h" PATH="$p" USER="$u" LOGNAME="$u" SHELL="$s" LANG="\${LANG:-C.UTF-8}" TMPDIR="\${TMPDIR:-/tmp}" TERM=dumb NO_COLOR=1 "$@"
`;

/** What the script writes to stderr, with its exit code, when the program isn't on the machine. */
export const MISSING = { code: 127, text: "pi-harness: missing" } as const;

/** One start of a CLI: variables of its own and its arguments. */
export type Launch = { readonly env: Readonly<Record<string, string>>; readonly args: readonly string[] };

/** The command that starts `program` in `cwd`, for a machine's `exec` or a process of its own. */
export function commandOf(program: string, cwd: string, { env, args }: Launch): string[] {
	const variables = Object.entries(env).map(([name, value]) => `${name}=${value}`);
	return ["/bin/sh", "-c", RUN, "pi-harness", program, cwd, ...variables, "@bin", ...args];
}

/** The command that asks about `program`: `body` runs with `$bin`, `$h` and `clean`, which runs a program as a turn would. */
export function askCommand(program: string, body: string, ...args: string[]): string[] {
	return ["/bin/sh", "-c", `${PRELUDE}\ncd "$h" || exit 126\n${body}`, "pi-harness", program, "", ...args];
}
