// The plugin in a real server: its four providers, what This device has, and a session's turns in a stand-in CLI.
import assert from "node:assert/strict";
import { chmod, cp, mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { type Ctx, BACKGROUND_CONTEXT as context, idOf, type PiRoamPrincipal, sessionOf, ThingsList, until } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids, owner as machineOwner, type PagePerson, type TestServer, testServer, within } from "@earendil-works/pi-roam/v1/testing";
import { AntigravityProvider, ClaudeCodeProvider, CodexProvider, HarnessesHere, OpenCodeProvider } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
let t: TestServer;
let folder: string;
let owner: PagePerson;
const before_ = { HOME: process.env.HOME, PATH: process.env.PATH };
const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => t.host.root(fn, context);
const pi = () => asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));

before(async () => {
	folder = await realpath(await mkdtemp(join(tmpdir(), "harness-server-")));
	const bin = join(folder, "home/.local/bin");
	await mkdir(bin, { recursive: true });
	const said = join(folder, "said");
	await mkdir(said);
	await writeFile(
		join(bin, "codex"),
		`#!/bin/sh
case "$*" in
	*--version*) echo "codex-cli 0.180.0"; exit 0 ;;
	"exec --help") echo "--ignore-user-config --ignore-rules --ephemeral"; exit 0 ;;
	"login status") exit 0 ;;
	"debug models") echo '{"models":[{"slug":"gpt-t","display_name":"GPT T","visibility":"list","context_window":272000}]}'; exit 0 ;;
esac
n=$(ls "${said}" | wc -l | tr -d ' '); f="${said}/$n"
{ echo "$*"; pwd; env | grep -c '^PI_' ; cat; } > "$f.tmp"; mv "$f.tmp" "$f"
echo '{"type":"item.completed","item":{"type":"agent_message","text":"answer number '$n'"}}'
echo '{"type":"turn.completed","usage":{"output_tokens":2}}'
`,
	);
	await chmod(join(bin, "codex"), 0o755);
	process.env.HOME = join(folder, "home");
	process.env.PATH = `${before_.PATH}`
		.split(":")
		.filter((each) => !each.includes(".local/bin"))
		.join(":");
	// A plugin runs from a copy: it lies in no folder of another.
	const plugin = join(folder, "pi-antigravity");
	await cp(ROOT, plugin, {
		recursive: true,
		filter: (path) => !["node_modules", "test", ".git"].includes(relative(ROOT, path).split(sep)[0]!),
	});
	t = await testServer({ plugins: [plugin] }, context);
	owner = await machineOwner(t, context);
});
after(async () => {
	await t?.close(context);
	Object.assign(process.env, before_);
	await rm(folder, { recursive: true, force: true });
});

test("each harness has its provider in Pi, the first one as before", async () => {
	const workspace = await pi();
	for (const kind of [AntigravityProvider, ClaudeCodeProvider, CodexProvider, OpenCodeProvider])
		await asServer(async (ctx) => {
			const list = await ctx.get(ThingsList, { workspace, kind: kind.name, from: "" });
			const { rows } = await until(list.list, (all) => all.rows.length > 0, within(kind.name, ctx));
			assert.equal(rows.length, 1);
		});
	assert.equal(AntigravityProvider.name, "ram4.antigravity.provider");
});

test("the owner sees what This device has, and nobody from outside does", async () => {
	const workspace = await pi();
	const machines = await t.host.root(
		async (ctx) => {
			const here = await ctx.get(HarnessesHere, { workspace });
			await here.check({}, ctx);
			return until(here.machines, (all) => all[0]?.harnesses.length === 4, within("the harnesses", ctx));
		},
		context,
		{ principal: owner },
	);
	assert.equal(machines[0]!.name, "This device");
	assert.deepEqual(
		machines[0]!.harnesses.map(({ harness, status, models }) => [harness, status, models]),
		[
			["claude-code", "notInstalled", []],
			["codex", "ready", ["gpt-t"]],
			["opencode", "notInstalled", []],
			["antigravity", "notInstalled", []],
		],
	);
	const stranger = { kind: "person", person: ids.person("stranger"), name: "Stranger" } as const;
	await assert.rejects(
		t.host.root(async (ctx) => (await ctx.get(HarnessesHere, { workspace })).check({}, ctx), context, { principal: stranger }),
	);
});

test("a session's turns run in the CLI, in its folder, each handed the chat so far", async () => {
	const by = { kind: "person", person: owner.person } as const;
	const session = await asServer(async (ctx) => {
		const things = await ctx.get(Things, {});
		const workspace = await things.pi({}, ctx);
		const list = await ctx.get(ThingsList, { workspace, kind: CodexProvider.name, from: "" });
		const { rows } = await until(list.list, (all) => all.rows.length > 0, within("codex", ctx));
		const provider = idOf(CodexProvider, rows[0]!)!;
		const model = { provider, model: ids.model("gpt-t"), thinking: "off" } as const;
		const made = await makeWorkspace(things, SessionWorkspace, { workspace, name: "S", input: { model }, by }, ctx);
		return sessionOf(made.workspace);
	});
	const said = join(folder, "said");
	const tell = async (text: string) => {
		const had = (await readdir(said)).length;
		await asServer(async (ctx) =>
			(await ctx.get(SessionControl, { session })).send(
				{ text, author: { kind: "plugin", plugin: ids.plugin("test.maker"), name: "Test" }, requestId: `r:${text}` },
				ctx,
			),
		);
		for (let tries = 0; tries < 300; tries++) {
			const files = (await readdir(said)).filter((name) => !name.endsWith(".tmp"));
			for (const name of files.slice(had)) {
				const heard = await readFile(join(said, name), "utf8");
				if (heard.includes(text)) return heard;
			}
			await new Promise((resolve) => setTimeout(resolve, 100));
		}
		throw new Error(`no turn for ${text}: ${JSON.stringify(t.errors)}`);
	};
	const first = await tell("FIRST QUESTION");
	assert.match(first, /-s workspace-write/);
	assert.match(first, /scratch/);
	assert.equal(first.split("\n")[2], "0");
	await new Promise((resolve) => setTimeout(resolve, 1_000));
	const second = await tell("SECOND QUESTION");
	assert.match(second, /FIRST QUESTION[\s\S]*answer number \d[\s\S]*newest message:[\s\S]*SECOND QUESTION/);
});
