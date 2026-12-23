import assert from "node:assert/strict";
import { it } from "node:test";
import { lines } from "../lines.ts";

it("runs one work of a key at a time, also after one failed", async () => {
	const line = lines<string>();
	const seen: string[] = [];
	const work = (name: string, fails = false) =>
		line("a", async () => {
			seen.push(`${name} in`);
			await new Promise((resolve) => setTimeout(resolve, 5));
			seen.push(`${name} out`);
			if (fails) throw new Error(name);
		});
	const [first] = await Promise.allSettled([work("1", true), work("2")]);
	assert.equal(first.status, "rejected");
	assert.deepEqual(seen, ["1 in", "1 out", "2 in", "2 out"]);
});
