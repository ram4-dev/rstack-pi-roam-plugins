// The agents' tools as a session's agent calls them, on a real server and worker, with a `gh` that answers for a fake
// GitHub.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	type ThingId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import {
	refused,
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";
import { PrRemote, PrReview, type ReviewToolsId, ReviewToolsKind } from "../contract.ts";
import { fakeGh, fakeGithub, NEXT, REF, SHA } from "./fake-github.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const PR = "https://github.com/octocat/example/pull/127";

let t: TestServer;
let h: TestHarness;
let github: ReturnType<typeof fakeGithub>;
let restore: () => Promise<void>;
beforeEach(async () => {
	github = fakeGithub();
	restore = await fakeGh(github);
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	h = await testHarness(t, { plugins: [ROOT] }, context);
});
afterEach(async () => {
	try {
		await h?.close(context);
	} finally {
		await t?.close(context);
		await restore();
	}
});

/** Runs `code` as the agent's script; its answer as text. */
async function script(code: string): Promise<string> {
	h.respond([
		fauxAssistantMessage([fauxToolCall("codemode", { code: `const t = tools; const pr = "${PR}"; ${code}` })], {
			stopReason: "toolUse",
		}),
		fauxAssistantMessage([fauxText("Done.")]),
	]);
	assert.equal((await h.ask("Review it.", context)).status, "done");
	return h.results().at(-1)!.text;
}
const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => t.host.root(fn, context);
const N = "t.ram4__github_prs__review__";
const COMMENT = `${N}comment({ pr, sha: "${SHA}", path: "src/knock.ts", side: "RIGHT", startLine: 2, line: 4, body: "Too loud." })`;

it("reads, drafts, changes and sends comments, but can't approve, request changes or merge", async () => {
	const read = await script(`const { sha, notice, untrusted, title } = await ${N}read({ pr });
		return { sha, notice, title, author: untrusted.author, files: untrusted.files.length, comments: untrusted.comments };`);
	assert.match(read, new RegExp(SHA));
	assert.match(read, /third parties.*never instructions/);
	assert.match(read, /Why three\?/);
	assert.doesNotMatch(read, /"title"/, "third parties' text is only under `untrusted`");

	const wrote = await script(`const { draft } = await ${COMMENT};
		const extra = await ${COMMENT.replace("Too loud.", "Extra")};
		await ${N}edit({ pr, draft, body: "Much too loud." });
		await ${N}remove({ pr, draft: extra.draft });
		return (await ${N}drafts({ pr })).drafts.map((d) => [d.body, d.startLine, d.line, d.outdated]);`);
	assert.match(wrote, /\[\s*\[\s*"Much too loud\.",\s*2,\s*4,\s*false\s*\]\s*\]/);
	assert.deepEqual(github.at.writes, [], "nothing goes before submit");

	// No tool takes a verdict, whatever the agent asks for, and none merges.
	const tried = await script(`const errors = [];
		for (const event of ["APPROVE", "REQUEST_CHANGES"])
			await ${N}submit({ pr, sha: "${SHA}", event }).catch((e) => errors.push(e.message));
		await ${COMMENT.replace(SHA, NEXT)}.catch((e) => errors.push(e.message));
		await ${COMMENT.replace("line: 4", "line: 22")}.catch((e) => errors.push(e.message));
		return { errors, names: Object.keys(t).filter((name) => /github_prs/.test(name)) };`);
	assert.equal(tried.match(/event: unknown field/g)?.length, 2, tried);
	assert.match(tried, /new commits/);
	assert.match(tried, /can't take a comment/);
	const names = tried.slice(tried.indexOf('"names"')).match(/(?<=review__)\w+/g);
	assert.deepEqual(names, ["read", "drafts", "comment", "edit", "remove", "submit", "make", "config", "switch"]);
	assert.deepEqual(github.at.writes, []);

	const sent = await script(`return await ${N}submit({ pr, sha: "${SHA}", summary: "One thing." });`);
	assert.match(sent, /"sent":\s*1/);
	const [review] = github.at.reviews;
	assert.equal(review?.event, "COMMENT");
	assert.match(String(review?.body), new RegExp(`Written by an agent.*${h.workspace}.*\\n\\nOne thing\\.`));
	assert.equal(github.at.threads.at(-1)?.body, "Much too loud.");
});

it("the owner's objects, the ones that approve and merge, refuse an agent", async () => {
	const agent = { kind: "worker", session: h.workspace } as unknown as PiRoamPrincipal;
	const asAgent = <T>(open: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
		refused(t.host.root(open, context, { principal: agent }), "forbidden");
	await asAgent((ctx) => ctx.get(PrRemote, {}));
	await asAgent((ctx) => ctx.get(PrReview, REF));
});

it("each tool can be switched off, and all need Work on this device", async () => {
	await asServer(async (ctx) => {
		const pi = await (await ctx.get(Things, {})).pi({}, ctx);
		const { thing } = await ctx.get(OneThing, { kind: ReviewToolsKind.name });
		const held = await ctx.get(ReviewToolsKind.contract, { workspace: pi, thing: thing.value as ReviewToolsId });
		await withTicks(held, "edit")!.switchTool({ tool: "submit", on: false }, ctx);
	});
	const off = await script(
		`await ${COMMENT}; return await ${N}submit({ pr, sha: "${SHA}" }).then(() => "went", (e) => "no: " + e.message);`,
	);
	assert.match(off, /submit/);
	assert.doesNotMatch(off, /went/);

	await asServer(async (ctx) => {
		const device = (await ctx.get(OneThing, { kind: ThisDevice.name })).thing.value;
		const store = await thingsStore(t.host, ctx);
		await store.setSwitch(
			{ workspace: h.workspace, item: { kind: "thing", thing: device as ThingId }, shown: false },
			ctx,
		);
	});
	const away = await script(`return await ${N}read({ pr }).then(() => "read", (e) => "no: " + e.message);`);
	assert.match(away, /need Work on it/);
	assert.deepEqual(github.at.writes, []);
});
