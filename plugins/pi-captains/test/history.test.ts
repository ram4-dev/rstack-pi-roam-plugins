// The rules of the map: where an issue is, how it got there and why it stays, from what GitHub says happened.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type IssueFacts, type PullFacts, stepsOf, stuckOf, verdictOf } from "../history.ts";
import type { Trail } from "../map-contract.ts";
import { along, lengthOf, linesOf } from "../map-lines.ts";
import { batchesOf, stepsAt } from "../map-time.ts";

const HEAD = "a".repeat(40);
const OLD = "b".repeat(40);
const MIN = 60_000;
const issue = (more: Partial<IssueFacts> = {}): IssueFacts => ({
	createdAt: 0,
	closedAt: undefined,
	open: true,
	labels: [],
	labelled: [],
	blockedBy: [],
	pulls: [],
	...more,
});
const pull = (more: Partial<PullFacts> = {}): PullFacts => ({
	number: 9,
	url: "",
	state: "OPEN",
	draft: false,
	createdAt: 30 * MIN,
	mergedAt: undefined,
	head: HEAD,
	turns: [],
	comments: [],
	...more,
});
const TAKEN = [
	{ at: 10 * MIN, label: "agent:ready" },
	{ at: 20 * MIN, label: "agent:running" },
];
const way = (facts: IssueFacts) =>
	stepsOf(facts)
		.map(({ stage, cause }) => `${stage}:${cause ?? "?"}`)
		.join(" ");
const verdict = (word: string, head = HEAD) => `Ran it all.\n\nVEREDICTO: ${word}\nHEAD: ${head}`;

describe("the way of an issue", () => {
	it("follows rstack's labels, its pull request and its merge", () => {
		assert.equal(way(issue()), "idea:created");
		assert.equal(way(issue({ labelled: TAKEN })), "idea:created ready:ready work:taken");
		const merged = pull({
			state: "MERGED",
			mergedAt: 60 * MIN,
			draft: false,
			turns: [{ at: 50 * MIN, to: "ready" }],
		});
		assert.equal(
			way(issue({ labelled: TAKEN, pulls: [merged], open: false, closedAt: 60 * MIN })),
			"idea:created ready:ready work:taken verify:draft merge:listed done:merged",
		);
	});

	it("goes back with a FAIL, a draft again or the label, and says what nobody recorded", () => {
		const back = pull({
			draft: true,
			turns: [
				{ at: 40 * MIN, to: "ready" },
				{ at: 50 * MIN, to: "draft" },
				{ at: 60 * MIN, to: "ready" },
			],
		});
		assert.equal(
			way(issue({ labelled: TAKEN, pulls: [back] })),
			"idea:created ready:ready work:taken verify:draft merge:listed work:returned verify:? merge:listed",
		);
		const failed = pull({ comments: [{ at: 40 * MIN, body: verdict("FAIL") }] });
		assert.equal(
			way(issue({ labelled: TAKEN, pulls: [failed] })),
			"idea:created ready:ready work:taken verify:opened work:rejected",
		);
		const again = [...TAKEN, { at: 40 * MIN, label: "agent:review" }, { at: 90 * MIN, label: "agent:running" }];
		assert.equal(
			way(issue({ labelled: again, pulls: [pull()] })),
			"idea:created ready:ready work:taken verify:opened work:returned",
		);
	});

	it("takes a PASS only on the commit that would be merged", () => {
		const passed = (head: string) =>
			way(issue({ labelled: TAKEN, pulls: [pull({ comments: [{ at: 40 * MIN, body: verdict("PASS", head) }] })] }));
		assert.match(passed(HEAD), /merge:passed$/);
		assert.match(passed(OLD), /verify:opened$/);
		assert.deepEqual(verdictOf(`**VEREDICTO: PASS**\nHEAD: \`${HEAD}\``), { passed: true, head: HEAD });
		assert.equal(verdictOf("I hope for VEREDICTO: PASS soon"), undefined);
		assert.equal(verdictOf("VEREDICTO: PASS"), undefined);
	});

	it("passes by the design where the pull request brings a signed one", () => {
		assert.equal(
			way(issue({ labelled: TAKEN, pulls: [pull({ signed: true })] })),
			"idea:created ready:ready work:taken design:? work:? verify:opened",
		);
	});

	it("ends where it was closed without work, and goes on when it is opened again", () => {
		assert.equal(way(issue({ open: false, closedAt: MIN })), "idea:created done:closed");
		const reopened = issue({
			labelled: [...TAKEN, { at: 90 * MIN, label: "agent:running" }],
			pulls: [pull({ state: "MERGED", mergedAt: 60 * MIN })],
		});
		assert.match(way(reopened), /done:merged work:reopened$/);
	});
});

it("says why an issue stays, what needs a person first", () => {
	const why = (facts: IssueFacts) => stuckOf(facts, stepsOf(facts));
	const unpaid = {
		name: "macOS",
		said: [
			"The job was not started because recent account payments have failed or your spending limit needs to be increased.",
		],
	};
	const broken = { name: "Unit", said: ["Process completed with exit code 1."] };
	assert.equal(why(issue({ labelled: TAKEN })), null);
	assert.deepEqual(why(issue({ labels: ["agent:question"], blockedBy: ["a/b#1"] })), { kind: "question" });
	assert.deepEqual(why(issue({ labels: ["agent:failed"] })), { kind: "failed" });
	assert.deepEqual(why(issue({ pulls: [pull({ failing: [broken, unpaid] })] })), { kind: "billing" });
	assert.deepEqual(why(issue({ blockedBy: ["a/b#1"] })), { kind: "blocked", by: ["a/b#1"] });
	assert.deepEqual(why(issue({ pulls: [pull({ failing: [broken, broken] })] })), { kind: "checks", names: ["Unit"] });
	assert.deepEqual(why(issue({ labelled: [{ at: MIN, label: "agent:review" }] })), { kind: "noPull" });
	assert.equal(why(issue({ open: false, closedAt: MIN, labels: ["agent:failed"] })), null);
});

const trail = (ref: string, ...steps: [Trail["steps"][number]["stage"], number][]): Trail => ({
	ref,
	title: ref,
	url: "",
	pull: null,
	stuck: null,
	steps: steps.map(([stage, at]) => ({ stage, at, cause: null })),
});

it("plays what happened close together at once, and one issue a step at a time", () => {
	const a = trail("a", ["idea", 0], ["ready", 100 * MIN], ["work", 101 * MIN]);
	const b = trail("b", ["idea", 1], ["ready", 102 * MIN]);
	const batches = batchesOf([a, b], 50 * MIN);
	assert.deepEqual(
		batches.map((batch) => batch.map((move) => `${move.trail.ref}:${move.to}`)),
		[["a:idea", "b:idea"], ["a:ready"], ["a:work", "b:ready"]],
	);
	assert.deepEqual(
		[...stepsAt(batches, 1)],
		[
			["a", 1],
			["b", 0],
		],
	);
	assert.deepEqual(batchesOf([], 0), [[]]);
	// All of it since the start: nothing is "before".
	assert.equal(batchesOf([trail("c", ["idea", MIN])], 0).length, 1);
});

it("joins the boxes that are drawn, and finds the way along a line", () => {
	const box = (left: number, top: number) => ({ left, right: left + 100, top, bottom: top + 50 });
	const boxes = {
		idea: box(0, 100),
		ready: box(200, 100),
		work: box(400, 100),
		verify: box(400, 300),
		merge: box(200, 300),
		done: box(0, 300),
	};
	const wide = linesOf(boxes, false);
	assert.equal(wide.length, 7, "none for a design that isn't drawn");
	assert.deepEqual(
		wide.filter(({ back }) => back).map(({ key }) => key),
		["verify>work", "merge>work"],
	);
	assert.equal(linesOf({ ...boxes, design: box(400, 0) }, true).length, 9);
	assert.deepEqual(
		along(
			[
				[0, 0],
				[10, 0],
				[10, 10],
			],
			0.75,
		),
		[10, 5],
	);
	assert.deepEqual(
		along(
			[
				[0, 0],
				[10, 0],
			],
			2,
		),
		[10, 0],
	);
	assert.equal(
		lengthOf([
			[0, 0],
			[10, 0],
			[10, 10],
		]),
		20,
	);
});
