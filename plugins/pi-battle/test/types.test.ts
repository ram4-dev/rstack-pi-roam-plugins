import assert from "node:assert/strict";
import { it } from "node:test";
import { COLORS } from "../colors.ts";

it("white is read on every type's color, and no two are the same", () => {
	const light = (color: string) => {
		const [r, g, b] = [1, 3, 5]
			.map((at) => Number.parseInt(color.slice(at, at + 2), 16) / 255)
			.map((each) => (each <= 0.04045 ? each / 12.92 : ((each + 0.055) / 1.055) ** 2.4)) as [number, number, number];
		return 0.2126 * r + 0.7152 * g + 0.0722 * b;
	};
	for (const color of COLORS) {
		const contrast = 1.05 / (light(color) + 0.05);
		assert.ok(contrast >= 4.5, `${color}: ${contrast.toFixed(2)}`);
	}
	assert.equal(new Set(COLORS).size, 18);
});
