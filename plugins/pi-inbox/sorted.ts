// What was said of each conversation, over what its service says. Plain data, the same for the list and for the number in
// the bar: one that isn't known, or got something later, stays as its service has it.

import type { SourceAnswer, SourceRow } from "./source.web.ts";

/** Whose messages are sorted: people's, and programs' that write as people do. */
export const SORTED: ReadonlySet<string> = new Set(["mail", "whatsapp"]);
export type Said = {
	readonly source: string;
	readonly conversation: string;
	readonly at: number;
	readonly important: boolean;
	readonly said: string;
};
export type Verdicts = ReadonlyMap<string, Said>;
export const verdictsOf = (all: readonly Said[]): Verdicts =>
	new Map(all.map((each) => [`${each.source} ${each.conversation}`, each]));

/** `words`: a reason in the person's language; `""`, that they said so. */
export function sortedBy(
	source: string,
	answer: SourceAnswer,
	verdicts: Verdicts,
	words: (said: string) => string,
	/** With an answer of only what waits: what isn't read, where there may be something to raise. */
	unread?: SourceAnswer,
): SourceAnswer {
	const over = (row: SourceRow): SourceRow => {
		const verdict = verdicts.get(`${source} ${row.id}`);
		if (verdict === undefined || row.unread === 0 || row.at > verdict.at) return row;
		const { why: _why, reason: _reason, first: _first, ...rest } = row;
		if (!verdict.important)
			// Said also of what it takes out: nothing goes without a word.
			return row.waits ? { ...rest, waits: false, note: words(verdict.said || "not") } : row;
		const acts = row.acts.includes("done") ? row.acts : (["done", ...row.acts] as const);
		return { ...rest, waits: true, why: "direct", reason: words(verdict.said), acts };
	};
	const rows = answer.rows.map(over);
	const out = answer.rows.filter((row, at) => row.waits && !rows[at]!.waits).length;
	const firsts = answer.firsts;
	const left = firsts?.rows.filter((row) => !over(row).waits);
	const less = {
		...(firsts === undefined || left === undefined
			? {}
			: { firsts: { count: firsts.count - (firsts.rows.length - left.length), rows: left } }),
	};
	if (unread === undefined) return { ...answer, rows, ...less };
	const there = new Set(answer.rows.map(({ id }) => id));
	const raised = unread.rows
		.filter((row) => !there.has(row.id) && !row.waits)
		.flatMap((row) => {
			const now = over(row);
			return now.waits ? [now] : [];
		});
	return {
		...{ ...answer, ...less, waits: answer.waits - out + raised.length },
		rows: [...rows.filter(({ waits }) => waits), ...raised].sort((a, b) => b.at - a.at),
	};
}
