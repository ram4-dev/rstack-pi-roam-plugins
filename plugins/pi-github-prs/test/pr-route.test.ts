import assert from "node:assert/strict";
import { test } from "node:test";
import { type PrPlace, parsePr, parsePrUrl, prRoute, prsIn } from "../pr-route.ts";

const ref = { owner: "ram4-dev", repo: "r4code", number: 127 };
const ADDRESS = "https://github.com/ram4-dev/r4code/pull/127";

test("GitHub PR links and links to its pages resolve to an internal side pane address", () => {
	for (const page of ["", "/", "/files#diff-test", "?w=1", "#discussion_r5", `/commits/${"a".repeat(40)}`, "/checks"])
		assert.deepEqual(parsePrUrl(`${ADDRESS}${page}`), ref, page);
	assert.deepEqual(parsePrUrl(ADDRESS.replace("github", "www.github")), ref);
	for (const at of [ref, "start", undefined] satisfies PrPlace[])
		assert.deepEqual(prRoute.parse(prRoute.format(at)), { value: at, inner: [] });
	assert.deepEqual(prRoute.format(ref), ["ram4-dev", "r4code", "127"], "an address of 0.2.0 still opens");
});

test("non-PR and untrusted host links stay external", () => {
	for (const url of [
		"https://github.com.evil.test/ram4-dev/r4code/pull/127",
		"https://x@github.com/ram4-dev/r4code/pull/127",
		"https://github.com/ram4-dev/r4code/issues/127",
		"https://github.com/ram4-dev/r4code/pull/127/unknown",
		"https://github.com/ram4-dev/r4code/pull/new/fix",
		"http://github.com/ram4-dev/r4code/pull/127",
		"https://github.com/ram4-dev/%2f/pull/127",
	])
		assert.equal(parsePrUrl(url), undefined, url);
	assert.equal(prRoute.parse(["x", "..", "1"]), undefined);
	assert.equal(prRoute.parse(["other"]), undefined);
});

test("what a person types or pastes", () => {
	for (const typed of [
		ADDRESS,
		` ${ADDRESS}/files `,
		`<${ADDRESS}>`,
		"github.com/ram4-dev/r4code/pull/127",
		"http://github.com/ram4-dev/r4code/pull/127",
		"ram4-dev/r4code#127",
		"ram4-dev/r4code/pull/127",
	])
		assert.deepEqual(parsePr(typed), ref, typed);
	for (const typed of ["", "127", "#127", "r4code#127", "ram4-dev/r4code", "ram4-dev/r4code#0", "https://x.com/a/b#1"])
		assert.equal(parsePr(typed), undefined, typed);
});

test("the PRs plain text names, without the sentence's own marks", () => {
	const text = `Mirá ${ADDRESS}. (ram4-dev/r4code#127), «${ADDRESS}/files»; no: src/a/b#1, x@a/b#1, a/b#1c, #127.`;
	assert.deepEqual(
		prsIn(text).map(({ start, end }) => text.slice(start, end)),
		[ADDRESS, "ram4-dev/r4code#127", `${ADDRESS}/files`],
	);
	assert.deepEqual(prsIn("https://github.com/a/b/issues/1"), []);
});
