import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { contrast, over, type Rgb } from "./contrast.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const sheet = (name: string) => readFileSync(`${ROOT}${name}`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
/** How strong the page's lights are. `AMBIENCE=1.3 npm test` says whether another strength reads. */
const AMBIENCE = Number(process.env.AMBIENCE ?? /--glass-ambience:\s*([\d.]+);/.exec(sheet("tokens.module.css"))?.[1]);
const TOKENS = sheet("tokens.module.css").replace(/calc\(([\d.]+) \* var\(--glass-ambience\)\)/g, (_, alpha) =>
	String(Math.min(1, Number(alpha) * AMBIENCE)),
);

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
/** What says something on a menu, a window or the band, and on the field, which is thinner. */
const ON_GLASS = ["quiet-on", "blue-on", "negative-on", "positive-on"].map((name) => `glass-${name}`);
const ON_THICK = ["glass-text", "glass-quiet", "semantic-color-text-warning", ...ON_GLASS];
const ON_THIN = ["glass-text", "glass-quiet-on"];
const PURE = [0, 255].flatMap((r) => [0, 255].flatMap((g) => [0, 255].map((b): Rgb => [r, g, b])));

/** The page's lights (`--glass-ambient`): each an ellipse of a color that goes out evenly to its edge. */
const LIGHTS = [
	...TOKENS.matchAll(
		/radial-gradient\(([\d.]+)% ([\d.]+)% at (-?[\d.]+)% (-?[\d.]+)%, var\(--([\w-]+)\), transparent\)/g,
	),
].map(([, w, h, x, y, name = ""]) => ({ w: Number(w), h: Number(h), x: Number(x), y: Number(y), name }));

/** The ground at every point of a window, the first light on top. */
function grounds(theme: 0 | 1): readonly Rgb[] {
	const lights = LIGHTS.map((each) => ({ ...each, ...color(each.name, theme) })).reverse();
	const steps = Array.from({ length: 41 }, (_, n) => n * 2.5);
	return steps.flatMap((x) =>
		steps.map((y) =>
			lights.reduce<Rgb>((under, { rgb, alpha, ...at }) => {
				const out = Math.hypot((x - at.x) / at.w, (y - at.y) / at.h);
				return over(rgb, alpha * Math.max(0, 1 - out), under);
			}, color("glass-ground", theme).rgb),
		),
	);
}

for (const [theme, name] of [
	[0, "light"],
	[1, "dark"],
] as const) {
	const reads = (text: string, ground: Rgb, where: string) => {
		const found = contrast(color(text, theme).rgb, ground);
		assert.ok(found >= 4.5, `${text} on ${where} (${ground.map(Math.round)}): ${found.toFixed(2)}`);
	};

	it(`every text reads on every firm ground, ${name}`, () => {
		for (const ground of ["glass-ground", "glass-firm", "glass-panel"])
			for (const text of [...TEXTS, ...STATES, ...CODE]) reads(text, color(ground, theme).rgb, ground);
		for (const text of ["glass-text", "glass-quiet"]) reads(text, color("glass-raised", theme).rgb, "glass-raised");
		const waits = contrast(color("glass-on-waits", theme).rgb, color("glass-waits", theme).rgb);
		assert.ok(waits >= 4.5, `what waits: ${waits.toFixed(2)}`);
	});

	it(`every text reads over the page's lights, alone and on what lets them through, ${name}`, () => {
		assert.equal(LIGHTS.length, 4);
		for (const ground of grounds(theme)) {
			for (const text of [...TEXTS, ...STATES]) reads(text, ground, "the lights");
			for (const [veils, texts] of [
				[["glass-pane"], [...TEXTS, ...STATES]],
				[
					["glass-pane", "glass-pane-lit"],
					[...TEXTS, ...STATES],
				],
				[["glass-sheet"], ["glass-text", "glass-quiet", ...CODE]],
				[["glass-new"], ["glass-text", "glass-quiet"]],
				[["glass-needs"], ["glass-text", "glass-quiet"]],
			] as const) {
				const veiled = veils.reduce(
					(under, veil) => over(color(veil, theme).rgb, color(veil, theme).alpha, under),
					ground,
				);
				for (const text of texts) reads(text, veiled, veils.join(" and "));
			}
		}
	});

	// The frost gives an even color, never a purer one than what is behind: the pure ones are the worst there is. The gain
	// (`--glass-gain`) is cut at them too, before the tint goes on.
	it(`the words on glass read over any color, ${name}`, () => {
		for (const [tint, texts] of [
			["glass-tint", ON_THICK],
			["glass-tint-thin", ON_THIN],
		] as const)
			for (const behind of PURE)
				for (const text of texts)
					reads(text, over(color(tint, theme).rgb, color(tint, theme).alpha, behind), `${tint} over ${behind}`);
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
