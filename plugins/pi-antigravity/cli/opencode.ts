// OpenCode (`opencode run`), 1.x and 2.x: they differ in their permission rules, tool names and flags. The turn's rules
// are an agent of its own, `pi-turn`, that no configuration of the person or the project names.
import type { Listed } from "../contract.ts";
import { OPENCODE } from "../harnesses.ts";
import { type Allowed, type Cli, eventOf, failed, majorOf, type Reader, toolLine, type TurnEvent } from "./harness.ts";
import type { Launch } from "./launch.ts";
import { OPENCODE_LAUNCH, PLUGINS } from "./opencode-launch.ts";

type OpenCodeEvent = {
	readonly type: string;
	readonly sessionID: string;
	readonly part: {
		readonly text?: string;
		readonly tool?: string;
		readonly reason?: string;
		readonly tokens?: { readonly output?: number };
		readonly state?: { readonly status?: string; readonly input?: unknown };
	};
	readonly error: { readonly name?: string; readonly message?: string; readonly data?: { readonly message?: string } };
};

const AGENT = "pi-turn";

/** The variables every start has: nothing of the project's or of other tools' configuration, no update. */
const OWN = {
	OPENCODE_DISABLE_PROJECT_CONFIG: "1",
	OPENCODE_DISABLE_CLAUDE_CODE: "1",
	OPENCODE_DISABLE_EXTERNAL_SKILLS: "1",
	OPENCODE_DISABLE_AUTOUPDATE: "1",
	OPENCODE_PURE: "1",
};

function launched(folder: string, variables: Readonly<Record<string, string>>, plain: boolean, args: readonly string[]): Launch {
	return {
		env: { BUN_BE_BUN: "1", PI_HARNESS_ARGS: JSON.stringify([folder, { ...OWN, ...variables }, plain, ...args]) },
		args: ["-e", OPENCODE_LAUNCH],
	};
}

/** The rules of 1.x: a tool named here may run, any other doesn't exist. */
export function rulesV1(allowed: Allowed | undefined): Readonly<Record<string, "allow" | "deny">> {
	return {
		"*": "deny",
		...(allowed?.read ? { read: "allow", glob: "allow", grep: "allow" } : {}),
		...(allowed?.write ? { edit: "allow" } : {}),
		...(allowed?.run ? { bash: "allow" } : {}),
		external_directory: "deny",
	} as const;
}

type Rule = { readonly action: string; readonly resource: string; readonly effect: "allow" | "deny" };

/** The rules of 2.x: the last that matches wins. */
export function rulesV2(allowed: Allowed | undefined): readonly Rule[] {
	const actions = [
		...(allowed?.read ? ["read", "glob", "grep"] : []),
		...(allowed?.write ? ["edit"] : []),
		...(allowed?.run ? ["shell"] : []),
	];
	const rule = (action: string, effect: Rule["effect"]): Rule => ({ action, resource: "*", effect });
	return [rule("*", "deny"), ...actions.map((action) => rule(action, "allow")), rule("external_directory", "deny"), rule("opencode_worktree_remove", "deny")];
}

function reader(emit: (event: TurnEvent) => void): Reader {
	let spoke = false;
	let worked = false;
	let done = false;
	let error: string | undefined;
	let session: string | undefined;
	let output = 0;
	return {
		get worked() {
			return worked;
		},
		get session() {
			return session;
		},
		line(line) {
			const event = eventOf<OpenCodeEvent>(line);
			if (event === undefined) return;
			session = event.sessionID || session;
			const part = event.part;
			switch (event.type) {
				case "text":
					if (!part?.text) return;
					emit({ kind: "text", text: spoke ? `\n\n${part.text}` : part.text });
					spoke = true;
					return;
				case "tool_use":
					worked = true;
					return emit(toolLine(part?.tool ?? "tool", part?.state?.input, part?.state?.status === "error"));
				case "step_finish":
					output += part?.tokens?.output ?? 0;
					// Its calls ran, whether or not each was told.
					if (part?.reason === "tool-calls") worked = true;
					done = part?.reason !== "tool-calls";
					return;
				case "error":
					error ??= event.error?.data?.message ?? event.error?.message ?? event.error?.name ?? "an error";
			}
		},
		end(stderr, code) {
			if (code === PLUGINS)
				throw new Error(
					"This project has OpenCode plugins, which OpenCode 1.x would run whatever the session allows: update OpenCode to 2.x on that machine.",
				);
			if (error !== undefined || code !== 0 || !done) throw failed(OPENCODE, error, stderr);
			if (!spoke) throw failed(OPENCODE, "it ended without an answer");
			return { output };
		},
	};
}

const asked = (args: readonly string[]) => JSON.stringify(["", OWN, false, ...args]);

export const opencode: Cli = {
	facts: OPENCODE,
	// It has free models without an account: signed in is having any model.
	ask: `
case "$(clean "$bin" --version 2>/dev/null)" in
	1.*|v1.*|*" 1."*|*" v1."*) list=$3 ;;
	*) list=$4 ;;
esac
[ "$1" = models ] || { echo "@signed yes"; exit 0; }
all=$(clean BUN_BE_BUN=1 PI_HARNESS_ARGS="$list" "$bin" -e "$2") || exit 1
if [ -z "$all" ]; then echo "@signed no"; exit 0; fi
echo "@signed yes"; echo "@models"; echo "$all"
`,
	askArgs: [OPENCODE_LAUNCH, asked(["models", "--pure"]), asked(["models", "--standalone"])],
	models: (listed): readonly Listed[] =>
		listed.split(/\r?\n/).flatMap((line) => {
			const id = line.trim();
			return /^[^\s/]+\/\S+$/.test(id) ? [{ id, name: id.slice(id.indexOf("/") + 1) }] : [];
		}),
	launch({ model, allowed, temp, version }) {
		const major = majorOf(version);
		if (major === 1) {
			const permission = rulesV1(allowed);
			const content = { permission, agent: { [AGENT]: { mode: "primary", description: "A turn of Pi's", permission } } };
			return launched(
				temp,
				{
					OPENCODE_CONFIG_CONTENT: JSON.stringify({ ...content, share: "disabled" }),
					OPENCODE_PERMISSION: JSON.stringify(permission),
					// Nothing of the turn is kept; its sign-ins are in a file, not there.
					OPENCODE_DB: ":memory:",
				},
				true,
				["run", "--pure", "--format", "json", "--title", "Pi", "--agent", AGENT, "-m", model],
			);
		}
		if (major !== 2) throw new Error(`OpenCode ${version} is not one Pi knows how to limit: it runs 1.x and 2.x.`);
		const permissions = rulesV2(allowed);
		const content = { permissions, agents: { [AGENT]: { mode: "primary", description: "A turn of Pi's", permissions } } };
		return launched(temp, { OPENCODE_CONFIG_CONTENT: JSON.stringify(content) }, false, [
			"run", "--standalone", "--format", "json", "--archived", "--title", "Pi", "--agent", AGENT, "--model", model,
		]);
	},
	input: (prompt) => prompt,
	reader,
	// 2.x keeps its sign-ins and its sessions in one database: the session is deleted there.
	forget: (session, version) =>
		majorOf(version) === 2 ? launched("", {}, false, ["session", "delete", session, "--standalone"]) : undefined,
};
