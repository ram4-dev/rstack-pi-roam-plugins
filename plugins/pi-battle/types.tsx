import type { CSSProperties } from "react";
import styles from "./battle.module.css";
import type { View } from "./contract.ts";

/** A color for what a type is called; one that isn't here takes its own by its name. */
const COLORS: Readonly<Record<string, string>> = {
	...{ wool: "#a58a6a", bug: "#5f9e3a", code: "#4a63d8", cloud: "#4f8fc9" },
	...{ normal: "#7d7a72", fire: "#d9541e", water: "#2f74d0", grass: "#3f8f3a", electric: "#a87a00", ice: "#2f8f96" },
	...{ fighting: "#b03a2e", poison: "#8e44a6", ground: "#9a6b2f", flying: "#6277c4", psychic: "#cf3f74" },
	...{ rock: "#857238", ghost: "#5d4a8c", dragon: "#5b3fd6", dark: "#51443c", steel: "#5b7386", fairy: "#c0549a" },
};
export function colorOf(type: string): string {
	const known = COLORS[type];
	if (known !== undefined) return known;
	const hue = [...type].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 360, 7);
	return `hsl(${hue} 45% 40%)`;
}
export type Language = "es" | "en";

export function TypeChip({ type, types, lang }: { type: string; types: View["types"]; lang: Language }) {
	if (type === "") return null;
	return (
		<span className={styles.type} style={{ "--type": colorOf(type) } as CSSProperties}>
			{types.find((each) => each.type === type)?.name[lang] ?? type}
		</span>
	);
}
