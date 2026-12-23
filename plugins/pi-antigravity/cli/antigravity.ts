// Antigravity (`agy`): commands run only in its own sandbox (writes inside the folder, no network).
import type { Listed } from "../contract.ts";
import { ANTIGRAVITY } from "../harnesses.ts";
import { type Cli, eventOf, failed, type Reader, toolLine, type TurnEvent } from "./harness.ts";

type AgyEvent = {
	readonly event: string;
	readonly conversation_id: string;
	readonly init: { readonly conversation_id?: string };
	readonly step_update: {
		readonly conversation_id?: string;
		readonly state?: string;
		readonly step_type?: string;
		readonly text_delta?: string;
		readonly tool_name?: string;
		readonly tool_info?: { readonly parameters?: Readonly<Record<string, unknown>> };
	};
	readonly result: {
		readonly conversation_id?: string;
		readonly status?: string;
		readonly response?: string;
		readonly error?: string;
		readonly usage?: { readonly output_tokens?: number };
		readonly denied_actions?: readonly { readonly display_name?: string; readonly action?: string }[];
	};
};

/** `agy models`: an id, a tab and a name on each line. */
export function parseAgyModels(stdout: string): readonly Listed[] {
	const models = new Map<string, string>();
	for (const line of stdout.split(/\r?\n/)) {
		if (line.trim() === "") continue;
		const [id = "", name = "", ...rest] = line.trim().split("\t");
		if (!/^[a-z0-9][a-z0-9._-]*$/i.test(id) || name.trim() === "" || rest.length > 0)
			throw new Error("`agy models` answered something other than a model list");
		models.set(id, name.trim());
	}
	return [...models].map(([id, name]) => ({ id, name }));
}

function reader(emit: (event: TurnEvent) => void): Reader {
	let spoke = false;
	let worked = false;
	let session: string | undefined;
	let result: AgyEvent["result"] | undefined;
	return {
		get worked() {
			return worked;
		},
		get session() {
			return session;
		},
		line(line) {
			const event = eventOf<AgyEvent>(line);
			if (event === undefined) return;
			session =
				event.step_update?.conversation_id ||
				event.result?.conversation_id ||
				event.init?.conversation_id ||
				event.conversation_id ||
				session;
			if (event.event === "result") result = event.result;
			const step = event.step_update;
			if (step === undefined) return;
			if (step.text_delta) {
				spoke = true;
				emit({ kind: "text", text: step.text_delta });
			}
			if (step.step_type === "tool") {
				worked = true;
				if (step.state === "DONE" || step.state === "ERROR")
					emit(toolLine(step.tool_name ?? "tool", step.tool_info?.parameters, step.state === "ERROR"));
			}
		},
		end(stderr) {
			if (result?.status !== "SUCCESS") throw failed(ANTIGRAVITY, result?.error, stderr);
			if (!spoke && result.response) emit({ kind: "text", text: result.response });
			else if (!spoke) {
				const denied = (result.denied_actions ?? []).map((each) => each.display_name ?? each.action).join(", ");
				if (denied === "") throw failed(ANTIGRAVITY, "it ended without an answer");
				emit({
					kind: "text",
					text: `Antigravity stopped without an answer: it needed a permission it doesn't have here (${denied}).`,
				});
			}
			return { output: result.usage?.output_tokens ?? 0 };
		},
	};
}

export const antigravity: Cli = {
	facts: ANTIGRAVITY,
	ask: `
if clean "$bin" login --status >/dev/null 2>&1; then echo "@signed yes"; else echo "@signed no"; exit 0; fi
[ "$1" = models ] || exit 0
echo "@models"; clean "$bin" --no-server models
`,
	models: parseAgyModels,
	launch({ model, allowed }) {
		const { read, write, run } = allowed ?? { read: false, write: false, run: false };
		const deny = [
			...(read ? [] : ["read_file(*)", "read_url(*)", "execute_url(*)", "download_url(*)"]),
			...(write ? [] : ["write_file(*)"]),
			...(run ? [] : ["command(*)"]),
			// Never the person's own MCP servers, nor a command outside the sandbox.
			"mcp(*)",
			"unsandboxed(*)",
		];
		const settings = {
			toolPermission: "proceed-in-sandbox",
			enableTerminalSandbox: true,
			allowNonWorkspaceAccess: false,
			useG1Credits: false,
			permissions: { deny },
		};
		return {
			env: {},
			args: [
				"--input-format", "stream-json", "--output-format", "stream-json",
				"--model", model, "--mode", write ? "accept-edits" : "plan",
				"--sandbox", "--no-server", "--disable-slash-commands", "--settings", JSON.stringify(settings),
			],
		};
	},
	input: (prompt) => `${JSON.stringify({ event: "user", message: { content: prompt } })}\n`,
	reader,
	forget: (session) => ({ env: {}, args: ["conversations", "clean", "--yes", session] }),
};
