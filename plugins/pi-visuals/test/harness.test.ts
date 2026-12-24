import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import {
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";
import { VISUAL_TOOL } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
let t: TestServer;
let h: TestHarness;
beforeEach(async () => {
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	h = await testHarness(t, { plugins: [ROOT] }, context);
});
afterEach(async () => {
	try {
		await h?.close(context);
	} finally {
		await t?.close(context);
	}
});

it("the agent draws, and data that can't be drawn is no failure", async () => {
	const given = { kind: "bars", title: "CI", unit: "s", labels: ["Lint", "Tests"] };
	h.respond([
		fauxAssistantMessage(
			[
				fauxToolCall(VISUAL_TOOL, { ...given, series: [{ name: "", values: [35, null] }] }),
				fauxToolCall(VISUAL_TOOL, { ...given, series: [{ name: "", values: ["35 s", 2] }] }),
			],
			{ stopReason: "toolUse" },
		),
		fauxAssistantMessage([fauxText("Listo.")]),
	]);
	assert.equal((await h.ask("¿Cuánto tarda el CI?", context)).status, "done");
	const [drawn, table] = h.results().map((each) => each.text);
	assert.equal(drawn, "Shown.\nCI (s)\nLint: 35\nTests: —");
	assert.match(table!, /^Shown as table \(a value is not a number\); don't draw it again\./);
});
