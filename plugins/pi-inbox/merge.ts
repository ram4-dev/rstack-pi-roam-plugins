import type { SourceAnswer, SourceRow } from "./source.web.ts";

export type Row = SourceRow & { readonly source: string };
/**
 * The services' newest rows as one list, newest first. A service that has more may have older rows between those of
 * another: nothing is shown from before the oldest one it gave, until it gives more. So each is asked for `limit`, and
 * at least `limit` show, however busy one of them is.
 */
export function merged(answers: Readonly<Record<string, Pick<SourceAnswer, "rows" | "more">>>): {
	readonly rows: readonly Row[];
	readonly more: boolean;
} {
	const all = Object.entries(answers);
	const floor = Math.max(
		...all.flatMap(([, { more, rows }]) => (more && rows.length > 0 ? [Math.min(...rows.map(({ at }) => at))] : [])),
		Number.NEGATIVE_INFINITY,
	);
	const rows = all
		.flatMap(([source, answer]) => answer.rows.map((row) => ({ ...row, source })))
		.filter(({ at }) => at >= floor)
		.sort((a, b) => b.at - a.at || (a.source + a.id < b.source + b.id ? -1 : 1));
	return { rows, more: all.some(([, { more }]) => more) };
}
