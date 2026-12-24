import assert from "node:assert/strict";
import { it } from "node:test";
import { plainStart } from "../plain.ts";

it("says a report's start without its Markdown", () => {
	assert.equal(plainStart("Half done: the **form** works."), "Half done: the form works.");
	assert.equal(
		plainStart("## Done\n\n- `login` is _built_\n- see [the PR](https://x.y/1)"),
		"Done login is built see the PR",
	);
	assert.equal(plainStart("Before\n\n```ts\nconst a = 1;\n```\n\nafter"), "Before after");
	assert.equal(plainStart("snake_case_name stays, 2 * 3 * 4 too"), "snake_case_name stays, 2 * 3 * 4 too");
	assert.equal(plainStart("| File | Lines |\n| --- | --- |\n| a.ts | 12 |"), "File Lines a.ts 12");
	assert.equal(plainStart("word ".repeat(100), 20).length <= 21, true);
});
