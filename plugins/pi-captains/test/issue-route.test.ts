import assert from "node:assert/strict";
import { it } from "node:test";
import { captainRoute, LIST } from "../issue-route.ts";

it("keeps the open issue in the address, and starts at the list for anything else", () => {
	for (const value of [
		LIST,
		{ issue: "12", full: false },
		{ issue: "12", full: true },
		{ issue: "a/b.c#7", full: false },
		{ issue: "a/b.c#7", full: true },
	].flatMap((each) => [
		{ ...each, map: false },
		{ ...each, map: true },
	]))
		assert.deepEqual(captainRoute.parse(captainRoute.format(value)), { value, inner: [] });
	for (const typed of [
		["issue"],
		["issue", "x"],
		["issue", "0"],
		["issue", "1", "big"],
		["issue", "1", "full", "x"],
		["a"],
		["map", "map"],
		["issue", "1", "map"],
		["issue", "a", "b", "0"],
		["issue", "a", "..", "1"],
		["issue", "a", "b", "1", "x"],
	])
		assert.equal(captainRoute.parse(typed), undefined, typed.join("/"));
});
