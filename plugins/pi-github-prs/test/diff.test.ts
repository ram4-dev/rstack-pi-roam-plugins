import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePatch, quoteOf, relocate, startsFor } from "../diff.ts";
import { PATCH } from "./fake-github.ts";

test("a comment goes on lines of one side of one hunk, and nowhere else", () => {
	assert.deepEqual(quoteOf(PATCH, { side: "RIGHT", startLine: 2, line: 4 }), [
		"const wait = 100;",
		"const tries = 3;",
		"const quiet = true;",
	]);
	assert.deepEqual(quoteOf(PATCH, { side: "LEFT", startLine: 2, line: 3 }), ["const wait = 10;", "const tries = 1;"]);
	for (const wrong of [
		{ side: "LEFT", startLine: 1, line: 1 }, // an unchanged line is the right side's
		{ side: "RIGHT", startLine: 7, line: 22 }, // two hunks
		{ side: "RIGHT", startLine: 9, line: 9 }, // not in the diff
		{ side: "RIGHT", startLine: 4, line: 2 }, // backwards
	] as const)
		assert.equal(quoteOf(PATCH, wrong), undefined, JSON.stringify(wrong));
	assert.equal(quoteOf(`${PATCH}\n@@ -40,3 +42,3 @@\n cut`, { side: "RIGHT", startLine: 2, line: 2 }), undefined);
	assert.deepEqual(startsFor(parsePatch(PATCH), "RIGHT", 22), [21, 22]);
});

test("a comment's lines are found again where they went, unless they changed or are there twice", () => {
	const quote = ["const wait = 100;", "const tries = 3;"];
	const at = { side: "RIGHT", startLine: 2, line: 3 } as const;
	const moved = "@@ -1,1 +1,4 @@\n import x\n+// new\n+const wait = 100;\n+const tries = 3;";
	assert.deepEqual(relocate(PATCH, at, quote), { startLine: 2, line: 3 });
	assert.deepEqual(relocate(moved, at, quote), { startLine: 3, line: 4 });
	assert.equal(relocate(moved.replace("100", "50"), at, quote), undefined);
	const twice = "@@ -0,0 +1,3 @@\n+x\n+y\n+x";
	assert.equal(relocate(twice, { side: "RIGHT", startLine: 9, line: 9 }, ["x"]), undefined);
});
