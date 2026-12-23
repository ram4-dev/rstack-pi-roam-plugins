// Claude Code (`claude -p`): only the tools the session offers exist in it, and what would ask a person is denied.
import type { Listed } from "../contract.ts";
import { CLAUDE } from "../harnesses.ts";
import { type Cli, eventOf, failed, type Reader, toolLine, type TurnEvent } from "./harness.ts";

type Part = {
	readonly type?: string;
	readonly text?: string;
	readonly id?: string;
	readonly name?: string;
	readonly input?: unknown;
	readonly tool_use_id?: string;
	readonly is_error?: boolean;
};
type ClaudeEvent = {
	readonly type: string;
	readonly subtype: string;
	readonly session_id: string;
	/** On an assistant's line that is the CLI's own words about a failure, not the model's. */
	readonly error: string;
	readonly parent_tool_use_id: string | null;
	readonly message: { readonly content?: readonly Part[] | string };
	readonly is_error: boolean;
	readonly result: string;
	readonly errors: readonly string[];
	readonly usage: { readonly output_tokens?: number };
};

const NAMES: Readonly<Record<string, string>> = { opus: "Opus", sonnet: "Sonnet", haiku: "Haiku", fable: "Fable" };

function reader(emit: (event: TurnEvent) => void): Reader {
	let spoke = false;
	let worked = false;
	let result: Partial<ClaudeEvent> | undefined;
	const calls = new Map<string, Part>();
	return {
		get worked() {
			return worked;
		},
		session: undefined,
		line(line) {
			const event = eventOf<ClaudeEvent>(line);
			if (event === undefined) return;
			if (event.type === "result") result = event;
			const content = event.message?.content;
			if (!Array.isArray(content)) return;
			for (const part of content as readonly Part[]) {
				if (event.type === "assistant" && part.type === "tool_use") {
					worked = true;
					if (part.id !== undefined) calls.set(part.id, part);
				}
				// A subagent's words are its own: the answer is the main agent's.
				if (event.type === "assistant" && part.type === "text" && part.text && !event.error && !event.parent_tool_use_id) {
					spoke = true;
					emit({ kind: "text", text: part.text });
				}
				if (event.type === "user" && part.type === "tool_result") {
					const call = calls.get(part.tool_use_id ?? "");
					calls.delete(part.tool_use_id ?? "");
					emit(toolLine(call?.name ?? "tool", call?.input, part.is_error === true));
				}
			}
		},
		end(stderr) {
			if (result === undefined) throw failed(CLAUDE, stderr);
			if (result.is_error || result.subtype !== "success")
				throw failed(CLAUDE, result.result, result.errors?.join("; "), stderr, result.subtype);
			if (!spoke) {
				if (!result.result) throw failed(CLAUDE, "it ended without an answer");
				emit({ kind: "text", text: result.result });
			}
			return { output: result.usage?.output_tokens ?? 0 };
		},
	};
}

export const claude: Cli = {
	facts: CLAUDE,
	// Its status names the account: only whether it is signed in leaves the machine.
	ask: `
help=$(clean "$bin" --help 2>/dev/null)
for f in --restricted --permission-prompts --strict-mcp-config --no-session-persistence; do
	case "$help" in *"$f"*) ;; *) echo "@old it has no $f: update it with 'claude update'"; exit 0 ;; esac
done
case "$(clean "$bin" auth status --json 2>/dev/null | tr -d ' \\n')" in
	*'"loggedIn":true'*) echo "@signed yes" ;;
	*) echo "@signed no"; exit 0 ;;
esac
[ "$1" = models ] || exit 0
echo "@models"; printf 'opus\\nsonnet\\nhaiku\\n'
case "$help" in *"'fable'"*) echo fable ;; esac
`,
	// It lists no models: the aliases, each the newest of its family.
	models: (listed): readonly Listed[] =>
		listed
			.split(/\s+/)
			.filter((id) => Object.hasOwn(NAMES, id))
			.map((id) => ({ id, name: `Claude ${NAMES[id]}` })),
	launch({ model, allowed }) {
		const tools = [
			...(allowed?.read ? ["Read", "Grep", "Glob"] : []),
			...(allowed?.write ? ["Edit", "Write"] : []),
			// Bare Bash runs any command as the user, as the session's own bash does.
			...(allowed?.run ? ["Bash"] : []),
		].join(",");
		return {
			env: { DISABLE_AUTOUPDATER: "1" },
			args: [
				"-p", "--output-format", "stream-json", "--verbose", "--model", model,
				"--permission-mode", "dontAsk", "--permission-prompts", "none",
				"--restricted", "--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence",
				`--tools=${tools}`,
				...(tools === "" ? [] : [`--allowedTools=${tools}`]),
			],
		};
	},
	input: (prompt) => prompt,
	reader,
};
