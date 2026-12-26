import type { CSSProperties } from "react";
import styles from "./battle.module.css";
import { colorOf } from "./colors.ts";
import type { View } from "./contract.ts";

export type Language = "es" | "en";

export const nameOf = (type: string, types: View["types"], lang: Language): string =>
	types.find((each) => each.type === type)?.name[lang] ?? type;

export function TypeChip({ type, types, lang }: { type: string; types: View["types"]; lang: Language }) {
	if (type === "") return null;
	return (
		<span className={styles.type} style={{ "--type": colorOf(type, types) } as CSSProperties}>
			{nameOf(type, types, lang)}
		</span>
	);
}
