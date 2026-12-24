import assert from "node:assert/strict";
import { it } from "node:test";
import { hills } from "../ascii.ts";

it("draws hills that fit, full at their foot, and move", () => {
	const lines = hills(120, 13, 0).split("\n");
	assert.equal(lines.length, 13);
	assert.ok(lines.every((line) => line.length <= 120));
	const ink = (line: string) => line.replaceAll(" ", "").length;
	assert.ok(ink(lines.at(-1)!) > 100 && ink(lines[0]!) < 30);
	assert.notEqual(hills(120, 13, 0), hills(120, 13, 1));
	assert.equal(hills(120, 13, 2), hills(120, 13, 2));
});
