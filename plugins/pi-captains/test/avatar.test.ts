import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { it } from "node:test";
import { CLASSIC, COLLIES, collieIn, collieName, collieOf, randomCollie } from "../avatar.ts";
import { emojis, iconNamed } from "../library.ts";

it("has a drawing and a style for each collie", () => {
	const css = readFileSync(new URL("../avatar.module.css", import.meta.url), "utf8");
	for (const collie of COLLIES) {
		assert.ok(existsSync(new URL(`../collies/${collie}.webp`, import.meta.url)), collie);
		assert.ok(css.includes(`./collies/${collie}.webp`), collie);
	}
});

it("keeps a collie and its colour in the icon's name", () => {
	assert.deepEqual(collieIn(collieName(CLASSIC)), CLASSIC);
	assert.notEqual(collieIn(collieName(randomCollie())), undefined);
	for (const name of ["collie:gato:4da363", "collie:mate:4DA363", "collie:mate:4da363;x", "rocket"])
		assert.equal(collieIn(name), undefined, name);
});

it("gives a place with none of its own always the same one", () => {
	assert.deepEqual(collieOf("w1"), collieOf("w1"));
	assert.ok(new Set(["w1", "w2", "w3", "w4"].map((place) => collieName(collieOf(place)))).size > 1);
});

it("knows the emojis, and nothing that only looks like one", () => {
	assert.ok(emojis().size > 1_500);
	assert.equal(iconNamed("emoji:🐶")?.name, "emoji:🐶");
	assert.equal(iconNamed("emoji:<b>"), undefined);
});
