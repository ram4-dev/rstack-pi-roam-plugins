// What the bar and the panel show of the limits, apart from how they draw it.
import { type LimitWindow, type ProviderLimits, WEEK_MINUTES } from "./contract.ts";

/** An answer older than this is old: twice what the slowest is asked at, and a little. */
export const STALE_MS = 45 * 60_000;

export type Level = "calm" | "near" | "reached";
export const levelOf = (percent: number): Level => (percent >= 95 ? "reached" : percent >= 80 ? "near" : "calm");

/** A window whose time to renew went by says nothing any more. */
export const isOver = ({ resetsAt }: LimitWindow, now: number): boolean => resetsAt > 0 && resetsAt <= now;
export const isStale = ({ state, at }: ProviderLimits, now: number): boolean =>
	at > 0 && (state === "failed" || now - at > STALE_MS);

/** A provider as the bar shows it: its lines (one, or one for each machine that tells) as one. */
export type Chip = {
	readonly line: ProviderLimits;
	/** The short window and the weekly one, as far as it has them; a monthly one when it has no other. */
	readonly windows: readonly LimitWindow[];
	readonly level: Level;
	readonly stale: boolean;
};

const mostOf = (windows: readonly LimitWindow[]) =>
	windows.length === 0 ? undefined : windows.reduce((a, b) => (b.percent > a.percent ? b : a));
const loadOf = ({ windows }: Chip): number => mostOf(windows)?.percent ?? -1;

export function chipsOf(lines: readonly ProviderLimits[], hidden: readonly string[], now: number): Chip[] {
	const groups = new Map<string, ProviderLimits[]>();
	// A harness that no machine has is nobody's provider yet: only the panel names it.
	for (const line of lines)
		if (!hidden.includes(line.provider) && line.why !== "notInstalled")
			groups.set(line.provider, [...(groups.get(line.provider) ?? []), line]);
	const all = [...groups.values()].map((group) => {
		const chips = group.map((line) => chipOf(line, now));
		// Of a harness on many machines, the one with least left; else whichever has something to say.
		return chips.reduce((a, b) => (loadOf(b) > loadOf(a) || (loadOf(b) === loadOf(a) && rank(b) > rank(a)) ? b : a));
	});
	// Those that tell a limit first, each kind in its own order.
	return [...all.filter(tells), ...all.filter((chip) => !tells(chip))];
}
const tells = ({ windows }: Chip) => windows.length > 0;
const rank = ({ line }: Chip) => ["failed", "silent", "waiting", "ok"].indexOf(line.state);

function chipOf(line: ProviderLimits, now: number): Chip {
	const live = line.windows.filter((window) => !isOver(window, now));
	// Of everything first; one of a model only when it is all there is, or what is about to run out.
	const whole = live.filter(({ scope }) => scope === "");
	const all = whole.length > 0 ? whole : live;
	const short = mostOf(all.filter(({ minutes }) => minutes < WEEK_MINUTES));
	const weekly = mostOf(
		live.filter(
			({ minutes, scope, percent }) =>
				minutes === WEEK_MINUTES && (scope === "" || percent >= 80 || whole.length === 0),
		),
	);
	const longer = mostOf(all.filter(({ minutes }) => minutes > WEEK_MINUTES));
	const shown = [short, weekly].filter((window) => window !== undefined);
	return {
		line,
		windows: shown.length > 0 ? shown : longer === undefined ? [] : [longer],
		level: levelOf(mostOf(live)?.percent ?? 0),
		stale: isStale(line, now),
	};
}

/** How much of each chip the bar has room for: both windows, the fullest one, or none (counted in `rest`). */
export type Fit = { readonly chips: readonly { readonly chip: Chip; readonly both: boolean }[]; readonly rest: number };

/** Widths in the bar's type: a chip's mark and its gaps, a letter, its warning, the count of the rest, the padding. */
const MARK_PX = 36;
const LETTER_PX = 6.6;
const WARNING_PX = 20;
const REST_PX = 30;
const PADDING_PX = 12;

/**
 * Fits `chips` in `room` pixels, keeping their order: first the calmest say less (one window instead of two, a dash for no limit), then the
 * calmest are only counted. One always shows.
 */
export function fit(chips: readonly Chip[], room: number, textOf: (chip: Chip, both: boolean) => string): Fit {
	const shown = chips.map((chip) => ({ chip, both: true }));
	const width = () =>
		shown.reduce(
			(sum, { chip, both }) =>
				sum + MARK_PX + textOf(chip, both).length * LETTER_PX + (chip.level === "calm" ? 0 : WARNING_PX),
			PADDING_PX,
		) + (shown.length < chips.length ? REST_PX : 0);
	const calmest = (all: readonly { chip: Chip; both: boolean }[]) =>
		all.reduce((a, b) => (loadOf(b.chip) <= loadOf(a.chip) ? b : a));
	while (width() > room) {
		const wide = shown.filter(({ both, chip }) => both && chip.windows.length !== 1);
		const silent = wide.filter(({ chip }) => !tells(chip));
		if (silent.length > 0) for (const each of silent) each.both = false;
		else if (wide.length > 0) calmest(wide).both = false;
		else if (shown.length > 1) shown.splice(shown.indexOf(calmest(shown)), 1);
		else break;
	}
	return { chips: shown, rest: chips.length - shown.length };
}
/** The window a chip shows when it has room for one. */
export const fullest = ({ windows }: Chip): LimitWindow | undefined => mostOf(windows);

export type Period = "today" | "week" | "month";
const DAYS: Readonly<Record<Period, number>> = { today: 1, week: 7, month: 30 };
/** Where each bar of the chart begins: today's hours, or the days, in the reader's own zone. */
export function startsOf(period: Period, now: number): number[] {
	const day = (back: number) => {
		const date = new Date(now);
		return new Date(date.getFullYear(), date.getMonth(), date.getDate() - back).getTime();
	};
	if (period !== "today") return Array.from({ length: DAYS[period] }, (_, i) => day(DAYS[period] - 1 - i));
	return Array.from({ length: 24 }, (_, hour) => {
		const date = new Date(day(0));
		return new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour).getTime();
	});
}
/** The chart's top: 1, 2 or 5 and zeros, at or above `most`. */
export function topOf(most: number): number {
	if (most <= 0) return 1;
	const unit = 10 ** Math.floor(Math.log10(most));
	return [1, 2, 5, 10].map((step) => step * unit).find((top) => top >= most)!;
}

/** From where a limit is news. */
export const NEWS_AT = 90;
const HOUR_MS = 3_600_000;
export type RunningOut = {
	readonly line: ProviderLimits;
	readonly window: LimitWindow;
	/** The same until it is renewed, though its provider tells the second a little differently each time. */
	readonly mark: number;
};
/** What is about to run out now. */
export const runningOut = (lines: readonly ProviderLimits[], now: number): RunningOut[] =>
	lines
		.filter((line) => line.at > 0 && !isStale(line, now))
		.flatMap((line) =>
			line.windows
				.filter((window) => window.percent >= NEWS_AT && !isOver(window, now))
				.map((window) => ({ line, window, mark: Math.round(window.resetsAt / HOUR_MS) * HOUR_MS })),
		);
