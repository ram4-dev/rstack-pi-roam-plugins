// What was said of each conversation, over what its service says. Plain data, the same for the list and for the number in
// the bar: one that isn't known, or got something later, stays as its service has it.

import type { Errand } from "./errand-contract.ts";
import type { SourceAnswer, SourceRow } from "./source.web.ts";

/** Whose messages are sorted: people's, and programs' that write as people do. */
export const SORTED: ReadonlySet<string> = new Set(["mail", "whatsapp"]);
export type Said = {
	readonly source: string;
	readonly conversation: string;
	readonly at: number;
	readonly important: boolean;
	readonly said: string;
	/** An agent has it (errand.tsx), read or not: the person said so, and it wins over whatever else is known. */
	readonly firm?: true;
	/** Of one that matters: to draw it where its service has more than it gives. */
	readonly row?:
		| { readonly who: string; readonly subject: string; readonly start: string; readonly group: boolean }
		| undefined;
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
		if (verdict === undefined || (row.unread === 0 && verdict.firm !== true)) return row;
		// With something later, only that it matters is still so.
		if (row.at > verdict.at && !verdict.important)
			return verdict.firm === true ? { ...row, note: words(verdict.said) } : row;
		const { why: _why, reason: _reason, first: _first, ...shown } = row;
		// What an agent has is read here, wherever it is of.
		const { href: _href, ...inside } = shown;
		const rest = verdict.firm === true ? inside : shown;
		if (!verdict.important)
			// Said also of what it takes out: nothing goes without a word.
			return row.waits || verdict.firm === true
				? { ...rest, waits: false, note: words(verdict.said || "not") }
				: row;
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
	// However many came after it, one that matters is there: from what was said of it, if its service gives no more.
	const given = new Set([...there, ...unread.rows.map(({ id }) => id)]);
	const far = [...verdicts.values()].flatMap((verdict): SourceRow[] => {
		const { row, conversation: id, at } = verdict;
		if (!verdict.important || verdict.source !== source || row === undefined || given.has(id)) return [];
		if (!unread.more && verdict.firm !== true) return [];
		return [
			{
				...{
					id,
					who: row.who,
					person: "",
					group: row.group,
					start: row.start,
					at,
					unread: 1,
					waits: true,
					muted: false,
				},
				...(row.subject === "" ? {} : { subject: row.subject }),
				...{ why: "direct", reason: words(verdict.said), acts: ["done"], also: ["read"] },
			},
		];
	});
	raised.push(...far);
	return {
		...{ ...answer, ...less, waits: answer.waits - out + raised.length },
		rows: [...rows.filter(({ waits }) => waits), ...raised].sort((a, b) => b.at - a.at),
	};
}

/** What the person gave to an agent, over what sorting says: with whoever has it, it asks for nothing until it ends. */
export function withErrands(verdicts: Verdicts | undefined, errands: readonly Errand[]): Verdicts | undefined {
	const mine = errands.filter(({ state, seen }) => state !== "starting" && !seen);
	if (mine.length === 0) return verdicts;
	return new Map([
		...(verdicts ?? []),
		...mine.map((errand): [string, Said] => {
			const { source, conversation, state, name, at, ended, who, subject } = errand;
			const working = state === "working";
			return [
				`${source} ${conversation}`,
				{
					...{ source, conversation, important: !working, firm: true, said: `${state} ${name}` },
					at: working ? at : ended,
					row: { who, subject, start: "", group: false },
				},
			];
		}),
	]);
}
