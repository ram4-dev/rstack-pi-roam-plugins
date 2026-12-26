// Each collie and each sheep has a drawing of its own in the Lobby's sheets, whose order is no other's.
import assert from "node:assert/strict";
import { it } from "node:test";
import { COLLIES } from "../avatar.ts";
import { cellOf } from "../lobby-draw.ts";
import { SHEEP } from "../sheep.ts";

it("has a drawing for each collie and each sheep", () => {
	for (const [kind, looks] of [
		["collie", COLLIES],
		["sheep", SHEEP],
	] as const) {
		const cells = looks.map((look) => cellOf({ kind, look }));
		assert.ok(
			cells.every((cell) => cell >= 0 && cell < 14),
			`${kind}: ${cells}`,
		);
		assert.equal(new Set(cells).size, looks.length, kind);
	}
});
