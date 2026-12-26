import assert from "node:assert/strict";
import { it } from "node:test";
import { helped, lower, middle } from "../budget.ts";

it("goes down one step where the frames don't keep up", () => {
	assert.equal(lower({ step: "lens", gap: 16.7, code: false }), undefined);
	assert.equal(lower({ step: "lens", gap: 30, code: false }), "frost");
	assert.equal(lower({ step: "frost", gap: 30, code: false }), "still");
	assert.equal(lower({ step: "still", gap: 200, code: false }), undefined);
});

it("over code it stops sooner, and at once", () => {
	assert.equal(lower({ step: "lens", gap: 16.7, code: true }), undefined);
	assert.equal(lower({ step: "lens", gap: 20, code: true }), "still");
	assert.equal(lower({ step: "lens", gap: 20, code: false }), undefined);
});

it("a step down has to be of use", () => {
	assert.ok(helped(33, 17));
	assert.ok(!helped(33, 31));
	assert.equal(middle([50, 16, 17]), 17);
});
