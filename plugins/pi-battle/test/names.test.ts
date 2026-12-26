import assert from "node:assert/strict";
import { it } from "node:test";
import { shown } from "../names.ts";

it("any name fits, in its own direction, and is seen", () => {
	const plain = (name: string) => shown(name).replace(/[\u2068\u2069]/g, "");
	assert.equal(plain("Ana Paz"), "Ana Paz");
	assert.equal([...plain("x".repeat(200))].length, 25);
	assert.equal(plain("a\u202eb\u200bc\nd"), "abcd");
	assert.equal(shown("\u200b\u2066"), "?");
	assert.ok(shown("ابجد").startsWith("\u2068") && shown("ابجد").endsWith("\u2069"));
	assert.equal(plain("👩‍👩‍👧".repeat(30)).endsWith("…"), true);
});
