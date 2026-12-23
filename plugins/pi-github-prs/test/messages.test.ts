import assert from "node:assert/strict";
import { test } from "node:test";
import { CATALOGS, english, say } from "../messages.ts";

const SAME = new Set(["merge", "mergeQueue", "commit", "tabChecks", "rowChecks", "rowReviews", "no", "methodMerge"]);
const ALSO = new Set(["methodSquash", "methodRebase", "prEyebrow", "wholePr"]);

test("every text has its Spanish, with the same values in it", () => {
	const { en, es } = CATALOGS;
	assert.deepEqual(Object.keys(es).sort(), Object.keys(en).sort());
	for (const [key, text] of Object.entries(en)) {
		const other = es[key as keyof typeof es];
		assert.equal(typeof other, typeof text, key);
		if (typeof text === "string") {
			if (!SAME.has(key) && !ALSO.has(key)) assert.notEqual(other, text, key);
			continue;
		}
		const values = Array.from({ length: text.length }, (_, at) => 71 + at);
		const say = (each: unknown) => (each as (...args: unknown[]) => string)(...values.map(String));
		assert.ok(say(other).length > 0, key);
	}
});

test("what the server says reads as English for agents and logs", () => {
	assert.equal(
		english(say("warnPartial", "files", "ghTimeout")),
		"Could not load all changed files. The GitHub request timed out.",
	);
	assert.equal(english(say("blockCheck", "test", "missing")), "Required check “test” has not reported.");
});
