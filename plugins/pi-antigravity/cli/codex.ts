// Codex (`codex exec`): its commands always run in its sandbox, which reads the machine and writes nothing, or only in
// the folder.
import type { Listed } from "../contract.ts";
import { CODEX } from "../harnesses.ts";
import { type Cli, eventOf, failed, type Reader, toolLine, type TurnEvent } from "./harness.ts";

type CodexEvent = {
	readonly type: string;
	readonly message: string;
	readonly error: { readonly message?: string };
	readonly usage: { readonly output_tokens?: number };
	readonly item: {
		readonly type?: string;
		readonly text?: string;
		readonly message?: string;
		readonly command?: string;
		readonly exit_code?: number | null;
		readonly status?: string;
		readonly changes?: readonly { readonly path?: string }[];
		readonly server?: string;
		readonly tool?: string;
		readonly query?: string;
	};
};

/** Items that are no work: words, plans, notices. */
const WORDS = new Set(["agent_message", "reasoning", "todo_list", "error"]);

/** What Codex reads by default is the machine's, so a chat's window is kept to what a handoff can fill. */
const MOST = 272_000;

export function parseCodexModels(stdout: string): readonly Listed[] {
	const start = stdout.indexOf("{");
	const { models } = JSON.parse(stdout.slice(Math.max(start, 0))) as {
		readonly models?: readonly {
			readonly slug?: string;
			readonly display_name?: string;
			readonly visibility?: string;
			readonly context_window?: number | null;
		}[];
	};
	return (models ?? []).flatMap(({ slug, display_name, visibility, context_window }) =>
		slug === undefined || visibility !== "list"
			? []
			: [
					{
						id: slug,
						name: display_name || slug,
						...(context_window ? { contextWindow: Math.min(context_window, MOST) } : {}),
					},
				],
	);
}

function reader(emit: (event: TurnEvent) => void): Reader {
	let spoke = false;
	let worked = false;
	let error: string | undefined;
	let output: number | undefined;
	return {
		get worked() {
			return worked;
		},
		session: undefined,
		line(line) {
			const event = eventOf<CodexEvent>(line);
			if (event === undefined) return;
			if (event.type === "turn.completed") output = event.usage?.output_tokens ?? 0;
			if (event.type === "turn.failed") error = event.error?.message ?? "the turn failed";
			if (event.type === "error") error ??= event.message;
			const item = event.item;
			if (item?.type === undefined) return;
			if (!WORDS.has(item.type)) worked = true;
			if (event.type !== "item.completed") return;
			const bad = item.status === "failed" || item.status === "declined" || (item.exit_code ?? 0) !== 0;
			switch (item.type) {
				case "agent_message":
					if (!item.text) return;
					emit({ kind: "text", text: spoke ? `\n\n${item.text}` : item.text });
					spoke = true;
					return;
				case "command_execution":
					return emit(toolLine("shell", item.command, bad));
				case "file_change":
					return emit(toolLine("edit", (item.changes ?? []).map(({ path }) => path).join(", "), bad));
				case "reasoning":
				case "todo_list":
				case "error":
					return;
				default:
					return emit(toolLine(item.tool ?? item.type, item.query ?? "", bad));
			}
		},
		end(stderr) {
			// Its own notices are also `error` events: a turn that completed is one that went well.
			if (output === undefined) throw failed(CODEX, error, stderr);
			if (!spoke) throw failed(CODEX, error, "it ended without an answer");
			return { output };
		},
	};
}

export const codex: Cli = {
	facts: CODEX,
	ask: `
help=$(clean "$bin" exec --help 2>/dev/null)
for f in --ignore-user-config --ignore-rules --ephemeral; do
	case "$help" in *"$f"*) ;; *) echo "@old it has no $f: update it"; exit 0 ;; esac
done
if clean "$bin" login status >/dev/null 2>&1; then echo "@signed yes"; else echo "@signed no"; exit 0; fi
[ "$1" = models ] || exit 0
echo "@models"; clean "$bin" debug models
`,
	models: parseCodexModels,
	launch({ model, allowed, cwd }) {
		if (allowed !== undefined && !allowed.read)
			throw new Error("Codex always reads files, and this session's agent may not: allow Read, or choose another harness.");
		// It has no level that edits without commands: with either missing, it only reads.
		const sandbox = allowed?.write && allowed.run ? "workspace-write" : "read-only";
		const off = ["multi_agent", "image_generation", ...(allowed === undefined ? ["shell_tool", "unified_exec", "view_image"] : [])];
		return {
			env: {},
			args: [
				"exec", "--json", "--ephemeral", "--ignore-user-config", "--ignore-rules",
				"--disable", "hooks", "--disable", "plugins", "--disable", "apps", "--disable", "memories",
				"--skip-git-repo-check", "-s", sandbox,
				"-c", 'approval_policy="never"', "-c", 'web_search="disabled"',
				...off.flatMap((feature) => ["-c", `features.${feature}=false`]),
				"-m", model, "-C", cwd, "-",
			],
		};
	},
	input: (prompt) => prompt,
	reader,
};
