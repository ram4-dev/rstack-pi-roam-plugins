import assert from "node:assert/strict";
import { it } from "node:test";
import { merged, type Row } from "../merge.ts";
import type { SourceRow } from "../source.web.ts";

const row = (at: number) => ({ id: `${at}`, at }) as unknown as SourceRow;
const ats = (rows: readonly Row[]) => rows.map(({ source, at }) => `${source}${at}`);

it("puts them in order, and shows nothing from before what a service with more has given", () => {
	const m = { rows: [row(85), row(60), row(10)], more: false };
	const both = merged({ w: { rows: [row(90), row(80), row(70)], more: true }, m });
	assert.deepEqual([ats(both.rows), both.more], [["w90", "m85", "w80", "w70"], true]);
	const all = merged({ w: { rows: [row(90), row(80), row(70)], more: false }, m });
	assert.deepEqual([ats(all.rows), all.more], [["w90", "m85", "w80", "w70", "m60", "m10"], false]);
	// Found by a message's words, a service's rows aren't in order.
	const found = merged({ w: { rows: [row(50), row(90)], more: true }, m });
	assert.deepEqual(ats(found.rows), ["w90", "m85", "m60", "w50"]);
});

it("shows what there is when a service has nothing, or none is there", () => {
	assert.deepEqual(ats(merged({ w: { rows: [], more: false }, m: { rows: [row(1)], more: false } }).rows), ["m1"]);
	assert.deepEqual(merged({}), { rows: [], more: false });
});
