// Every palette reads: the contrast WCAG 2.2 asks of text (4.5) and of what outlines a control (3), in both themes.
import assert from "node:assert/strict";
import { it } from "node:test";
import { COLORS, type Colors, PALETTE_HEAD_SCRIPT, PALETTES } from "../palettes.ts";

type Role = Exclude<keyof Colors, "marks" | "accent">;

/** What is read, or seen, on what, and the least it needs. */
const PAIRS: readonly (readonly [front: Role, back: Role, least: number])[] = [
	["text", "canvas", 7],
	["text", "panel", 7],
	["text", "raised", 7],
	["quiet", "canvas", 4.5],
	["quiet", "panel", 4.5],
	["quiet", "raised", 4.5],
	["onBlock", "block", 4.5],
	["onAction", "action", 4.5],
	["action", "canvas", 4.5],
	["action", "panel", 4.5],
	["action", "raised", 4.5],
	["string", "raised", 4.5],
	["number", "raised", 4.5],
	["type", "raised", 4.5],
	["edge", "canvas", 3],
	["edge", "panel", 3],
	["detail", "canvas", 3],
];

const light = (hex: string) => {
	const [red = 0, green = 0, blue = 0] = [1, 3, 5]
		.map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255)
		.map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
	return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};
const contrast = (one: string, other: string) => {
	const [dark = 0, bright = 0] = [light(one), light(other)].sort((a, b) => a - b);
	return (bright + 0.05) / (dark + 0.05);
};

for (const name of PALETTES)
	it(`${name} reads in both themes`, () => {
		const short: string[] = [];
		for (const [at, theme] of ["light", "dark"].entries()) {
			for (const [front, back, least] of PAIRS) {
				const has = contrast(COLORS[name][front][at] ?? "", COLORS[name][back][at] ?? "");
				if (has < least) short.push(`${theme}: ${front} on ${back} ${has.toFixed(2)}, needs ${least}`);
			}
			const { accent, onAction, block } = COLORS[name];
			if (accent !== undefined) {
				const [mark = "", words = ""] = [accent[at], onAction[at]];
				if (contrast(mark, words) < 4.5) short.push(`${theme}: words on accent`);
				for (const back of ["canvas", "panel", "raised"] as const)
					if (contrast(mark, COLORS[name][back][at] ?? "") < 3) short.push(`${theme}: accent on ${back}`);
				// On the block it is the dark theme's in both.
				if (contrast(accent[1], block[at] ?? "") < 3) short.push(`${theme}: accent on block`);
			}
		}
		assert.deepEqual(short, []);
		assert.ok(contrast(COLORS[name].marks[2], "#101018") >= 7, "a selection is read");
	});

it("no dark ground is a pure black or a plain grey, but Pi's own", () => {
	for (const name of PALETTES) {
		if (name === "pi") continue;
		const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) =>
			Number.parseInt(COLORS[name].canvas[1].slice(at, at + 2), 16),
		);
		assert.ok(Math.max(red, green, blue) >= 0x13, `${name} is not black`);
		assert.notEqual(new Set([red, green, blue]).size, 1, `${name} has a color in it`);
	}
});

it("the head script is one a page can run", () => {
	assert.doesNotThrow(() => new Function(PALETTE_HEAD_SCRIPT));
	assert.ok(!PALETTE_HEAD_SCRIPT.includes("</"));
});
