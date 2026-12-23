// A GitHub file patch, read the same way by the server and the page: which lines a review comment may be on, their
// text, and where a comment's lines went in a newer patch.

export type Side = "LEFT" | "RIGHT";

export type DiffRow = {
	kind: "hunk" | "context" | "add" | "delete" | "meta";
	text: string;
	left?: number;
	right?: number;
	/** Which hunk the row is in, from 0. */
	hunk: number;
};

/** Lines `startLine` to `line` (both included) of one side of a file. */
export type Range = { path: string; side: Side; startLine: number; line: number };

/** The most lines one comment spans, and the most characters kept of each to find it again. */
export const RANGE_MAX = 100;
const QUOTE_LINE_MAX = 500;

/** The patch's rows, and whether every hunk had exactly the lines its header says. */
function read(patch: string): { rows: DiffRow[]; complete: boolean } {
	const lines = patch.split("\n");
	if (lines.at(-1) === "") lines.pop();
	let [left, right, leftCount, rightCount, hunk] = [0, 0, 0, 0, -1];
	let complete = true;
	const rows = lines.map((text): DiffRow => {
		const head = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(text);
		if (head) {
			if (leftCount > 0 || rightCount > 0) complete = false;
			left = Number(head[1]);
			leftCount = Number(head[2] ?? 1);
			right = Number(head[3]);
			rightCount = Number(head[4] ?? 1);
			if (![left, leftCount, right, rightCount].every(Number.isSafeInteger)) complete = false;
			hunk++;
			return { kind: "hunk", text, hunk };
		}
		if (text.startsWith("\\ No newline at end of file")) return { kind: "meta", text, hunk };
		if (text[0] === " " && leftCount > 0 && rightCount > 0) {
			leftCount--;
			rightCount--;
			return { kind: "context", text, left: left++, right: right++, hunk };
		}
		if (text[0] === "-" && leftCount > 0) {
			leftCount--;
			return { kind: "delete", text, left: left++, hunk };
		}
		if (text[0] === "+" && rightCount > 0) {
			rightCount--;
			return { kind: "add", text, right: right++, hunk };
		}
		leftCount = rightCount = 0;
		complete = false;
		return { kind: "meta", text, hunk };
	});
	return { rows, complete: complete && leftCount === 0 && rightCount === 0 };
}

/** The patch as rows to draw. Only lines inside a recognized hunk carry a number. */
export function parsePatch(patch: string): DiffRow[] {
	return read(patch).rows;
}

/** The row's number where a comment may start or end on `side`: GitHub takes removed lines on the left, the rest right. */
export function commentLine(row: DiffRow, side: Side): number | undefined {
	return side === "LEFT" ? (row.kind === "delete" ? row.left : undefined) : row.right;
}

const numberOn = (row: DiffRow, side: Side) => (side === "LEFT" ? row.left : row.right);

/** The first lines a comment ending at `line` may start at, that line included: the ones of its hunk above it. */
export function startsFor(rows: readonly DiffRow[], side: Side, line: number): number[] {
	const end = rows.find((row) => commentLine(row, side) === line);
	if (end === undefined) return [];
	return rows.flatMap((row) => {
		const at = row.hunk === end.hunk ? commentLine(row, side) : undefined;
		return at !== undefined && at <= line && line - at < RANGE_MAX ? [at] : [];
	});
}

/** The text of `range` in `patch`; `undefined` when a review comment can't be put there or the patch is cut. */
export function quoteOf(patch: string, { side, startLine, line }: Omit<Range, "path">): string[] | undefined {
	const { rows, complete } = read(patch);
	if (!complete || !startsFor(rows, side, line).includes(startLine)) return undefined;
	return textOf(rows, side, startLine, line);
}

function textOf(rows: readonly DiffRow[], side: Side, startLine: number, line: number): string[] {
	return rows.flatMap((row) => {
		const at = numberOn(row, side);
		return at !== undefined && at >= startLine && at <= line ? [row.text.slice(1, QUOTE_LINE_MAX + 1)] : [];
	});
}

/** Where `quote` is in a newer `patch`: the same lines if they still say it, else the one other place that does. */
export function relocate(
	patch: string,
	{ side, startLine, line }: Omit<Range, "path">,
	quote: readonly string[],
): { startLine: number; line: number } | undefined {
	const { rows, complete } = read(patch);
	if (!complete) return undefined;
	const span = line - startLine;
	const found = rows.flatMap((row) => {
		const start = commentLine(row, side);
		if (start === undefined || !startsFor(rows, side, start + span).includes(start)) return [];
		const text = textOf(rows, side, start, start + span);
		return text.length === quote.length && text.every((each, index) => each === quote[index]) ? [start] : [];
	});
	const start = found.includes(startLine) ? startLine : found.length === 1 ? found[0] : undefined;
	return start === undefined ? undefined : { startLine: start, line: start + span };
}
