import assert from "node:assert/strict";
import { it } from "node:test";
import { nextRuns, parseCron, type When } from "../schedule.ts";

const next = (when: When, after: string, count = 3) =>
	nextRuns(when, Date.parse(after), count).map((at) => new Date(at).toISOString().slice(0, 16));
const BA = "America/Argentina/Buenos_Aires";
const NY = "America/New_York";
const cron = (expression: string, zone = BA): When => ({ kind: "cron", expression, zone });

it("runs at the hour of its own zone", () => {
	assert.deepEqual(next({ kind: "weekly", days: [1, 2, 3, 4, 5], time: "09:00", zone: BA }, "2026-12-24T12:00:00Z"), [
		"2026-12-25T12:00",
		"2026-12-28T12:00",
		"2026-12-29T12:00",
	]);
	assert.deepEqual(next({ kind: "once", at: "2026-12-24T18:00", zone: BA }, "2026-12-24T12:00:00Z"), [
		"2026-12-24T21:00",
	]);
	assert.deepEqual(next({ kind: "once", at: "2026-12-24T18:00", zone: BA }, "2026-12-24T21:00:00Z"), []);
});

it("counts an interval from its start, never the ones gone by", () => {
	const every: When = { kind: "every", minutes: 90, from: Date.parse("2026-12-24T00:00:00Z"), zone: BA };
	assert.deepEqual(next(every, "2026-12-24T10:00:00Z", 2), ["2026-12-24T10:30", "2026-12-24T12:00"]);
});

it("runs once when the clocks skip its hour or repeat it", () => {
	const at = (time: string): When => ({ kind: "weekly", days: [1, 2, 3, 4, 5, 6, 7], time, zone: NY });
	// 8 March 2026: 02:00 to 03:00 doesn't exist. 1 November: 01:00 to 02:00 twice.
	assert.deepEqual(next(at("02:30"), "2026-03-07T12:00:00Z", 2), ["2026-03-08T07:30", "2026-03-09T06:30"]);
	assert.deepEqual(next(at("01:30"), "2026-11-01T00:00:00Z", 2), ["2026-11-01T05:30", "2026-11-02T06:30"]);
	assert.deepEqual(next(at("09:00"), "2026-03-07T12:00:00Z", 2), ["2026-03-07T14:00", "2026-03-08T13:00"]);
});

it("keeps an hourly cron hourly over a change of the clocks", () => {
	assert.deepEqual(next(cron("0 * * * *", NY), "2026-11-01T04:30:00Z", 3), [
		"2026-11-01T05:00",
		"2026-11-01T06:00",
		"2026-11-01T07:00",
	]);
	assert.deepEqual(next(cron("0 * * * *", NY), "2026-03-08T05:30:00Z", 3), [
		"2026-03-08T06:00",
		"2026-03-08T07:00",
		"2026-03-08T08:00",
	]);
});

it("reads cron as cron does", () => {
	assert.deepEqual(next(cron("*/20 9-10 * * mon"), "2026-12-24T12:00:00Z", 4), [
		"2026-12-28T12:00",
		"2026-12-28T12:20",
		"2026-12-28T12:40",
		"2026-12-28T13:00",
	]);
	// A date and a weekday: either.
	assert.deepEqual(next(cron("0 9 1 * 5"), "2026-12-26T00:00:00Z", 2), ["2027-01-01T12:00", "2027-01-08T12:00"]);
	assert.deepEqual(next(cron("0 0 29 2 *"), "2026-12-26T00:00:00Z", 1), ["2028-02-29T03:00"]);
	assert.deepEqual(next(cron("0 0 31 2 *"), "2026-12-26T00:00:00Z", 1), []);
	for (const wrong of [
		"",
		"* * * *",
		"60 * * * *",
		"* 24 * * *",
		"5-1 * * * *",
		"*/0 * * * *",
		"a * * * *",
		"1,, * * * *",
	])
		assert.equal(parseCron(wrong), undefined, wrong);
});
