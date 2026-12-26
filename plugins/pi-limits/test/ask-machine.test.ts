// The scripts run for real, by the machine's own shell, against stand-ins of the CLIs.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { claudeAccount } from "../account.ts";
import { askMachine, type Runs, whoOnMachine } from "../ask-machine.ts";
import { KINDS, type Why } from "../contract.ts";
import { NoLimits } from "../read.ts";

let home: string;
const says = (why: Why) => (error: unknown) => error instanceof NoLimits && error.why === why;

const runs: Runs = {
	exec: ([program, ...args], { onOutput }, ctx) =>
		new Promise((done) => {
			const env = { HOME: home, PATH: "/usr/bin:/bin", TMPDIR: join(home, "tmp"), PI_SECRET: "never" };
			const child = spawn(program!, args, { env });
			child.stdout.on("data", (data) => onOutput(String(data), ctx, { stream: "stdout" }));
			child.stderr.on("data", (data) => onOutput(String(data), ctx, { stream: "stderr" }));
			child.on("close", (code) => done({ ok: true, value: { exitCode: code ?? 1 } }));
		}),
};
async function cli(name: string, script: string) {
	const file = join(home, ".local/bin", name);
	await writeFile(file, `#!/bin/sh\n${script}`);
	await chmod(file, 0o755);
}

before(async () => {
	home = await mkdtemp(join(tmpdir(), "limits-cli-"));
	await mkdir(join(home, ".local/bin"), { recursive: true });
	await mkdir(join(home, "tmp"));
});
after(() => rm(home, { recursive: true, force: true }));

it("one that isn't there", async () => {
	await assert.rejects(askMachine(KINDS.codex, runs, context), says("notInstalled"));
	await assert.rejects(whoOnMachine(KINDS.codex, runs, context), says("notInstalled"));
});

it("Claude Code is asked for its usage and nothing else, away from any project", async () => {
	const rows = '[{"kind":"session","group":"session","percent":12,"resets_at":null}]';
	await cli(
		"claude",
		`if [ "$1" = auth ]; then printf '{\\n  "loggedIn": true,\\n  "email": "a@b.c",\\n  "orgId": "org"\\n}\\n'; exit; fi
printf '%s\\n' "$*" "$PWD" "secret=$PI_SECRET" > "$HOME/asked"
echo '{"type":"system","subtype":"init"}'
echo '{"type":"assistant","usage_report":{"session":{},"rate_limits":{"limits":${rows}}}}'
echo '{"type":"result"}'`,
	);
	const account = claudeAccount("org", "a@b.c");
	assert.deepEqual(await askMachine(KINDS.claudeCode, runs, context), {
		account,
		windows: [{ minutes: 300, scope: "", percent: 12, resetsAt: 0 }],
	});
	assert.deepEqual(await whoOnMachine(KINDS.claudeCode, runs, context), account);
	const [args, folder, secret] = (await readFile(join(home, "asked"), "utf8")).split("\n");
	assert.match(args!, /^-p \/usage --output-format stream-json /);
	assert.match(folder!, /\/tmp\/.*\/work$/);
	assert.equal(secret, "secret=");
});

it("signed out, and one that can't say as whom", async () => {
	await cli("claude", `echo '{"loggedIn":false}'; exit 1`);
	await assert.rejects(whoOnMachine(KINDS.claudeCode, runs, context), says("signIn"));
	// A CLI from before: it knows no such option.
	await cli("claude", `echo "error: unknown option '--json'" >&2; exit 1`);
	await assert.rejects(whoOnMachine(KINDS.claudeCode, runs, context), says("noAccount"));
});

it("Codex is held open until it answers, and no longer", async () => {
	await cli(
		"codex",
		`[ "$1" = app-server ] || exit 1
read -r first; read -r second; read -r third; read -r fourth
printf '%s\\n' '{"id":1,"result":{}}' '{"method":"account/updated"}'
sleep 1
case "$third" in *account/rateLimits/read*) ;; *) exit 1 ;; esac
echo '{"id":2,"result":{"rateLimits":{"primary":{"usedPercent":9,"windowDurationMins":300,"resetsAt":1798135200}}}}'
echo '{"id":3,"error":{"code":-32601}}'
while read -r more; do :; done`,
	);
	const from = Date.now();
	assert.deepEqual(await askMachine(KINDS.codex, runs, context), {
		account: undefined,
		windows: [{ minutes: 300, scope: "", percent: 9, resetsAt: 1798135200_000 }],
	});
	assert.ok(Date.now() - from < 8000);
	assert.deepEqual(await readdir(join(home, "tmp")), [], "nothing is left on the machine");
});
