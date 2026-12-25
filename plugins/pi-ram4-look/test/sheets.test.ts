import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

// Such a rule makes the browser work out a whole session's style again at every row and key: `near-composer.tsx`.
it("no rule asks a whole session what it has", () => {
	for (const name of readdirSync(ROOT).filter((each) => each.endsWith(".css"))) {
		const rules = readFileSync(`${ROOT}${name}`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
		assert.doesNotMatch(rules, /\[data-coding-session\][^\s,{]*:has\(/, name);
	}
});
