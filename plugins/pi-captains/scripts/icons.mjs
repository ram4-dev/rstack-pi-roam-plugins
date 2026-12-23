// Writes lucide/icons.ts from the lucide-static dev dependency: `npm run icons` after changing its version.
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";

const from = new URL("../node_modules/lucide-static/", import.meta.url);
const read = (file) => JSON.parse(readFileSync(new URL(file, from), "utf8"));
const nodes = read("icon-nodes.json");
const tags = read("tags.json");
const { version } = read("package.json");
const seen = new Map();
// An old name of an icon draws the same: one icon, found by both names. The tagged one is the current name.
for (const name of Object.keys(nodes).sort((a, b) => Number(b in tags) - Number(a in tags) || a.localeCompare(b))) {
	const key = JSON.stringify(nodes[name]);
	const known = seen.get(key);
	if (known === undefined) seen.set(key, { name, words: (tags[name] ?? []).join(" "), nodes: nodes[name] });
	else known.words += ` ${name}`;
}
const icons = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
const text = JSON.stringify(icons.map(({ name, words, nodes }) => [name, words, nodes]));
writeFileSync(
	new URL("../lucide/icons.ts", import.meta.url),
	`// Lucide ${version} (ISC, see LICENSE), written by scripts/icons.mjs: [name, words, nodes] per icon, as JSON.\nexport const LUCIDE = ${JSON.stringify(text)};\n`,
);
copyFileSync(new URL("LICENSE", from), new URL("../lucide/LICENSE", import.meta.url));
console.log(`${icons.length} icons, ${text.length} characters`);
