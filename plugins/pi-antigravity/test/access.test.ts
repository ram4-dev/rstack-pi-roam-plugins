// The access modes: what the switches amount to.
import assert from "node:assert/strict";
import { test } from "node:test";
import { modeOf } from "../picker/access.ts";

const RUNS = ["open", "send", "close"];

test("a mode is named only when it is what the agents have", () => {
	assert.equal(modeOf([], []), "full");
	assert.equal(modeOf(["bash"], RUNS), "edit");
	assert.equal(modeOf(["write", "edit", "bash"], [...RUNS, "manage"]), "read");
	// `manage` gives no access to the machine.
	assert.equal(modeOf(["manage"], []), "full");
	// A terminal runs commands too: with one left, neither is what it says.
	assert.equal(modeOf(["bash"], []), "custom");
	assert.equal(modeOf(["write", "edit", "bash"], ["open"]), "custom");
	// No terminal tools at all.
	assert.equal(modeOf(["bash"], undefined), "edit");
	assert.equal(modeOf(["read", "write", "edit", "bash"], RUNS), "custom");
	assert.equal(modeOf(["edit"], RUNS), "custom");
});
