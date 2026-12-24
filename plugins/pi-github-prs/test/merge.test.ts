import assert from "node:assert/strict";
import { test } from "node:test";
import { merging } from "../merge.ts";
import { english } from "../messages.ts";
import { fakeGithub, NEXT, REF, refusal, SHA } from "./fake-github.ts";

type At = ReturnType<typeof fakeGithub>["at"];
type Change = Partial<At>;
function given(change: Change = {}) {
	const { at, request } = fakeGithub();
	Object.assign(at, change);
	return { at, ...merging(request, { pollMs: 1, polls: 3 }) };
}
const ASK = { pr: REF, sha: SHA, base: "main", how: { kind: "merge", method: "squash" } } as const;
const review = (count: number, more = {}) => ({
	type: "pull_request",
	ruleset_id: 7,
	parameters: { required_approving_review_count: count, required_review_thread_resolution: false, ...more },
});
const checksRule = (strict: boolean) => ({
	type: "required_status_checks",
	ruleset_id: 7,
	parameters: {
		strict_required_status_checks_policy: strict,
		required_status_checks: [{ context: "test", integration_id: 15368 }],
	},
});

test("merges the commit the person saw, asking GitHub not to bypass any rule", async () => {
	const { at, merge, readiness } = given();
	const now = await readiness(REF);
	assert.deepEqual([now.blockers, now.methods, now.queue], [[], ["merge", "squash"], null]);
	assert.deepEqual(await merge(ASK), { kind: "merged", sha: NEXT });
	assert.deepEqual(at.writes, [
		{
			method: "PUT",
			endpoint: "repos/octocat/example/pulls/127/merge-async",
			body: { sha: SHA, bypass_rules: false, merge_action: "direct_merge", merge_method: "squash" },
		},
	]);
});

// GitHub says CLEAN in the ones about rules: what it may say to an account that can bypass them.
const BLOCKED: [string, Change, RegExp][] = [
	["blocked by GitHub", { merge: "BLOCKED" }, /blocked/],
	["a draft", { draft: true }, /draft/],
	["with conflicts", { mergeable: "CONFLICTING", merge: "DIRTY" }, /conflicts with main/],
	["not worked out yet", { mergeable: "UNKNOWN", merge: "UNKNOWN" }, /still working out/],
	["behind its base", { merge: "BEHIND" }, /behind main/],
	["behind, by a rule", { behind: 2, rules: [checksRule(true)] }, /behind main/],
	["closed", { state: "CLOSED" }, /closed/],
	["without permission", { permission: "READ" }, /may not merge/],
	["missing an approval", { rules: [review(1)] }, /0 of 1 approvals/],
	["missing a code owner", { decision: "REVIEW_REQUIRED" }, /still needs a review/],
	[
		"with changes requested",
		{ rules: [review(1)], changesBy: ["bob"], decision: "CHANGES_REQUESTED" },
		/requested by bob/,
	],
	["with open conversations", { rules: [review(0, { required_review_thread_resolution: true })] }, /1 open/],
	[
		"failing a required check",
		{ rules: [checksRule(false)], checks: [{ name: "test", conclusion: "FAILURE", required: false }] },
		/“test” is failed/,
	],
	["missing a required check", { rules: [checksRule(false)], checks: [] }, /not reported/],
	[
		"against classic protection",
		{ protection: { requiresApprovingReviews: true, requiredApprovingReviewCount: 2 } },
		/0 of 2 approvals/,
	],
	["to a branch only bypassers change", { rules: [{ type: "update", ruleset_id: 7 }] }, /bypass list/],
	[
		"exempt from a rule not checked here",
		{ bypass: "exempt", rules: [{ type: "required_signatures", ruleset_id: 7 }] },
		/exempt from rules.*required signatures/,
	],
];
for (const [name, change, why] of BLOCKED)
	test(`does nothing for a PR ${name}, and says why`, async () => {
		const { at, merge, readiness } = given(change);
		assert.match((await readiness(REF)).blockers.map(english).join("\n"), why);
		await assert.rejects(merge(ASK), (error: Error) => /^Not merged/.test(error.message) && why.test(error.message));
		assert.deepEqual(at.writes, []);
	});

test("rules that are met, or that GitHub checks itself, don't stop it", async () => {
	const { readiness } = given({
		rules: [
			review(1, { allowed_merge_methods: ["squash"] }),
			checksRule(true),
			{ type: "required_signatures", ruleset_id: 7 },
		],
		approvedBy: ["bob"],
		decision: "APPROVED",
	});
	const now = await readiness(REF);
	assert.deepEqual([now.blockers, now.methods], [[], ["squash"]]);
});

test("does not merge once the head or the target changed after the person confirmed", async () => {
	const { at, merge } = given({ sha: NEXT });
	await assert.rejects(merge(ASK), /Not merged: .*new commits.*aaaaaaa.*bbbbbbb/);
	await assert.rejects(merge({ ...ASK, sha: NEXT, base: "develop" }), /target is now main/);
	assert.deepEqual(at.writes, []);
});

test("with a merge queue it queues, and never calls it merged", async () => {
	const { at, merge, readiness } = given({ queue: true });
	assert.deepEqual((await readiness(REF)).queue, { method: "squash", entered: false });
	await assert.rejects(merge(ASK), /now uses a merge queue/);
	assert.deepEqual(await merge({ ...ASK, how: { kind: "queue" } }), { kind: "queued", sha: "" });
	assert.deepEqual(at.writes[0]?.body, { sha: SHA, bypass_rules: false, merge_action: "merge_queue" });
	await assert.rejects(merge({ ...ASK, how: { kind: "queue" } }), /already in the merge queue/);
	assert.equal(at.writes.length, 1);
});

test("says what GitHub answered, and never tries another way or twice", async () => {
	const cases: [Change, RegExp][] = [
		[{ mergeResult: "failed" }, /Not merged. GitHub says: A rule failed/],
		[{ before: () => assert.fail("lost") }, /Could not confirm/],
		[
			{
				before: () => {
					throw refusal(404, "Not Found");
				},
			},
			/no other one is used/,
		],
		[
			{
				before: () => {
					throw refusal(409, "", {
						status: "pending",
						details: { uuid: "u", expected_head_sha: SHA, bypass_rules: true },
					});
				},
			},
			/Another merge/,
		],
	];
	for (const [change, why] of cases) {
		const { at, merge } = given(change);
		await assert.rejects(merge(ASK), why);
		assert.equal(at.writes.length, 1);
	}
	assert.deepEqual(await given({ mergeResult: "pending" }).merge(ASK), { kind: "pending", sha: "" });
});

test("takes a draft out of draft, and then it can be merged", async () => {
	const { at, markReady, merge, readiness } = given({ draft: true, merge: "DRAFT" });
	assert.deepEqual((await readiness(REF)).blockers.map(english), ["It is a draft: mark it ready for review first."]);
	await markReady(REF);
	assert.deepEqual(at.writes, [{ method: "POST", endpoint: "graphql", body: { id: "PR_127" } }]);
	const now = await readiness(REF);
	assert.deepEqual([now.draft, now.blockers], [false, []]);
	await markReady(REF);
	assert.equal(at.writes.length, 1, "one that is ready is left alone");
	assert.equal((await merge(ASK)).kind, "merged");
	await assert.rejects(markReady(REF), /Only an open pull request/);
});

test("says why a draft stays one, and when it can't tell", async () => {
	const cases: [() => void, RegExp][] = [
		[
			() => {
				// GraphQL refuses with a 200 and its reasons.
				throw refusal(200, "rama does not have permission");
			},
			/It is still a draft. GitHub says: rama does not/,
		],
		[() => assert.fail("lost"), /Could not confirm whether it is still a draft/],
	];
	for (const [before, why] of cases) {
		const { at, markReady } = given({ draft: true, merge: "DRAFT", before });
		await assert.rejects(markReady(REF), why);
		assert.equal(at.writes.length, 1);
	}
});
