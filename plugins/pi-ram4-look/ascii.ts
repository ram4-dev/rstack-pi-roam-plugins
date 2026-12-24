/** From nothing to full, by how much ink a character has in JetBrains Mono. */
const INK = " .·:-=+*#";

/** A square's own grain, the same at every frame: hills of one tone would read as steps. */
const grain = (x: number, y: number) => {
	const wave = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
	return wave - Math.floor(wave);
};

/** Hills of characters, `columns` × `rows`, as they are `seconds` into their slow way. */
export function hills(columns: number, rows: number, seconds: number): string {
	const heights = Array.from(
		{ length: columns },
		(_, x) =>
			rows *
			(0.42 +
				0.24 * Math.sin(x * 0.031 + seconds * 0.22) +
				0.13 * Math.sin(x * 0.083 - seconds * 0.31) +
				0.05 * Math.sin(x * 0.19 + seconds * 0.5)),
	);
	const lines: string[] = [];
	for (let y = rows - 1; y >= 0; y--) {
		let line = "";
		for (let x = 0; x < columns; x++) {
			const deep = ((heights[x] ?? 0) - y) / rows;
			const ink = deep <= 0 ? 0 : deep * 1.35 + (grain(x, y) - 0.5) * 0.32;
			line += INK[Math.max(0, Math.min(INK.length - 1, Math.round(ink * (INK.length - 1))))];
		}
		lines.push(line.trimEnd());
	}
	return lines.join("\n");
}
