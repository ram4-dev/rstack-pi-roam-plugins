/** Two texts line by line: what stayed, went and came, in the order of reading. */
export type DiffLine = { readonly kind: "same" | "in" | "out"; readonly text: string };

/** Past this many pairs of lines what differs is told as one block out and one in. */
const PAIRS_MAX = 4_000_000;

export function lineDiff(before: string, after: string): DiffLine[] {
	const a = before === "" ? [] : before.split("\n");
	const b = after === "" ? [] : after.split("\n");
	let start = 0;
	while (start < a.length && start < b.length && a[start] === b[start]) start++;
	let end = 0;
	while (end < a.length - start && end < b.length - start && a.at(-1 - end) === b.at(-1 - end)) end++;
	const as = (kind: DiffLine["kind"]) => (text: string) => ({ kind, text });
	return [
		...a.slice(0, start).map(as("same")),
		...middle(a.slice(start, a.length - end), b.slice(start, b.length - end)),
		...a.slice(a.length - end).map(as("same")),
	];
}

function middle(a: readonly string[], b: readonly string[]): DiffLine[] {
	if (a.length * b.length > PAIRS_MAX || a.length === 0 || b.length === 0)
		return [
			...a.map((text) => ({ kind: "out" as const, text })),
			...b.map((text) => ({ kind: "in" as const, text })),
		];
	// The longest run of lines both have in order, from each pair of places on.
	const width = b.length + 1;
	const best = new Uint32Array((a.length + 1) * width);
	for (let i = a.length - 1; i >= 0; i--)
		for (let j = b.length - 1; j >= 0; j--)
			best[i * width + j] =
				a[i] === b[j]
					? best[(i + 1) * width + j + 1]! + 1
					: Math.max(best[(i + 1) * width + j]!, best[i * width + j + 1]!);
	const all: DiffLine[] = [];
	let i = 0;
	let j = 0;
	while (i < a.length || j < b.length) {
		if (i < a.length && j < b.length && a[i] === b[j]) {
			all.push({ kind: "same", text: a[i++]! });
			j++;
		} else if (j === b.length || (i < a.length && best[(i + 1) * width + j]! >= best[i * width + j + 1]!))
			all.push({ kind: "out", text: a[i++]! });
		else all.push({ kind: "in", text: b[j++]! });
	}
	return all;
}
