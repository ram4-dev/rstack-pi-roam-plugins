// When an automation runs: pure and the same on the server and the page. Every time is a wall clock's in a named zone,
// so 09:00 stays 09:00 over a change of the clocks. An hour the clocks skip runs as soon as they have moved; one they
// repeat runs once. A cron whose hour is `*` follows real time instead: it neither skips nor doubles an hour.

import { arr, int, lit, obj, type Static, str, union } from "@earendil-works/pi-roam/v1";

const Clock = str({ pattern: "^([01]\\d|2[0-3]):[0-5]\\d$" });
/** 1 is Monday, 7 is Sunday. */
const Weekday = int({ min: 1, max: 7 });

/** What starts a run by itself. Kinds that aren't a time (a label, a webhook, a limit reset) join this union. */
export const When = union([
	obj({ kind: lit("once"), at: str({ pattern: "^\\d{4}-\\d{2}-\\d{2}T([01]\\d|2[0-3]):[0-5]\\d$" }), zone: str() }),
	/** `from`: the instant the count starts. */
	obj({ kind: lit("every"), minutes: int({ min: 1, max: 60 * 24 * 366 }), from: int(), zone: str() }),
	obj({ kind: lit("weekly"), days: arr(Weekday, { min: 1, max: 7 }), time: Clock, zone: str() }),
	obj({ kind: lit("cron"), expression: str({ min: 9, max: 200 }), zone: str() }),
]);
export type When = Static<typeof When>;

export type Wall = { y: number; mo: number; d: number; h: number; mi: number };

const formats = new Map<string, Intl.DateTimeFormat>();
function formatOf(zone: string): Intl.DateTimeFormat {
	let format = formats.get(zone);
	if (format === undefined) {
		format = new Intl.DateTimeFormat("en-US", {
			timeZone: zone,
			hourCycle: "h23",
			year: "numeric",
			month: "numeric",
			day: "numeric",
			hour: "numeric",
			minute: "numeric",
			second: "numeric",
		});
		formats.set(zone, format);
	}
	return format;
}

export function zoneKnown(zone: string): boolean {
	try {
		formatOf(zone);
		return true;
	} catch {
		return false;
	}
}

export function wallOf(at: number, zone: string): Wall {
	const parts: Record<string, number> = {};
	for (const { type, value } of formatOf(zone).formatToParts(at)) parts[type] = Number(value);
	const { year, month, day, hour, minute } = parts;
	return { y: year!, mo: month!, d: day!, h: hour!, mi: minute! };
}

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const utc = ({ y, mo, d, h, mi }: Wall) => Date.UTC(y, mo - 1, d, h, mi);
/** How far `zone`'s clock is ahead of UTC at `at`. */
const offset = (at: number, zone: string) => utc(wallOf(at, zone)) - Math.floor(at / MINUTE) * MINUTE;

/** The instants a clock in `zone` shows `wall`: one, two (the clocks went back) or none (they went forward). */
export function instantsOf(wall: Wall, zone: string): number[] {
	const plain = utc(wall);
	const offsets = new Set([offset(plain - DAY, zone), offset(plain + DAY, zone)]);
	return [...offsets]
		.map((ahead) => plain - ahead)
		.filter((at) => utc(wallOf(at, zone)) === plain)
		.sort((a, b) => a - b);
}

/** The one instant for `wall`: the first of two, and for a skipped one the same time counted from before the change. */
export function instantOf(wall: Wall, zone: string): number {
	return instantsOf(wall, zone)[0] ?? utc(wall) - offset(utc(wall) - DAY, zone);
}

export type Cron = {
	readonly minutes: readonly number[];
	readonly hours: readonly number[];
	readonly dates: readonly number[];
	readonly months: readonly number[];
	/** 0 is Sunday. */
	readonly days: readonly number[];
	readonly anyHour: boolean;
	readonly anyDate: boolean;
	readonly anyDay: boolean;
};

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

function field(text: string, min: number, max: number, names: readonly string[] = []): number[] | undefined {
	const numberOf = (word: string) => {
		const named = names.indexOf(word.toLowerCase());
		return named >= 0 ? named + min : /^\d+$/.test(word) ? Number(word) : Number.NaN;
	};
	const found = new Set<number>();
	for (const part of text.split(",")) {
		const [range, every, ...more] = part.split("/");
		if (range === undefined || range === "" || more.length > 0) return undefined;
		const step = every === undefined ? 1 : /^\d+$/.test(every) ? Number(every) : 0;
		if (step < 1) return undefined;
		let from = min;
		let to = max;
		if (range !== "*") {
			const [first, last, ...rest] = range.split("-");
			if (rest.length > 0) return undefined;
			from = numberOf(first!);
			to = last === undefined ? (every === undefined ? from : max) : numberOf(last);
		}
		if (!(from >= min && to <= max && from <= to)) return undefined;
		for (let value = from; value <= to; value += step) found.add(value);
	}
	return [...found].sort((a, b) => a - b);
}

/** The five fields of `expression`; `undefined`: it is no cron. */
export function parseCron(expression: string): Cron | undefined {
	const texts = expression.trim().split(/\s+/);
	if (texts.length !== 5) return undefined;
	const [minute, hour, date, month, day] = texts as [string, string, string, string, string];
	const minutes = field(minute, 0, 59);
	const hours = field(hour, 0, 23);
	const dates = field(date, 1, 31);
	const months = field(month, 1, 12, MONTHS);
	// 7 is Sunday too.
	const days = field(day, 0, 7, DAYS);
	if (
		minutes === undefined ||
		hours === undefined ||
		dates === undefined ||
		months === undefined ||
		days === undefined
	)
		return undefined;
	return {
		minutes,
		hours,
		dates,
		months,
		days: [...new Set(days.map((each) => each % 7))].sort((a, b) => a - b),
		anyHour: hour.startsWith("*"),
		anyDate: date.startsWith("*"),
		anyDay: day.startsWith("*"),
	};
}

/** Whether cron runs on this date: with both a date and a weekday given, either is enough, as in every cron. */
function onDate(cron: Cron, y: number, mo: number, d: number): boolean {
	if (!cron.months.includes(mo)) return false;
	const date = cron.dates.includes(d);
	const day = cron.days.includes(new Date(Date.UTC(y, mo - 1, d)).getUTCDay());
	return cron.anyDate || cron.anyDay ? date && day : date || day;
}

/** Eight years: a 29th of February is never further. */
const FURTHEST_DAYS = 366 * 8;

function* cronAfter(cron: Cron, zone: string, after: number): Generator<number> {
	const start = wallOf(after, zone);
	const first = Date.UTC(start.y, start.mo - 1, start.d);
	let last = after;
	for (let day = 0; day < FURTHEST_DAYS; day++) {
		const date = new Date(first + day * DAY);
		const [y, mo, d] = [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()];
		if (!onDate(cron, y, mo, d)) continue;
		const instants = cron.hours.flatMap((h) =>
			cron.minutes.flatMap((mi) => {
				const wall = { y, mo, d, h, mi };
				return cron.anyHour ? instantsOf(wall, zone) : [instantOf(wall, zone)];
			}),
		);
		for (const at of instants.sort((a, b) => a - b))
			if (at > last) {
				last = at;
				yield at;
			}
	}
}

function* times(when: When, after: number): Generator<number> {
	switch (when.kind) {
		case "once": {
			const [y, mo, d, h, mi] = when.at.split(/[-T:]/).map(Number) as [number, number, number, number, number];
			const at = instantOf({ y, mo, d, h, mi }, when.zone);
			if (at > after) yield at;
			return;
		}
		case "every": {
			const step = when.minutes * MINUTE;
			let at = when.from + Math.max(1, Math.floor((after - when.from) / step) + 1) * step;
			for (; ; at += step) yield at;
		}
		case "weekly": {
			const [h, mi] = when.time.split(":").map(Number) as [number, number];
			const cron = {
				minutes: [mi],
				hours: [h],
				dates: [],
				months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
				days: when.days.map((day) => day % 7),
				anyHour: false,
				anyDate: false,
				anyDay: false,
			};
			yield* cronAfter(cron, when.zone, after);
			return;
		}
		case "cron": {
			const cron = parseCron(when.expression);
			if (cron !== undefined) yield* cronAfter(cron, when.zone, after);
		}
	}
}

/** The next `count` runs after `after`; fewer when there are no more. */
export function nextRuns(when: When, after: number, count: number): number[] {
	const found: number[] = [];
	if (!zoneKnown(when.zone)) return found;
	for (const at of times(when, after)) {
		found.push(at);
		if (found.length === count) break;
	}
	return found;
}

/** The fewest minutes between two runs in a row; `Infinity`: it runs once at most. */
export function shortestGap(when: When): number {
	switch (when.kind) {
		case "once":
			return Number.POSITIVE_INFINITY;
		case "every":
			return when.minutes;
		case "weekly":
			return 24 * 60;
		case "cron": {
			const cron = parseCron(when.expression);
			if (cron === undefined) return Number.POSITIVE_INFINITY;
			const times = cron.hours.flatMap((h) => cron.minutes.map((mi) => h * 60 + mi)).sort((a, b) => a - b);
			// From the day's last to the next day's first too.
			const wrapped = [...times, times[0]! + 24 * 60];
			return Math.min(...wrapped.slice(1).map((time, at) => time - wrapped[at]!));
		}
	}
}

/** `2026-12-24T09:00-03:00`: a time as an agent reads it, on the clock of `zone`. */
export function stamp(at: number, zone: string): string {
	const { y, mo, d, h, mi } = wallOf(at, zone);
	const two = (n: number) => String(n).padStart(2, "0");
	const ahead = Math.round(offset(at, zone) / MINUTE);
	const zoned = `${ahead < 0 ? "-" : "+"}${two(Math.floor(Math.abs(ahead) / 60))}:${two(Math.abs(ahead) % 60)}`;
	return `${y}-${two(mo)}-${two(d)}T${two(h)}:${two(mi)}${zoned}`;
}
