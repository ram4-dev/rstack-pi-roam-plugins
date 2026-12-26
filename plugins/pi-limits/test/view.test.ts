import assert from "node:assert/strict";
import { it } from "node:test";
import type { ProviderId } from "@earendil-works/pi-roam/v1/providers";
import type { LimitWindow, ProviderLimits } from "../contract.ts";
import { reportOf } from "../report.ts";
import type { Hour } from "../store.ts";
import { type Chip, chipsOf, fit, levelOf, runningOut, STALE_MS, startsOf, topOf } from "../view.ts";

const NOW = 1_800_000_000_000;
const win = (minutes: number, percent: number, more: Partial<LimitWindow> = {}): LimitWindow => ({
	...{ minutes, percent, scope: "", resetsAt: NOW + 60_000 },
	...more,
});
const line = (provider: string, windows: LimitWindow[], more: Partial<ProviderLimits> = {}): ProviderLimits => ({
	...{
		id: provider,
		provider: provider as ProviderId,
		kind: "k" as ProviderLimits["kind"],
		type: "k",
		name: provider,
	},
	...{ machine: "", state: "ok", why: "none", documented: true, at: NOW, windows },
	...more,
});
const only = (each: ProviderLimits): Chip => chipsOf([each], [], NOW)[0]!;

it("the short window and the week; a window that was renewed says nothing", () => {
	assert.deepEqual(
		only(line("a", [win(10080, 20), win(300, 50)])).windows.map(({ minutes }) => minutes),
		[300, 10080],
	);
	assert.deepEqual(
		only(line("a", [win(43200, 20)])).windows.map(({ minutes }) => minutes),
		[43200],
	);
	const renewed = only(line("a", [win(300, 99, { resetsAt: NOW - 1 }), win(10080, 10)]));
	assert.deepEqual([renewed.windows.length, renewed.level], [1, "calm"]);
});

it("a model's own week warns, and shows only when it is about to run out", () => {
	const calm = only(line("a", [win(300, 5), win(10080, 10), win(10080, 40, { scope: "Opus" })]));
	assert.equal(calm.windows[1]!.percent, 10);
	const near = only(line("a", [win(300, 5), win(10080, 10), win(10080, 85, { scope: "Opus" })]));
	assert.deepEqual([near.windows[1]!.scope, near.level], ["Opus", "near"]);
	assert.deepEqual([79.9, 80, 94.9, 95].map(levelOf), ["calm", "near", "near", "reached"]);
});

it("a harness on two machines is one, the one with least left; a hidden one is none", () => {
	const lines = [
		line("a", [win(300, 5)], { id: "a@1", machine: "uno" }),
		line("a", [win(300, 70)], { id: "a@2", machine: "dos" }),
		line("b", [], { state: "silent" }),
	];
	assert.deepEqual(
		chipsOf(lines, [], NOW).map((chip) => chip.line.id),
		["a@2", "b"],
	);
	assert.deepEqual(
		chipsOf(lines, ["a"], NOW).map((chip) => chip.line.id),
		["b"],
	);
});

it("an old answer, or one that failed since, is told as old", () => {
	assert.equal(only(line("a", [win(300, 5)], { at: NOW - STALE_MS - 1 })).stale, true);
	assert.equal(only(line("a", [win(300, 5)], { state: "failed", why: "refused" })).stale, true);
	assert.equal(only(line("a", [win(300, 5)])).stale, false);
});

it("with less room it says less, the calmest first, and one always shows", () => {
	const chips = chipsOf(
		[1, 2, 3, 4, 5].map((each) => line(`p${each}`, [win(300, each * 10), win(10080, each)])),
		[],
		NOW,
	);
	const text = (chip: Chip, both: boolean) =>
		(both ? chip.windows : chip.windows.slice(0, 1)).map(() => "5 h 42%").join(" ");
	const shape = (room: number) => {
		const { chips: shown, rest } = fit(chips, room, text);
		return `${shown.map(({ chip, both }) => `${chip.line.provider}${both ? "+" : ""}`).join(" ")} ${rest}`;
	};
	assert.equal(shape(9999), "p1+ p2+ p3+ p4+ p5+ 0");
	assert.equal(shape(540), "p1 p2 p3 p4+ p5+ 0");
	assert.equal(shape(290), "p3 p4 p5 2");
	assert.equal(shape(1), "p5 4");
});

it("hours fall into the reader's days and hours, and the axis begins at zero", () => {
	const today = startsOf("today", NOW);
	assert.equal(today.length, 24);
	assert.equal(startsOf("month", NOW).length, 30);
	const at = (hour: number, session: string, input: number) =>
		({
			...{ hour, session, provider: "anthropic", model: "m", input },
			...{ output: 1, cacheRead: 0, cacheWrite: 0, cost: 0 },
		}) as Hour;
	const first = today[0]! / 3_600_000;
	const { buckets, sessions, models } = reportOf(
		[at(first, "a", 5), at(first + 3, "b", 7), at(first + 3, "b", 1)],
		today,
		0,
	);
	assert.deepEqual([buckets[0]!.input, buckets[3]!.input], [5, 8]);
	assert.deepEqual(
		sessions.map(({ session }) => session),
		["b", "a"],
	);
	assert.equal(models[0]!.totals.input, 13);
	assert.deepEqual([0, 3, 10, 51_000].map(topOf), [1, 5, 10, 100_000]);
});

it("is news from 90 on, once for each time it is renewed, and never by an old figure", () => {
	const lines = [
		line("a", [win(300, 91, { resetsAt: NOW + 3_600_000 }), win(10_080, 89)], { at: NOW }),
		line("b", [win(300, 99, { resetsAt: NOW - 1 }), win(10_080, 97, { resetsAt: 0 })], { at: NOW }),
		line("c", [win(300, 99)], { at: NOW - STALE_MS - 1 }),
		line("d", [win(300, 99)], { at: 0, state: "waiting" }),
	];
	assert.deepEqual(
		runningOut(lines, NOW).map(({ line, window }) => `${line.id} ${window.minutes}`),
		["a 300", "b 10080"],
	);
	const markOf = (resetsAt: number) =>
		runningOut([line("a", [win(300, 95, { resetsAt })], { at: NOW })], NOW)[0]!.mark;
	assert.equal(markOf(NOW + 7_200_000), markOf(NOW + 7_200_000 + 1_500), "told a little differently");
	assert.ok(markOf(NOW + 7_200_000 + 18_000_000) > markOf(NOW + 7_200_000));
});
