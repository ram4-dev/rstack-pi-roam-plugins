// The exact words a person reads: never that all is well while something is known to run.
import assert from "node:assert/strict";
import { it } from "node:test";
import type { Live } from "../contract.ts";
import type { T } from "../messages.ts";
import { everyoneWords, stateOf } from "../state.ts";

/** Which text it is, and its why. */
const t = ((name: string, ...why: unknown[]) => (why.length === 0 ? name : `${name}: ${why.join(" ")}`)) as T;
const live: Live = { id: "p:1:1", kind: "program", name: "sh", folder: "/", since: 0, sure: true };
const cut = { may: false, how: "one", opener: "", left: [], doors: [], ending: false, trouble: "" } as const;

it("says what is true of one's access", () => {
	const said = (row: Partial<Parameters<typeof stateOf>[0]>) => stateOf({ ...cut, left: [], doors: [], ...row }, t);
	assert.deepEqual(said({}), { text: "cutState", loud: false });
	assert.deepEqual(said({ left: [live] }), { text: "leftState", loud: true });
	assert.deepEqual(said({ left: [{ ...live, sure: false }] }), { text: "maybeState", loud: true });
	assert.deepEqual(said({ ending: true }), { text: "endingState", loud: false });
	// Through MCP it can: said before anything else.
	assert.deepEqual(said({ doors: ["Files"], ending: true }), { text: "doorState: Files", loud: true });
	assert.deepEqual(said({ trouble: "no answer" }), { text: "notStopped: no answer", loud: true });
	assert.deepEqual(said({ may: true, trouble: "admin" }), { text: "notCutAdmin", loud: true });
	assert.deepEqual(said({ may: true, trouble: "refused" }), { text: "notCut: refused", loud: true });
	assert.deepEqual(said({ may: true, how: "given" }), { text: "", loud: false });
	assert.deepEqual(said({ may: true, trouble: "still" }), { text: "notCutStill", loud: true });
	for (const may of [true, false])
		assert.deepEqual(said({ may, how: "back", trouble: "no answer" }), { text: "notGiven: no answer", loud: true });
	assert.deepEqual(said({ how: "back" }), { text: "givingState", loud: false });
	assert.deepEqual(said({ how: "heir", opener: "Boss" }), { text: "heirState: Boss", loud: false });
	assert.deepEqual(said({ how: "away" }), { text: "awayState", loud: true });
	assert.deepEqual(said({ how: "free" }), { text: "notMine", loud: false });
	assert.deepEqual(said({ how: "denied" }), { text: "deniedState", loud: false });
});

it("says that it is cut for everyone only when it is, for each, and all are known", () => {
	const agents = (count: number, doors: string[] = [], more: object = {}) =>
		Array.from({ length: count }, () => ({ doors, left: [], ending: false, may: false, ...more })) as never;
	const said = (missing: string[], whole = true, may = missing.length, doors: string[] = [], more = {}) =>
		everyoneWords({ agents: agents(60, doors, more), whole, everyone: { at: 5, missing } as never }, may, t);
	assert.equal(said([]), "everyoneCut: 5");
	assert.equal(said(["A", "B"]), "everyoneSome: 5 58 60");
	assert.equal(said([], false), "everyonePartly: 5 60");
	assert.equal(said([], true, 2), "everyoneBut: 5 2");
	assert.equal(said([], true, 0, [], { ending: true }), "everyoneEnding: 5");
	assert.equal(said([], true, 0, [], { left: [live] }), "everyoneLeft: 5");
	assert.equal(said([], true, 0, ["Files"]), "everyoneDoors: 5 Files");
});
