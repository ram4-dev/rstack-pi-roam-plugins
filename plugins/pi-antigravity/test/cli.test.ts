// What each CLI is started with per permission level, and what its real output reads as.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CLIS } from "../cli/all.ts";
import { parseAgyModels } from "../cli/antigravity.ts";
import { read } from "../cli/ask.ts";
import { parseCodexModels } from "../cli/codex.ts";
import type { Allowed, Cli, TurnEvent } from "../cli/harness.ts";
import { PLUGINS } from "../cli/opencode-launch.ts";
import { rulesV1, rulesV2 } from "../cli/opencode.ts";
import type { HarnessId } from "../harnesses.ts";

const READ: Allowed = { read: true, write: false, run: false };
const EDIT: Allowed = { read: true, write: true, run: false };
const ALL: Allowed = { read: true, write: true, run: true };
const NOTHING: Allowed = { read: false, write: false, run: false };
const LEVELS = [undefined, NOTHING, READ, EDIT, ALL, { read: true, write: false, run: true }] as const;

const launch = (cli: Cli, allowed: Allowed | undefined, version = "2.6.6") =>
	cli.launch({ model: "m/x", allowed, cwd: "/work", temp: "/tmp/t/own", version });
const after = (args: readonly string[], flag: string) => args[args.indexOf(flag) + 1];

function play(id: HarnessId, lines: readonly string[]) {
	const events: TurnEvent[] = [];
	const reader = CLIS[id].reader((event) => events.push(event));
	for (const line of lines) reader.line(line);
	return { events, reader };
}
const captured = (name: string) =>
	readFileSync(new URL(`./captured/${name}.jsonl`, import.meta.url), "utf8").split("\n");

test("no level of any harness turns its limits off", () => {
	for (const cli of Object.values(CLIS))
		for (const version of ["1.19.6", "2.6.6"])
			for (const allowed of LEVELS) {
				if (cli === CLIS.codex && allowed?.read === false) continue;
				const said = JSON.stringify(launch(cli, allowed, version));
				assert.doesNotMatch(said, /bypassPermissions|danger|--auto\b|--yolo|skip-permissions|full-access/, cli.facts.id);
			}
});

test("Claude has exactly the session's tools, and nobody is asked", () => {
	const tools = (allowed: Allowed | undefined) => {
		const { args } = launch(CLIS["claude-code"], allowed);
		assert.equal(after(args, "--permission-mode"), "dontAsk");
		assert.equal(after(args, "--permission-prompts"), "none");
		for (const flag of ["--restricted", "--strict-mcp-config", "--no-session-persistence", "--disable-slash-commands"])
			assert.ok(args.includes(flag), flag);
		const [tools, allow] = ["--tools=", "--allowedTools="].map((flag) =>
			args.find((each) => each.startsWith(flag))?.slice(flag.length),
		);
		assert.equal(allow ?? "", tools);
		return tools;
	};
	assert.equal(tools(undefined), "");
	assert.equal(tools(NOTHING), "");
	assert.equal(tools(READ), "Read,Grep,Glob");
	assert.equal(tools(EDIT), "Read,Grep,Glob,Edit,Write");
	assert.equal(tools(ALL), "Read,Grep,Glob,Edit,Write,Bash");
	assert.equal(tools({ read: false, write: false, run: true }), "Bash");
});

test("Codex writes only with both edits and commands, and is refused without reading", () => {
	const sandbox = (allowed: Allowed | undefined) => {
		const { args } = launch(CLIS.codex, allowed);
		for (const flag of ["--ephemeral", "--ignore-user-config", "--ignore-rules", "--skip-git-repo-check"])
			assert.ok(args.includes(flag), flag);
		assert.ok(args.includes('approval_policy="never"'));
		assert.equal(after(args, "-C"), "/work");
		assert.equal(args.at(-1), "-");
		return after(args, "-s");
	};
	assert.equal(sandbox(READ), "read-only");
	assert.equal(sandbox(EDIT), "read-only");
	assert.equal(sandbox({ read: true, write: false, run: true }), "read-only");
	assert.equal(sandbox(ALL), "workspace-write");
	assert.equal(sandbox(undefined), "read-only");
	assert.ok(launch(CLIS.codex, undefined).args.includes("features.shell_tool=false"));
	assert.ok(!launch(CLIS.codex, ALL).args.includes("features.shell_tool=false"));
	assert.throws(() => launch(CLIS.codex, { read: false, write: true, run: true }), /Codex always reads files/);
});

test("OpenCode's rules deny all but the session's tools, in both versions", () => {
	assert.deepEqual(rulesV1(undefined), { "*": "deny", external_directory: "deny" });
	assert.deepEqual(rulesV1(EDIT), {
		"*": "deny", read: "allow", glob: "allow", grep: "allow", edit: "allow", external_directory: "deny",
	});
	assert.equal(rulesV1(ALL).bash, "allow");
	assert.equal(rulesV1(EDIT).bash, undefined);
	const allows = (allowed: Allowed | undefined) =>
		rulesV2(allowed).flatMap(({ action, effect }) => (effect === "allow" ? [action] : []));
	assert.deepEqual(rulesV2(READ)[0], { action: "*", resource: "*", effect: "deny" });
	assert.deepEqual(rulesV2(ALL).at(-2), { action: "external_directory", resource: "*", effect: "deny" });
	assert.deepEqual(allows(undefined), []);
	assert.deepEqual(allows(READ), ["read", "glob", "grep"]);
	assert.deepEqual(allows(EDIT), ["read", "glob", "grep", "edit"]);
	assert.deepEqual(allows(ALL), ["read", "glob", "grep", "edit", "shell"]);
});

test("OpenCode 1.x and 2.x start each their way, as an agent of the turn's own", () => {
	const parts = (version: string) => {
		const { env, args } = launch(CLIS.opencode, READ, version);
		assert.equal(args[0], "-e");
		assert.equal(env.BUN_BE_BUN, "1");
		const [folder, variables, plain, ...run] = JSON.parse(env.PI_HARNESS_ARGS!);
		assert.equal(folder, "/tmp/t/own");
		assert.equal(after(run, "--agent"), "pi-turn");
		return { variables, plain, run, config: JSON.parse(variables.OPENCODE_CONFIG_CONTENT) };
	};
	const one = parts("1.19.6");
	assert.deepEqual(one.config.agent["pi-turn"].permission, rulesV1(READ));
	assert.deepEqual(JSON.parse(one.variables.OPENCODE_PERMISSION), rulesV1(READ));
	assert.equal(one.variables.OPENCODE_DB, ":memory:");
	assert.equal(one.plain, true);
	assert.ok(one.run.includes("--pure") && !one.run.includes("--standalone"));
	const two = parts("opencode v2.6.6");
	assert.deepEqual(two.config.agents["pi-turn"].permissions, rulesV2(READ));
	assert.equal(two.variables.OPENCODE_DB, undefined);
	assert.ok(two.run.includes("--standalone") && two.run.includes("--archived") && !two.run.includes("--pure"));
	assert.throws(() => launch(CLIS.opencode, READ, "3.0.0"), /1\.x and 2\.x/);
	assert.equal(CLIS.opencode.forget!("ses_1", "1.19.6"), undefined);
	assert.match(CLIS.opencode.forget!("ses_1", "v2.6.6")!.env.PI_HARNESS_ARGS!, /"session","delete","ses_1","--standalone"/);
});

test("Antigravity stays in its sandbox and never loads the person's MCP servers", () => {
	const deny = (allowed: Allowed | undefined) => {
		const { args } = launch(CLIS.antigravity, allowed);
		assert.ok(args.includes("--sandbox"));
		return JSON.parse(after(args, "--settings")!).permissions.deny as string[];
	};
	assert.deepEqual(deny(ALL), ["mcp(*)", "unsandboxed(*)"]);
	assert.ok(deny(EDIT).includes("command(*)") && !deny(EDIT).includes("write_file(*)"));
	for (const rule of ["read_file(*)", "write_file(*)", "command(*)", "mcp(*)"]) assert.ok(deny(undefined).includes(rule));
});

test("reads a real turn of Claude, Codex and both OpenCodes", () => {
	const turns = [
		["claude-code", "claude-2.1.334", 78, "`Read /tmp/tmp.FPmOgnrxNL/w/hello.txt`"],
		["codex", "codex-0.174.0", 41, "`shell /bin/bash -lc 'cat hello.txt'`"],
		["opencode", "opencode-1.19.6", 83, "`read /private/var/folders/kb/2f1cqkld6tq7023h23hnk1z00000gn/T/tmp.dCgcN6xvKe/hello.txt`"],
		["opencode", "opencode-2.6.6", 54, "`read /tmp/tmp.kbXcGzv7oh/hello.txt`"],
	] as const;
	for (const [id, name, output, tool] of turns) {
		const { events, reader } = play(id, captured(name));
		assert.deepEqual(events, [{ kind: "tool", line: tool }, { kind: "text", text: "mango" }], name);
		assert.equal(reader.worked, true);
		assert.deepEqual(reader.end("", 0), { output });
	}
	assert.equal(play("opencode", captured("opencode-2.6.6")).reader.session, "ses_d5cebcbcdffevuORLk5pfgM2gH");
});

test("reads Antigravity's documented steps, and its real answer when signed out", () => {
	const { events, reader } = play("antigravity", [
		'{"event":"step_update","step_update":{"conversation_id":"c1","step_index":4,"state":"DONE","step_type":"tool","tool_name":"run_command","tool_info":{"parameters":{"CommandLine":"ls"}}}}',
		'{"event":"step_update","step_update":{"state":"DONE","step_type":"agent_response","text_delta":"ok"}}',
		'{"event":"result","result":{"status":"SUCCESS","response":"ok","usage":{"output_tokens":3}}}',
	]);
	assert.deepEqual(events, [{ kind: "tool", line: "`run_command ls`" }, { kind: "text", text: "ok" }]);
	assert.equal(reader.session, "c1");
	assert.deepEqual(reader.end("", 0), { output: 3 });
	const out = play("antigravity", captured("agy-1.6.3-signed-out")).reader;
	assert.equal(out.worked, false);
	assert.throws(() => out.end("", 1), /Antigravity did not finish the turn: authentication failed/);
});

test("a turn that ends without its end is a failure, in the CLI's words", () => {
	for (const id of Object.keys(CLIS) as HarnessId[]) assert.throws(() => play(id, []).reader.end("boom", 1), /boom/);
	const claude = play("claude-code", [
		'{"type":"assistant","error":"authentication_failed","message":{"model":"<synthetic>","content":[{"type":"text","text":"Not logged in · Please run /login"}]}}',
		'{"type":"result","subtype":"success","is_error":true,"result":"Not logged in · Please run /login"}',
	]);
	assert.deepEqual(claude.events, []);
	assert.throws(() => claude.reader.end("", 1), /Not logged in/);
	const codex = play("codex", ['{"type":"turn.started"}', '{"type":"turn.failed","error":{"message":"usage limit"}}']);
	assert.throws(() => codex.reader.end("", 1), /usage limit/);
	const started = play("codex", ['{"type":"item.started","item":{"type":"command_execution","command":"rm x"}}']);
	assert.equal(started.reader.worked, true);
	const gone = play("opencode", [
		'{"type":"error","timestamp":1,"sessionID":"ses_1","error":{"type":"provider.no-route","message":"Model unavailable: opencode/nope"}}',
	]);
	assert.throws(() => gone.reader.end("", 1), /Model unavailable: opencode\/nope/);
	assert.throws(() => play("opencode", []).reader.end("", PLUGINS), /plugins/);
	// A step that only called tools is no end, even with exit 0.
	assert.throws(() => play("opencode", captured("opencode-2.6.6").slice(0, 3)).reader.end("", 0), /did not finish/);
	const denied = play("opencode", [
		'{"type":"tool_use","part":{"tool":"shell","state":{"status":"error","input":{"command":"date"}}}}',
	]);
	assert.deepEqual(denied.events, [{ kind: "tool", line: "`shell date` (failed or not allowed)" }]);
});

test("reads what a machine says of a harness", () => {
	const said = (id: HarnessId, out: string, code = 0, err = "") => read(CLIS[id], out, err, code, "models");
	assert.equal(said("codex", "", 127, "pi-harness: missing\n").status, "notInstalled");
	assert.deepEqual(said("codex", "@version codex-cli 0.180.0\n@signed no\n"), {
		status: "signedOut", detail: "", version: "codex-cli 0.180.0", models: [],
	});
	const claude = said("claude-code", "@version 2.1.357 (Claude Code)\n@signed yes\n@models\nopus\nsonnet\nhaiku\nfable\n");
	assert.deepEqual(claude.models.map(({ id }) => id), ["opus", "sonnet", "haiku", "fable"]);
	const old = said("claude-code", "@version 1.0.0\n@old it has no --restricted: update it\n");
	assert.deepEqual([old.status, old.detail], ["failed", "it has no --restricted: update it"]);
	const open = said("opencode", "@version opencode v2.6.6\n@signed yes\n@models\nopencode/big-pickle\nnan/deepseek/x\nnoise here\n");
	assert.deepEqual(open.models, [{ id: "opencode/big-pickle", name: "big-pickle" }, { id: "nan/deepseek/x", name: "deepseek/x" }]);
	assert.equal(said("antigravity", "@version 1.6.2\n@signed yes\n@models\nPlease log in\n").status, "failed");
	assert.equal(said("codex", "").status, "failed");
	assert.deepEqual(parseAgyModels("a-1\tA (Low)\n"), [{ id: "a-1", name: "A (Low)" }]);
	assert.deepEqual(
		parseCodexModels(
			'{"models":[{"slug":"gpt-6-luna","display_name":"GPT-6-Luna","visibility":"list","context_window":272000},{"slug":"gpt-6.2-sol","visibility":"list","context_window":500000},{"slug":"auto","visibility":"hide"}]}',
		),
		[
			{ id: "gpt-6-luna", name: "GPT-6-Luna", contextWindow: 272_000 },
			{ id: "gpt-6.2-sol", name: "gpt-6.2-sol", contextWindow: 272_000 },
		],
	);
});
