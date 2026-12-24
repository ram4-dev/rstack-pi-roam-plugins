import { oneOf } from "@earendil-works/pi-roam/v1";
import { lookPlugin } from "./plugin.ts";

/** A color on the light theme and on the dark one. */
type Pair = readonly [light: string, dark: string];

/**
 * A palette: a combination of its own, whole in both themes. `canvas`, `panel` and `raised` are its three grounds, one
 * over the other; `line` divides and `edge` outlines; `text` and `quiet` are read on any of the three. `block` is the
 * full block (the row in use, what the reader said) and `onBlock` what is written on it; `action` what is pressed and
 * linked, `onAction` its words; `detail` the hand's stroke; `ground` the pixels at the start's foot; `string`, `number`
 * and `type` code's. `accent` is for what waits for the reader (not read, asked of them) and nothing else, with
 * `onAction` on it: a palette without one says it with its action. `marks` are plain colors for both themes, for drawings, the third light enough to write black on.
 */
export type Colors = {
	readonly canvas: Pair;
	readonly panel: Pair;
	readonly raised: Pair;
	readonly line: Pair;
	readonly edge: Pair;
	readonly text: Pair;
	readonly quiet: Pair;
	readonly block: Pair;
	readonly onBlock: Pair;
	readonly action: Pair;
	readonly onAction: Pair;
	readonly detail: Pair;
	readonly ground: Pair;
	readonly string: Pair;
	readonly number: Pair;
	readonly type: Pair;
	readonly accent?: Pair;
	readonly marks: readonly [string, string, string, string];
};

export const PALETTES = ["ram4", "medianoche", "brasa", "bosque", "arcade", "tinta", "pi"] as const;
export type PaletteName = (typeof PALETTES)[number];

/** Pi's own colors: the look keeps its shapes and leaves Pi's color tokens as they are (`colors.module.css`). */
export const PI_COLORS: PaletteName = "pi";

/** No dark ground is a pure black: each is a dark grey with a little of its palette's color in it. */
export const COLORS: Readonly<Record<PaletteName, Colors>> = {
	// The identity's: electric blue, lilac and pink.
	ram4: {
		canvas: ["#f3eeff", "#101018"],
		panel: ["#ffffff", "#181823"],
		raised: ["#e3deff", "#232332"],
		line: ["#d5cff5", "#2e2e40"],
		edge: ["#7d72b8", "#7b76bd"],
		text: ["#101018", "#fdfdff"],
		quiet: ["#524a70", "#b6b3d2"],
		block: ["#2413f0", "#2413f0"],
		onBlock: ["#fdfdff", "#fdfdff"],
		action: ["#2413f0", "#a9a4ff"],
		onAction: ["#fdfdff", "#101018"],
		detail: ["#2413f0", "#ffb3d1"],
		ground: ["#a9a4ff", "#2413f0"],
		string: ["#a8235f", "#ffb3d1"],
		number: ["#2f6b25", "#9fd694"],
		type: ["#5b2fc9", "#c9b5ff"],
		accent: ["#b80f0c", "#ff6b5e"],
		marks: ["#6155ff", "#a9a4ff", "#ffb3d1", "#8f86ff"],
	},
	// The mascot's dark theme: a deep blue all over.
	medianoche: {
		canvas: ["#e9e7ff", "#0f0a45"],
		panel: ["#fbfaff", "#1c1568"],
		raised: ["#d8d4ff", "#2b2288"],
		line: ["#c4befa", "#362b9c"],
		edge: ["#6d62b5", "#8f86ff"],
		text: ["#0f0a45", "#fdfdff"],
		quiet: ["#4a4180", "#c9c5ff"],
		block: ["#1509a8", "#4a3cfa"],
		onBlock: ["#fdfdff", "#fdfdff"],
		action: ["#1509a8", "#a9a4ff"],
		onAction: ["#fdfdff", "#0f0a45"],
		detail: ["#1509a8", "#ffb3d1"],
		ground: ["#8f86ff", "#4a3cfa"],
		string: ["#94204f", "#ffb3d1"],
		number: ["#29601f", "#9fd694"],
		type: ["#5b2fc9", "#d3c4ff"],
		marks: ["#6155ff", "#a9a4ff", "#ffb3d1", "#8f86ff"],
	},
	// Warm: embers, amber and wine on toasted brown and cream.
	brasa: {
		canvas: ["#fff3e8", "#1a1310"],
		panel: ["#fffbf6", "#241a16"],
		raised: ["#fbdfca", "#33251f"],
		line: ["#efccb1", "#443129"],
		edge: ["#a4694a", "#b1775a"],
		text: ["#1f120c", "#fff8f1"],
		quiet: ["#694333", "#dab9a7"],
		block: ["#bf330f", "#bf330f"],
		onBlock: ["#fff8f1", "#fff8f1"],
		action: ["#ad2e0c", "#ffa269"],
		onAction: ["#fff8f1", "#1f120c"],
		detail: ["#8a1538", "#ffc94a"],
		ground: ["#ffb27a", "#bf330f"],
		string: ["#8a1538", "#ffc94a"],
		number: ["#4c6014", "#bcd17d"],
		type: ["#7a3e9a", "#f2a7c3"],
		marks: ["#e4572e", "#f7a440", "#ffc94a", "#c2456b"],
	},
	// Leaf green and amber on a dark undergrowth.
	bosque: {
		canvas: ["#f0f6ea", "#0f1613"],
		panel: ["#ffffff", "#16201b"],
		raised: ["#d9eacd", "#213029"],
		line: ["#c3dab4", "#2c4036"],
		edge: ["#5c7f56", "#6b9a78"],
		text: ["#0f1a13", "#f7fcf4"],
		quiet: ["#3f5a45", "#abc8b2"],
		block: ["#1d6b42", "#1d6b42"],
		onBlock: ["#f7fcf4", "#f7fcf4"],
		action: ["#1b6440", "#9fd694"],
		onAction: ["#f7fcf4", "#0f1a13"],
		detail: ["#9c5200", "#f2b632"],
		ground: ["#9fd694", "#1d6b42"],
		string: ["#8f4700", "#f2b632"],
		number: ["#1f5fa8", "#9ad0f5"],
		type: ["#7a3e9a", "#e3b5f0"],
		marks: ["#2e9e62", "#9fd694", "#f2b632", "#6fb3a0"],
	},
	// An arcade at night: magenta, cyan and yellow on plum.
	arcade: {
		canvas: ["#fbf0fa", "#15101c"],
		panel: ["#ffffff", "#1e1728"],
		raised: ["#f3d8f1", "#2c213b"],
		line: ["#e7c1e4", "#3b2c4e"],
		edge: ["#96589a", "#9d66c2"],
		text: ["#1a1023", "#fdf8ff"],
		quiet: ["#5f3f69", "#cab2da"],
		block: ["#b0128f", "#b0128f"],
		onBlock: ["#fdf8ff", "#fdf8ff"],
		action: ["#a01082", "#5ce1e6"],
		onAction: ["#fdf8ff", "#15101c"],
		detail: ["#0a6577", "#ffe45e"],
		ground: ["#f59be0", "#b0128f"],
		string: ["#0a6577", "#ffe45e"],
		number: ["#2f6b25", "#8cf2a0"],
		type: ["#5b2fc9", "#ff9be8"],
		marks: ["#e0389e", "#5ce1e6", "#ffe45e", "#9b5de5"],
	},
	// Ink on paper, with an editor's red.
	tinta: {
		canvas: ["#f7f6f3", "#131315"],
		panel: ["#ffffff", "#1c1c1f"],
		raised: ["#e8e6e0", "#29292d"],
		line: ["#d8d5cd", "#38383d"],
		edge: ["#7c7a73", "#8b8b91"],
		text: ["#17171a", "#fafaf7"],
		quiet: ["#55534d", "#b7b5b0"],
		block: ["#1f1f23", "#f2f0ea"],
		onBlock: ["#fafaf7", "#17171a"],
		action: ["#1f1f23", "#fafaf7"],
		onAction: ["#fafaf7", "#17171a"],
		detail: ["#c92a20", "#ff6a5f"],
		ground: ["#c9c6bd", "#3f3f45"],
		string: ["#b3231a", "#ff8f86"],
		number: ["#2f6b25", "#a8d5a2"],
		type: ["#6b4fa0", "#c9b8e8"],
		marks: ["#e5483d", "#b9b6ad", "#ffa39b", "#85837c"],
	},
	// Pi's own, as Elanor's `pi` brand has them: for what the look draws itself.
	pi: {
		canvas: ["#fcfcfc", "#1b1b1b"],
		panel: ["#f9f9f9", "#161616"],
		raised: ["#eeeeee", "#2e2e2e"],
		line: ["#e2e2e2", "#464646"],
		edge: ["#777777", "#919191"],
		text: ["#111111", "#ffffff"],
		quiet: ["#5e5e5e", "#ababab"],
		block: ["#2a6581", "#2a6581"],
		onBlock: ["#ffffff", "#ffffff"],
		action: ["#2a6581", "#78b5d4"],
		onAction: ["#ffffff", "#161616"],
		detail: ["#a42c2d", "#eab65d"],
		ground: ["#a9cfe1", "#2a6581"],
		string: ["#a42c2d", "#e89089"],
		number: ["#1d6a4c", "#86c5a5"],
		type: ["#6b4a93", "#c3a8e0"],
		marks: ["#4f8eb3", "#e48a7a", "#eab65d", "#86c5c9"],
	},
};

/** The person's palette, for all of their pages. */
export const Palette = lookPlugin.preference<PaletteName>("palette", {
	version: 1,
	schema: oneOf(...PALETTES),
	default: "ram4",
});

/** Where this browser keeps the palette it saw last, for a page's first paint, and the mark an element wears one by. */
export const REMEMBERED_PALETTE = lookPlugin.id("remembered-palette");
export const PALETTE_MARK = "data-ram4-palette";

/** The palette this browser saw last. A hint: the preference corrects it. */
export function rememberedPalette(): PaletteName {
	try {
		const kept = localStorage.getItem(REMEMBERED_PALETTE);
		return PALETTES.find((name) => name === kept) ?? Palette.default;
	} catch {
		return Palette.default;
	}
}

const rule = (name: PaletteName) => {
	const { marks, ...pairs } = COLORS[name];
	const colors = Object.entries(pairs).map(([role, [light, dark]]) => `--ram4-${role}:light-dark(${light},${dark})`);
	if (pairs.accent !== undefined) colors.push("--ram4-on-accent:var(--ram4-onAction)");
	return `[${PALETTE_MARK}="${name}"]{${[...colors, ...marks.map((mark, at) => `--ram4-mark-${at + 1}:${mark}`)].join(";")}}`;
};

/**
 * Every palette as a rule for what wears its mark: the page's root, and each sample in the picker. The background is
 * here too, for the first paint.
 */
export const PALETTES_SHEET = `${PALETTES.map(rule).join("")}html:root{background:var(--ram4-canvas)}`;

/**
 * Runs in the page's head, before the plugins' code: the palette at once, or every load would flash another. A
 * constructed sheet: the page's policy refuses an inline `<style>`.
 */
export const PALETTE_HEAD_SCRIPT = `(() => {
	const names = ${JSON.stringify(PALETTES)};
	let name;
	try {
		name = localStorage.getItem(${JSON.stringify(REMEMBERED_PALETTE)});
	} catch {}
	document.documentElement.setAttribute(${JSON.stringify(PALETTE_MARK)}, names.includes(name) ? name : ${JSON.stringify("ram4")});
	try {
		const sheet = new CSSStyleSheet();
		sheet.replaceSync(${JSON.stringify(PALETTES_SHEET)});
		document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
	} catch {}
})();`;
