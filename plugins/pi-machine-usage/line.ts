// A chart's drawing: a line and what is under it, for each stretch with data. Where there is none, nothing is drawn.
import type { Line } from "./contract.ts";

/** Paths in a box a unit wide per column and 100 high; a column alone is a short flat line. */
export function pathsOf(line: Line): { readonly line: string; readonly area: string } {
	let stroke = "";
	let area = "";
	for (let from = 0; from < line.length; from++) {
		if (line[from] === null) continue;
		let to = from;
		while (to + 1 < line.length && line[to + 1] !== null) to++;
		const y = (at: number) => 100 - line[at]!;
		let points = `${from} ${y(from)}`;
		for (let at = from; at <= to; at++) points += `L${at + 0.5} ${y(at)}`;
		points += `L${to + 1} ${y(to)}`;
		stroke += `M${points}`;
		area += `M${from} 100L${points}L${to + 1} 100Z`;
		from = to;
	}
	return { line: stroke, area };
}

/** What a chart says in words; `undefined`: it has no data. */
export function figuresOf(line: Line) {
	const known = line.filter((value) => value !== null);
	if (known.length === 0) return undefined;
	return {
		least: Math.min(...known),
		most: Math.max(...known),
		average: Math.round(known.reduce((sum, value) => sum + value, 0) / known.length),
		gaps: known.length < line.length,
	};
}
