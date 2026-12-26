// What services only tell: put aside here, and of what several say about the same, once. Plain data, the same for the list
// and for the bar's number.

import type { Put } from "./kept.ts";
import type { SourceAnswer, SourceRow } from "./source.web.ts";

export type Given = Readonly<Record<string, SourceAnswer>>;
/** `same`: the rows of other services that this one stands for; done with it, they are too. */
export type Told = SourceRow & { readonly same?: readonly Put[] };

export const putOf = (source: string, { id, at, mark = at }: SourceRow): Put => ({ key: `${source} ${id}`, at: mark });

/** `answer` of `source`, with what was put aside asking for nothing. `note`: said of those that are still open. */
export function quieted(source: string, answer: SourceAnswer, aside: readonly Put[], note?: string): SourceAnswer {
	const kept = new Map(aside.map(({ key, at }) => [key, at]));
	const rows = answer.rows.map((row): SourceRow => {
		const { key, at } = putOf(source, row);
		if ((kept.get(key) ?? Number.NEGATIVE_INFINITY) < at) return row;
		const { why: _why, reason: _reason, ...rest } = row;
		return {
			...{ ...rest, waits: false, unread: 0, acts: [], also: ["unread"] },
			...(note === undefined ? {} : { note }),
		};
	});
	const count = (all: readonly SourceRow[]) => all.filter(({ waits }) => waits).length;
	return { ...answer, rows, waits: answer.waits - count(answer.rows) + count(rows) };
}

const rankIn = (order: readonly string[]) => (source: string) =>
	order.includes(source) ? order.indexOf(source) : order.length;
/** Without what one that is still `starting` could say better, so that no row turns into another. */
function settled(given: Given, order: readonly string[], starting: readonly string[]): Given {
	const missing = order.findIndex((source) => starting.includes(source));
	if (missing < 0) return given;
	const rank = rankIn(order);
	return Object.fromEntries(
		Object.entries(given).map(([source, answer]) => {
			if (rank(source) <= missing) return [source, answer];
			const rows = answer.rows.filter(({ about }) => about === undefined);
			const out = answer.rows.filter(({ about, waits }) => about !== undefined && waits).length;
			return [source, { ...answer, rows, waits: answer.waits - out }];
		}),
	);
}

/** Of several rows `about` the same, one: the first in `order` that waits, or the first. `starting`: who hasn't said yet. */
export function once(given: Given, order: readonly string[], starting: readonly string[] = []): Given {
	const answers = settled(given, order, starting);
	const rank = rankIn(order);
	const about = new Map<string, { source: string; row: SourceRow }[]>();
	for (const [source, { rows }] of Object.entries(answers))
		for (const row of rows)
			if (row.about !== undefined) about.set(row.about, [...(about.get(row.about) ?? []), { source, row }]);
	/** By the row that stands: the others; and all those that don't show. */
	const same = new Map<SourceRow, Put[]>();
	const out = new Set<SourceRow>();
	for (const all of about.values()) {
		// Two questions of one session are two: only one service gives way to another.
		if (new Set(all.map(({ source }) => source)).size < 2) continue;
		const [first] = all.toSorted(
			(a, b) => Number(b.row.waits) - Number(a.row.waits) || rank(a.source) - rank(b.source) || b.row.at - a.row.at,
		);
		const others = all.filter(({ source }) => source !== first!.source);
		for (const { row } of others) out.add(row);
		same.set(
			first!.row,
			others.map(({ source, row }) => putOf(source, row)),
		);
	}
	if (out.size === 0) return answers;
	return Object.fromEntries(
		Object.entries(answers).map(([source, answer]) => {
			const gone = answer.rows.filter((row) => out.has(row));
			const rows = answer.rows.flatMap((row): Told[] => {
				if (out.has(row)) return [];
				const others = same.get(row);
				return [others === undefined ? row : { ...row, same: others }];
			});
			return [source, { ...answer, rows, waits: answer.waits - gone.filter(({ waits }) => waits).length }];
		}),
	);
}

/** A row alone, or several of one origin. */
export type Drawn<R> = { readonly key: string; readonly rows: readonly [R, ...R[]] };
/** How many of one origin are shown together. */
export const TOGETHER = 3;
/** Rows as they are drawn: alone, or those of a program that repeats itself, at the newest one's place. */
export function grouped<R extends SourceRow & { readonly source: string }>(
	rows: readonly R[],
	/** What keeps two of the same apart: their day. */
	apart: (row: R) => string = () => "",
): readonly Drawn<R>[] {
	const keyOf = (row: R) => (row.origin === undefined ? undefined : `${row.source} ${row.origin} ${apart(row)}`);
	const by = Map.groupBy(rows, keyOf);
	const drawn = new Set<string>();
	return rows.flatMap((row): Drawn<R>[] => {
		const key = keyOf(row);
		const all = key === undefined ? [] : by.get(key)!;
		if (key === undefined || all.length < TOGETHER) return [{ key: `${row.source} ${row.id}`, rows: [row] }];
		if (drawn.has(key)) return [];
		drawn.add(key);
		return [{ key, rows: all as [R, ...R[]] }];
	});
}

/** One that takes longer to say what it has keeps nothing of the others back. */
const PATIENT_MS = 5_000;
/** Since when each one is waited for, until it answers. */
export class Patience {
	readonly #since = new Map<string, number>();
	/** Those `starting`, of `all`. Gives how long until one more is no longer waited for, plus a little. */
	heard(all: readonly string[], starting: readonly string[], now: number): number | undefined {
		for (const id of all) {
			if (!starting.includes(id)) this.#since.delete(id);
			else if (!this.#since.has(id)) this.#since.set(id, now);
		}
		const left = this.waited(starting, now).map((id) => (this.#since.get(id) ?? now) + PATIENT_MS - now);
		return left.length === 0 ? undefined : Math.min(...left) + 1;
	}
	/** Which of those `starting` are still waited for. */
	waited(starting: readonly string[], now: number): string[] {
		return starting.filter((id) => id !== "" && now - (this.#since.get(id) ?? now) < PATIENT_MS);
	}
}
