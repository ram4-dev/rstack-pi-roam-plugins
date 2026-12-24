// What reaches GitHub, and what never does.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { type GithubApp, githubApp, isKey } from "../github-app.ts";
import { followQueue, publish } from "../publish.ts";
import { pullOf, verdictOf } from "../verdict.ts";
import { APP, fakeApp, PAIR } from "./fake-app.ts";

const [A, B, C, D] = ["a", "b", "c", "d"].map((each) => each.repeat(40)) as [string, string, string, string];
let github: Awaited<ReturnType<typeof fakeApp>>;
let app: GithubApp;
beforeEach(async () => {
	github = await fakeApp({
		"o/one": { commits: [A] },
		"o/two": { commits: [B, C, D] },
		"o/three": { commits: [A], installed: false },
	});
	app = githubApp({ app: APP, key: PAIR.privateKey });
});
afterEach(() => github.close());

it("takes a verdict only where the report ends with it", () => {
	assert.deepEqual(verdictOf(`All good.\n\nVEREDICTO: PASS\nHEAD: ${A}\n`), { passed: true, sha: A });
	assert.deepEqual(verdictOf(`**VEREDICTO: FAIL**\n\nHEAD: \`${A}\``), { passed: false, sha: A });
	for (const text of [
		"",
		"VEREDICTO: PASS",
		`VEREDICTO: PASS\nHEAD: ${A.slice(1)}`,
		`VEREDICTO: PASS\nHEAD: ${A}\nBut I am not sure.`,
		`VEREDICTO: PASS or FAIL\nHEAD: ${A}`,
	])
		assert.equal(verdictOf(text), undefined, text);
});

it("reads the pull request a person types", () => {
	for (const typed of ["https://github.com/o/one/pull/7", "o/one#7", " https://github.com/o/one/pull/7/files?w=1 "])
		assert.deepEqual(pullOf(typed), { repo: "o/one", number: 7 });
	for (const typed of ["7", "https://evil.test/o/one/pull/7", "o/../pull/7", "o/one/issues/7"])
		assert.equal(pullOf(typed), undefined, typed);
});

it("puts it on the repository that has the commit, and one that failed never passes", async () => {
	const say = (sha: string, passed: boolean) =>
		publish(app, ["o/three", "o/one", "o/two"], { passed, sha }, "run", "…");
	assert.deepEqual(await say(B, true), { kind: "said", repo: "o/two", result: "passed" });
	assert.deepEqual(await say(A, false), { kind: "said", repo: "o/one", result: "failed" });
	assert.deepEqual(await say(A, true), { kind: "failedBefore", repo: "o/one" });
	assert.deepEqual(await say("e".repeat(40), true), { kind: "nowhere" });
	// It may be taken back: a fail after a pass counts.
	assert.deepEqual(await say(B, false), { kind: "said", repo: "o/two", result: "failed" });
	assert.deepEqual(github.said(), ["b:success", "a:failure", "b:failure"]);
	assert.equal(github.state.tokens, 2, "a token for each repository, kept");
});

it("lets a merge queue's commits go for the pull requests that passed, once", async () => {
	await publish(app, ["o/two"], { passed: true, sha: B }, "run", "");
	github.state.queue = [
		{ commit: C, head: B },
		{ commit: D, head: A },
	];
	assert.equal(await followQueue(app, "o/two"), 1);
	assert.equal(await followQueue(app, "o/two"), 0);
	assert.deepEqual(github.said(), ["b:success", "c:success"]);
	await publish(app, ["o/two"], { passed: false, sha: B }, "run", "");
	github.state.queue = [{ commit: D, head: B }];
	assert.equal(await followQueue(app, "o/two"), 0, "it failed since");
});

it("tells a key of GitHub's from anything else", () => {
	assert.equal(isKey(PAIR.privateKey), true);
	assert.equal(isKey(PAIR.publicKey), false);
	assert.equal(isKey("hello"), false);
});
