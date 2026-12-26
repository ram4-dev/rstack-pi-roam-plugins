import type { View } from "./contract.ts";

/** One for each type, by its place among those of the battle; white is read on all of them (`test/types.test.ts`). */
export const COLORS = [
	...["#6d6a62", "#a33a2c", "#5668b3", "#8a3fa0", "#8a5a22", "#74642c"],
	...["#4c7a24", "#5d4a8c", "#4f6676", "#b8440f", "#2765c0", "#2f7a32"],
	...["#8a6200", "#bb2f68", "#20757c", "#5b3fd6", "#51443c", "#a83f86"],
] as const;

export function colorOf(type: string, types: View["types"]): string {
	const place = types.findIndex((each) => each.type === type);
	return COLORS[Math.max(0, place) % COLORS.length]!;
}
