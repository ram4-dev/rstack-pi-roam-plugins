// The repository is public, and the words of others' games are theirs: neither what is said in a battle, nor what the
// plugin's own creatures are, know or are made of, may be one of these. They are here by their print, not as they are.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { it } from "node:test";
import { messages } from "../messages.ts";
import { OWN, OWN_CHART, OWN_TYPES } from "../own.ts";

const THEIRS = new Set([
	...["0f4168490e38", "2b11b16647c3", "2d2fb6803a3f", "317b32c14369", "350a770c0ec9", "410f87a365d8"],
	...["416b177bf24d", "421556c6f6d7", "44b3c5003d93", "4cb0b250c625", "51997cc49513", "51e5fb77c73b"],
	...["5743abddddfa", "5a81e6aa7556", "5f1da0912e17", "5f270c7d1b7f", "6578177f1867", "6770d1ad447a"],
	...["6959e73cc60a", "6a6d12f29957", "6f8825f922fe", "713f6c3f8b40", "772104409fe6", "7f1fdbca3871"],
	...["95f5a3171da2", "96c37c40afc5", "9874e221c8a2", "9cf111ab5e35", "a1f95e4f6e5e", "a5b26959719e"],
	...["a9c43be948c5", "ac5afa292201", "b84707239ea1", "b86262f9bc89", "bf4c17295e96", "c2805adaef06"],
	...["c88e70b5b8b8", "d0b721a07b7b", "d609aa7829ca", "dbb3b50e59c7", "dc9f28b12dd1", "e05ed4289d3e"],
	...["e0c51b7ef599", "e6bb5689beec", "ead6ef03d61e", "ecb53f367b35", "eee8515ce508", "f6cc5b085b61"],
	...["f77f4d0fb73a"],
]);
const print = (text: string) => {
	const letters = text
		.normalize("NFD")
		.toLowerCase()
		.replace(/[^a-z]/g, "");
	return createHash("sha256").update(letters).digest("hex").slice(0, 12);
};

it("every word of the plugin is its own", () => {
	const said = messages.translations.flatMap((each) =>
		Object.values((each as { catalog?: object; messages?: object }).catalog ?? each).flatMap((text) =>
			typeof text === "string" ? [text] : Object.values(text ?? {}).filter((one) => typeof one === "string"),
		),
	);
	assert.ok(said.length > 100, `${said.length}`);
	const own = [
		...Object.keys(OWN_CHART),
		...Object.keys(OWN_TYPES),
		...Object.values(OWN_TYPES).flatMap(({ es, en }) => [es, en]),
		...OWN.flatMap(({ name, moves }) => [name, ...moves.map((move) => move.name)].flatMap(({ es, en }) => [es, en])),
	];
	for (const text of [...said, ...own]) assert.ok(!THEIRS.has(print(text)), text);
	assert.ok(THEIRS.has(print("Fi" + "re")), "the prints are of this");
});
