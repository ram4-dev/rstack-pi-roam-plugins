import assert from "node:assert/strict";
import { it } from "node:test";
import { type Chart, type Flow, inWords, LIMITS, layersOf, plain, readVisual, scaleOf } from "../visual.ts";

const bars = (values: unknown[], more: object = {}) => ({
	kind: "bars",
	title: "CI",
	labels: values.map((_, at) => `L${at + 1}`),
	series: [{ name: "Time", values }],
	...more,
});

it("bars always start at zero, also with values close together or below it", () => {
	for (const [values, from, to] of [
		[[980, 990, 1000], 0, 1000],
		[[-5, 10], -5, 10],
		[[-3, -8], -8, 0],
		[[0, 0], 0, 0],
	] as const) {
		const scale = scaleOf(readVisual(bars([...values])) as Chart);
		assert.ok(scale.from <= 0 && scale.to >= 0);
		assert.ok(scale.from <= from && scale.to >= to, `${values}: ${scale.ticks}`);
	}
	const line = scaleOf(readVisual({ ...bars([980, 990, 1000]), kind: "line" }) as Chart);
	assert.ok(line.from > 0, "a line's need not, and the card says where it starts");
});

it("a missing value is no zero", () => {
	const visual = readVisual(bars([0, null, 3])) as Chart;
	assert.deepEqual(visual.series[0]!.values, [0, null, 3]);
	assert.match(inWords(visual), /L1: 0\nL2: —\nL3: 3/);
});

it("what can't be drawn comes as a table or a text, with its reason", () => {
	const cases = [
		[bars([1, "12 s", 3]), "table", "not-numbers"],
		[bars([null, null]), "table", "not-numbers"],
		[bars([1, 1e300]), "table", "not-numbers"],
		[{ ...bars([1, 2, 3]), labels: ["a", "b"] }, "table", "mismatch"],
		[bars(Array.from({ length: 21 }, (_, at) => at)), "table", "too-many"],
		[{ kind: "bars", title: "x" }, "text", "nothing"],
		[{ kind: "flow", title: "x", steps: [{ text: "a", next: [{ to: 9 }] }] }, "text", "bad-steps"],
		[{ kind: "flow", title: "x", steps: Array.from({ length: 13 }, () => ({ text: "a" })) }, "text", "too-many"],
		[{ kind: "compare", title: "x", options: ["a", "b"], rows: [{ name: "r", cells: ["1"] }] }, "table", "mismatch"],
		[{ kind: "compare", title: "x", options: ["a", "b"], rows: [] }, "table", "mismatch"],
	] as const;
	for (const [given, kind, why] of cases) {
		const visual = readVisual(given);
		assert.equal(visual.kind, kind, JSON.stringify(given));
		assert.equal((visual as { why?: string }).why, why);
	}
	assert.match(inWords(readVisual(bars([1, "12 s", 3]))), /L2 \| 12 s/, "as it came");
});

it("any shape at all is read without a throw", () => {
	const odd = [null, undefined, 3, "x", [], {}, { kind: 4 }, { series: "no" }, { steps: [null, 3, []] }];
	for (const kind of ["bars", "line", "flow", "compare", "other"])
		for (const labels of odd)
			for (const series of odd)
				for (const extra of odd) {
					const args = {
						kind,
						title: extra,
						labels,
						series: [series],
						steps: extra,
						options: labels,
						rows: [extra],
					};
					assert.equal(typeof inWords(readVisual(args)), "string");
				}
	for (const each of odd) assert.equal(typeof inWords(readVisual(each)), "string");
});

it("only plain text gets through, short and in order", () => {
	assert.equal(plain("mirá https://malo.example/x?y=1 ya", 100), "mirá […] ya");
	assert.equal(plain("javascript:alert(1) www.malo.example", 100), "[…] […]");
	assert.equal(plain("<a href='//malo.example'>x</a> // nota", 100), "<a href='[…] // nota");
	assert.equal(plain("abc\u202egnp.exe\u200b x\ny", 100), "abc gnp.exe x y");
	assert.equal(plain("<img src=x>", 100), "<img src=x>", "text, never markup");
	assert.equal(plain({ toString: () => "x" }, 100), "");
	assert.equal(Array.from(plain("😀".repeat(500), 10)).length, 10);
	const started = performance.now();
	plain("a:".repeat(1_000_000), LIMITS.text);
	assert.ok(performance.now() - started < 200);
	const huge = readVisual({
		...bars([]),
		labels: Array(100_000).fill("a"),
		series: [{ name: "n", values: Array(100_000).fill(1) }],
	});
	assert.equal(huge.kind === "table" && huge.rows.length, LIMITS.rows);
	assert.equal(huge.kind === "table" && huge.more, 100_000 - LIMITS.rows);
});

it("a flow puts each step below what leads to it, and a return moves nothing", () => {
	const flow = readVisual({
		kind: "flow",
		title: "Deploy",
		steps: [
			{
				text: "Test",
				next: [
					{ to: 2, label: "ok" },
					{ to: 3, label: "fails" },
				],
			},
			{ text: "Ship", next: [] },
			{ text: "Fix", next: [{ to: 1 }] },
		],
	}) as Flow;
	assert.deepEqual(layersOf(flow.steps), [[0], [1, 2]]);
	assert.match(inWords(flow), /1\. Test → 2 \(ok\), 3 \(fails\)\n2\. Ship\n3\. Fix → 1/);
	const wide = readVisual({
		kind: "flow",
		title: "x",
		steps: [{ text: "a", next: [2, 3, 4, 5].map((to) => ({ to })) }, ..."bcde"].map((s) =>
			typeof s === "string" ? { text: s, next: [] } : s,
		),
	}) as Flow;
	assert.equal(layersOf(wide.steps).length, 5, "too wide for a phone: one under another");
});

it("a pick that isn't there picks nothing", () => {
	const given = { kind: "compare", title: "x", options: ["a", "b"], rows: [{ name: "r", cells: ["1", null] }] };
	for (const pick of [0, 3, -1, 1.5, "x", undefined])
		assert.equal((readVisual({ ...given, pick }) as { pick?: number }).pick, undefined, String(pick));
	assert.match(inWords(readVisual({ ...given, pick: 2 })), /r: a = 1; b = —\n✓ b/);
});
