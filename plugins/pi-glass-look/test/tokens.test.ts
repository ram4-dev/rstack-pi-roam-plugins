import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { contrast, over, type Rgb } from "./contrast.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const sheet = (name: string) => readFileSync(`${ROOT}${name}`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const TOKENS = sheet("tokens.module.css");

/** A color token of the sheet, on the light (0) or the dark (1) theme. */
function color(name: string, theme: 0 | 1): { readonly rgb: Rgb; readonly alpha: number } {
	const value = new RegExp(`\\s--${name}:\\s*([^;]+);`).exec(TOKENS)?.[1]?.trim() ?? "";
	const inner = /^var\(--([\w-]+)\)$/.exec(value)?.[1];
	if (inner !== undefined) return color(inner, theme);
	const said = value.startsWith("light-dark(") ? value.match(/#[0-9a-f]{6}|rgb\([^)]*\)/g)?.[theme] : value;
	assert.ok(said, `--${name}: ${value}`);
	if (said.startsWith("#")) {
		const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => Number.parseInt(said.slice(at, at + 2), 16));
		return { rgb: [r, g, b], alpha: 1 };
	}
	const [r = 0, g = 0, b = 0, alpha = 1] = (said.match(/[\d.]+/g) ?? []).map(Number);
	return { rgb: [r, g, b], alpha };
}

const TEXTS = ["glass-text", "glass-quiet", "glass-blue", "semantic-color-text-negative"];
const STATES = ["semantic-color-text-positive", "semantic-color-text-warning"];
const CODE = ["keyword", "function", "string", "number", "type"].map((name) => `semantic-color-text-code-${name}`);

for (const [theme, name] of [
	[0, "light"],
	[1, "dark"],
] as const) {
	it(`every text reads on every firm ground, ${name}`, () => {
		for (const ground of ["glass-ground", "glass-firm", "glass-panel"])
			for (const text of [...TEXTS, ...STATES, ...CODE]) {
				const reads = contrast(color(text, theme).rgb, color(ground, theme).rgb);
				assert.ok(reads >= 4.5, `${text} on ${ground}: ${reads.toFixed(2)}`);
			}
		for (const text of ["glass-text", "glass-quiet"]) {
			const reads = contrast(color(text, theme).rgb, color("glass-raised", theme).rgb);
			assert.ok(reads >= 4.5, `${text} on glass-raised: ${reads.toFixed(2)}`);
		}
		const waits = contrast(color("glass-on-waits", theme).rgb, color("glass-waits", theme).rgb);
		assert.ok(waits >= 4.5, `what waits: ${waits.toFixed(2)}`);
	});

	// The frost gives an even color, never a purer one than what is behind: the pure ones are the worst there is.
	it(`the words on glass read over any color, ${name}`, () => {
		const tint = color("glass-tint", theme);
		for (const r of [0, 255])
			for (const g of [0, 255])
				for (const b of [0, 255])
					for (const text of ["glass-text", "glass-quiet"]) {
						const reads = contrast(color(text, theme).rgb, over(tint.rgb, tint.alpha, [r, g, b]));
						assert.ok(reads >= 4.5, `${text} over ${r} ${g} ${b}: ${reads.toFixed(2)}`);
					}
	});
}

it("white reads on every full fill", () => {
	for (const fill of ["glass-block", "glass-block-lit"])
		assert.ok(contrast([255, 255, 255], color(fill, 0).rgb) >= 4.5, fill);
	for (const kind of ["negative", "positive", "warning", "neutral"])
		for (const state of ["", "-hover", "-active"]) {
			const fill = `semantic-color-background-fill-primary-${kind}${state}`;
			assert.ok(contrast([255, 255, 255], color(fill, 0).rgb) >= 4.5, fill);
		}
});

// Such a rule makes the browser work out a whole session's style again at every row and key.
it("no rule asks a whole session what it has, and none names a class", () => {
	for (const name of readdirSync(ROOT).filter((each) => each.endsWith(".css"))) {
		assert.doesNotMatch(sheet(name), /\[data-coding-session\][^\s,{]*:has\(/, name);
		assert.doesNotMatch(sheet(name), /\[class|_module|-module/, name);
	}
});
