// What the bar and the panel show of the limits, apart from how they draw it.
import { type AccountLimits, type LimitWindow, WEEK_MINUTES } from "./contract.ts";

/** An answer older than this is old: twice what the slowest is asked at, and a little. */
export const STALE_MS = 45 * 60_000;

export type Level = "calm" | "near" | "reached";
export const levelOf = (percent: number): Level => (percent >= 95 ? "reached" : percent >= 80 ? "near" : "calm");

/** A window whose time to renew went by says nothing any more. */
export const isOver = ({ resetsAt }: LimitWindow, now: number): boolean => resetsAt > 0 && resetsAt <= now;
/** What was told before its machines went off holds as long as any other. */
export const isStale = ({ state, why, at }: AccountLimits, now: number): boolean =>
	at > 0 && ((state === "failed" && why !== "offline") || now - at > STALE_MS);

/** Two accounts of one provider say whose each is. */
export const nameOf = ({ name, hint }: AccountLimits): string => (hint === "" ? name : `${name} ${hint}`);

/** Hidden itself, or with every provider it is of: what was hidden before accounts were told apart stays hidden. */
export const isHidden = ({ id, account, providers }: AccountLimits, hidden: readonly string[]): boolean =>
	hidden.includes(id) ||
	providers.every((provider) => hidden.includes(provider)) ||
	// Not known yet which of the family's it is: it may be the hidden one.
	(account === "asking" && hidden.some((each) => each.startsWith(id)));

/** What is hidden once `row` is shown or hidden: showing one of a hidden provider leaves its others as they were. */
export function hiddenWith(
	hidden: readonly string[],
	rows: readonly AccountLimits[],
	row: AccountLimits,
	visible: boolean,
): string[] {
	if (!visible) return [...new Set([...hidden, row.id])];
	const next = hidden.filter((id) => id !== row.id && !(row.providers as readonly string[]).includes(id));
	const others = rows.filter((each) => each.id !== row.id && isHidden(each, hidden) && !isHidden(each, next));
	return [...next, ...others.map(({ id }) => id)];
}

/** An account as the bar shows it. */
export type Chip = {
	readonly line: AccountLimits;
	/** The short window and the weekly one, as far as it has them; a monthly one when it has no other. */
	readonly windows: readonly LimitWindow[];
	readonly level: Level;
	readonly stale: boolean;
};

const mostOf = (windows: readonly LimitWindow[]) =>
	windows.length === 0 ? undefined : windows.reduce((a, b) => (b.percent > a.percent ? b : a));
const loadOf = ({ windows }: Chip): number => mostOf(windows)?.percent ?? -1;

/**
 * Whether a row has something to say in the bar: a figure, or one on its way. One that tells no limit, a machine that is
 * off or signed out: only the panel names it.
 */
const speaks = (line: AccountLimits, now: number): boolean =>
	line.state === "waiting" || (line.at > 0 && !(line.why === "offline" && isStale(line, now)));

export function chipsOf(lines: readonly AccountLimits[], hidden: readonly string[], now: number): Chip[] {
	const speaking = lines.filter((line) => speaks(line, now));
	const known = new Set(speaking.filter(({ account }) => account === "known").map(({ family }) => family));
	const shown: Chip[] = [];
	// Of those that can't say whose they are, one for all of a family, and none beside an account that is known.
	const unknown = new Map<string, Chip>();
	for (const line of speaking) {
		if (isHidden(line, hidden)) continue;
		const chip = chipOf(line, now);
		if (line.account !== "unknown") shown.push(chip);
		else if (!known.has(line.family)) {
			const before = unknown.get(line.family);
			if (before === undefined || loadOf(chip) > loadOf(before)) unknown.set(line.family, chip);
		}
	}
	const all = [...shown, ...unknown.values()];
	return [...all.filter(tells), ...all.filter((chip) => !tells(chip))];
}
const tells = ({ windows }: Chip) => windows.length > 0;

function chipOf(line: AccountLimits, now: number): Chip {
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
 * Fits `chips` in `room` pixels, keeping their order: first the calmest say less (one window instead of two), then the calmest are only
 * counted. One always shows.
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
		const wide = shown.filter(({ both, chip }) => both && chip.windows.length > 1);
		if (wide.length > 0) calmest(wide).both = false;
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
	readonly line: AccountLimits;
	readonly window: LimitWindow;
	/** The same until it is renewed, though its provider tells the second a little differently each time. */
	readonly mark: number;
};
/** What is about to run out now. */
export const runningOut = (lines: readonly AccountLimits[], now: number): RunningOut[] =>
	lines
		.filter((line) => line.at > 0 && !isStale(line, now))
		.flatMap((line) =>
			line.windows
				.filter((window) => window.percent >= NEWS_AT && !isOver(window, now))
				.map((window) => ({ line, window, mark: Math.round(window.resetsAt / HOUR_MS) * HOUR_MS })),
		);
