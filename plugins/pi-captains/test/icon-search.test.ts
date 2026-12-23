import assert from "node:assert/strict";
import { it } from "node:test";
import { findIcons } from "../icon-search.ts";
import { library } from "../library.ts";

const icons = [...library().values()];
const names = (query: string) => findIcons(icons, query).map(({ name }) => name);

it("finds an icon by its name first", () => {
	assert.equal(names("rocket")[0], "rocket");
	assert.equal(names("")?.length, icons.length);
});

it("finds an icon in Spanish, with or without accents, also half typed", () => {
	assert.equal(names("cohete")[0], "rocket");
	assert.equal(names("cohe")[0], "rocket");
	assert.ok(!names("cohete").includes("settings"), "a sprocket is no rocket");
	assert.ok(names("montaña").includes("mountain"));
	assert.ok(names("corazón").includes("heart"));
});

it("needs every word, and answers none for nonsense", () => {
	assert.equal(names("shield check")[0], "shield-check");
	assert.deepEqual(names("zzzzqq"), []);
});
