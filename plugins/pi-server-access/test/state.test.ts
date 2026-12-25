// The exact words a person reads: never that all is well while something is known to run.
import assert from "node:assert/strict";
import { it } from "node:test";
import type { Live } from "../contract.ts";
import type { T } from "../messages.ts";
import { stateOf } from "../state.ts";

/** Which text it is, and its why. */
const t = ((name: string, why?: string) => (why === undefined ? name : `${name}: ${why}`)) as T;
const live: Live = { id: "p:1:1", kind: "program", name: "sh", folder: "/", since: 0 };
const cut = { may: false, chosen: "cut", left: [], trouble: "" } as const;

it("says what is true of one's access", () => {
	const said = (row: Partial<Parameters<typeof stateOf>[0]>) => stateOf({ ...cut, left: [], ...row }, t);
	assert.deepEqual(said({}), { text: "cutState", loud: false });
	assert.deepEqual(said({ left: [live] }), { text: "leftState", loud: true });
	assert.deepEqual(said({ trouble: "no answer" }), { text: "notStopped: no answer", loud: true });
	assert.deepEqual(said({ may: true, trouble: "admin" }), { text: "notCutAdmin", loud: true });
	assert.deepEqual(said({ may: true, trouble: "refused" }), { text: "notCut: refused", loud: true });
	assert.deepEqual(said({ may: true, chosen: "given" }), { text: "", loud: false });
	assert.deepEqual(said({ chosen: "free" }), { text: "hiddenThere", loud: false });
});
