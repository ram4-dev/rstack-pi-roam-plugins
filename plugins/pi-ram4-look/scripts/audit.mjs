// Says which icon of Pi or of a plugin has no RAM4 drawing yet: node scripts/audit.mjs [another plugin's folder…]
// It reads code, not pages: the library's icons Pi offers to plugins or uses itself, every `<svg>` path written by hand,
// and the plugins beside this one. Fails while one is missing.
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const plugin = fileURLToPath(new URL("..", import.meta.url));
const pi = realpathSync(join(plugin, "node_modules/@earendil-works/pi-roam"));
const beside = dirname(pi);
const library = join(beside, "elanor-icons-react/dist");
const sheet = readFileSync(join(plugin, "icons.module.css"), "utf8");
const starts = [...new Set([...sheet.matchAll(/path\[d\^="([^"]+)"\]/g)].map(([, start]) => start))];

/** What stays as it is, and why. */
const KEPT = [
	[/providers\/provider-(logos|marks)/, "the logo of a model provider: its own brand"],
	[/radius\/radius-symbol/, "Radius's logo, in the palette's colors"],
	[/home\/(intro-blocks|hero|wires)/, "Pi's name in its intro, and the lines between its squares"],
	[/things\/qr-image/, "a QR code"],
	[/elanor-markdown\/dist\/react\/diagram/, "a diagram of an answer"],
	[/canvas\/(board-view|toolbar)/, "a board's paper, and the pencil's width"],
	[/v1\/web\/pi-mark/, "Pi's mark, the logo's last stroke in look.module.css"],
	[/coding\/share-glyph/, "drawn, known by its viewBox"],
	[/pi-captains\/icon/, "drawn, or a captain's own icon with the recipe in look.module.css"],
	[/pi-captains\/issue-status/, "the sign of an issue's state, in the color it has"],
	[/pi-automations\/icon/, "drawn: play, pause and resume"],
	[/elanor-react\/dist\/message/, "the clock of a message on its way, with the recipe in look.module.css"],
];

const files = (folder, found = []) => {
	for (const entry of readdirSync(folder, { withFileTypes: true })) {
		if (["node_modules", "test", "docs", "testing", ".git", "vendor", "lucide"].includes(entry.name)) continue;
		const path = join(folder, entry.name);
		if (entry.isDirectory()) files(path, found);
		else if (/\.(tsx?|jsx?|mjs)$/.test(entry.name) && !entry.name.endsWith(".d.ts")) found.push(path);
	}
	return found;
};
const pathOf = (name) => /", "([^"]+)"\)/.exec(readFileSync(join(library, `${name}.js`), "utf8"))?.[1];
const isDrawn = (path) => starts.some((start) => path.startsWith(start));

const siblings = dirname(plugin.replace(/\/$/, ""));
const folders = [
	join(pi, "src"),
	join(pi, "plugins"),
	join(beside, "elanor-react/dist"),
	join(beside, "elanor-markdown/dist"),
	...readdirSync(siblings)
		.map((name) => join(siblings, name))
		.filter((each) => existsSync(join(each, "plugin.json"))),
	...process.argv.slice(2),
].filter((folder) => basename(folder) !== basename(plugin));

const missing = new Map();
const kept = new Map();
const drawn = new Set();
for (const folder of folders)
	for (const file of files(folder)) {
		const text = readFileSync(file, "utf8");
		const at = `${basename(folder)}/${relative(folder, file)}`;
		for (const [, name] of text.matchAll(/elanor-icons-react\/([a-z0-9-]+)/g)) {
			if (name === "dist") continue;
			if (isDrawn(pathOf(name) ?? "")) drawn.add(name);
			else missing.set(name, at);
		}
		const paths = [...text.matchAll(/["'`]([Mm]\s?-?[\d.]+[ ,-]\s?-?[\d.][^"'`$]{10,})["'`]/g)].map(
			([, path]) => path,
		);
		const byHand = paths.filter((path) => !isDrawn(path));
		const drawsOne = /\.[tj]sx$/.test(file) ? /<svg[\s>]/.test(text) : /(jsxs?|createElement)\("svg"/.test(text);
		if (byHand.length === 0 && !drawsOne) continue;
		if (byHand.length === 0 && paths.length > 0) {
			for (const path of paths) drawn.add(path);
			continue;
		}
		const why = KEPT.find(([where]) => where.test(join(folder, relative(folder, file))))?.[1];
		if (why !== undefined) kept.set(at, why);
		else if (byHand.length > 0 || !/<path d=\{/.test(text)) missing.set(byHand[0]?.slice(0, 40) ?? "<svg>", at);
	}

console.log(`${drawn.size} icons in use, drawn.`);
for (const [at, why] of kept) console.log(`  kept     ${at}: ${why}`);
for (const [name, at] of missing) console.log(`  MISSING  ${name} (${at})`);
if (missing.size > 0) process.exit(1);
console.log("None is missing.");
