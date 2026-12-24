// Writes emoji/emojis.ts from the emojibase-data dev dependency: `npm run emojis` after changing its version.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const from = new URL("../node_modules/emojibase-data/", import.meta.url);
const read = (file) => JSON.parse(readFileSync(new URL(file, from), "utf8"));
const { version } = read("package.json");
const spanish = new Map(read("es/data.json").map((each) => [each.hexcode, each]));
const plain = (text) =>
	text
		.toLowerCase()
		.normalize("NFD")
		.replaceAll(/[\u0300-\u036f]/g, "");
// Group 2 is the parts others are made of (skin tones, hair); one with no group is not to be picked. Those newer than
// most systems can draw are left out.
const kept = read("en/data.json")
	.filter(({ group, version: since }) => group !== undefined && group !== 2 && since <= 15)
	.sort((a, b) => a.order - b.order);
const rows = kept.map(({ emoji, hexcode, label, tags }) => {
	const other = spanish.get(hexcode);
	const words = [label, ...(tags ?? []), ...(other === undefined ? [] : [other.label, ...(other.tags ?? [])])];
	return [emoji, [...new Set(plain(words.join(" ")).split(/[\s,:()]+/))].filter(Boolean).join(" ")];
});
mkdirSync(new URL("../emoji/", import.meta.url), { recursive: true });
const text = JSON.stringify(rows);
writeFileSync(
	new URL("../emoji/emojis.ts", import.meta.url),
	`// Emojibase ${version} (MIT, see LICENSE), written by scripts/emojis.mjs: [emoji, words in English and Spanish], as JSON.\nexport const EMOJIS = ${JSON.stringify(text)};\n`,
);
copyFileSync(new URL("LICENSE", from), new URL("../emoji/LICENSE", import.meta.url));
console.log(`${rows.length} emojis, ${text.length} characters`);
