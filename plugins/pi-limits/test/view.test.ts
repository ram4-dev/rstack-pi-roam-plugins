import assert from "node:assert/strict";
import { it } from "node:test";
import type { ProviderId } from "@earendil-works/pi-roam/v1/providers";
import type { AccountLimits, LimitWindow } from "../contract.ts";
import { reportOf } from "../report.ts";
import type { Hour } from "../store.ts";
import {
	type Chip,
	chipsOf,
	fit,
	hiddenWith,
	isHidden,
	levelOf,
	runningOut,
	STALE_MS,
	startsOf,
	topOf,
} from "../view.ts";

const NOW = 1_800_000_000_000;
const win = (minutes: number, percent: number, more: Partial<LimitWindow> = {}): LimitWindow => ({
	...{ minutes, percent, scope: "", resetsAt: NOW + 60_000 },
	...more,
});
const line = (provider: string, windows: LimitWindow[], more: Partial<AccountLimits> = {}): AccountLimits => ({
	...{ id: provider, family: provider, account: "known", providers: [provider as ProviderId] },
	...{ kind: "k" as AccountLimits["kind"], name: provider, hint: "", places: [{ machine: "", reached: true }] },
	...{ state: "ok", why: "none", documented: true, at: NOW, windows },
	...more,
});
const only = (each: AccountLimits): Chip => chipsOf([each], [], NOW)[0]!;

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

it("what tells no limit, or is off, takes no room in the bar", () => {
	const lines = [
		line("a", [win(300, 5)]),
		line("b", [], { state: "silent", why: "noReport", at: 0 }),
		line("c", [], { state: "failed", why: "signIn", at: 0 }),
		line("d", [win(300, 9)], { state: "failed", why: "offline", at: NOW - STALE_MS - 1 }),
		line("e", [win(300, 9)], { state: "failed", why: "offline" }),
		line("f", [], { state: "waiting", at: 0 }),
	];
	const chips = chipsOf(lines, [], NOW);
	assert.deepEqual(
		chips.map((chip) => chip.line.id),
		["a", "e", "f"],
	);
	assert.equal(chips[1]!.stale, false, "what it said a moment ago still holds");
});

it("those that don't say whose they are: one, and none beside a known account", () => {
	const some = [
		line("x", [win(300, 5)], { id: "x@1", family: "f", account: "unknown" }),
		line("x", [win(300, 70)], { id: "x@2", family: "f", account: "unknown" }),
	];
	const ids = (lines: AccountLimits[]) => chipsOf(lines, [], NOW).map((chip) => chip.line.id);
	assert.deepEqual(ids(some), ["x@2"]);
	assert.deepEqual(ids([...some, line("f:1", [win(300, 1)], { family: "f" })]), ["f:1"]);
});

it("what was hidden by its provider stays hidden, and one of its accounts can come back alone", () => {
	const of = (id: string, ...providers: string[]) => line(id, [win(300, 5)], { providers: providers as ProviderId[] });
	const [one, two, both] = [of("f:1", "codex"), of("f:2", "codex"), of("f:3", "codex", "pi")];
	const rows = [one!, two!, both!];
	const shown = (hidden: string[]) => rows.filter((row) => !isHidden(row, hidden)).map(({ id }) => id);
	assert.deepEqual(shown(["codex"]), ["f:3"], "one that is also of a provider in sight is in sight");
	const back = hiddenWith(["codex", "other"], rows, one!, true);
	assert.deepEqual(
		[shown(back), back],
		[
			["f:1", "f:3"],
			["other", "f:2"],
		],
	);
	assert.deepEqual(shown(hiddenWith(back, rows, both!, false)), ["f:1"]);
	const asking = line("f:", [], { account: "asking", state: "waiting", providers: ["codex" as ProviderId] });
	assert.deepEqual([isHidden(asking, ["f:2"]), isHidden(asking, [])], [true, false]);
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
		return `${shown.map(({ chip, both }) => `${chip.line.id}${both ? "+" : ""}`).join(" ")} ${rest}`;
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
