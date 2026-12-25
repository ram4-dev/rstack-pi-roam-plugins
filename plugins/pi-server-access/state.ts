import type { AgentRow, View } from "./contract.ts";
import type { T } from "./messages.ts";

type Row = Pick<AgentRow, "may" | "chosen" | "left" | "trouble" | "ending" | "doors">;

/** What is said of an agent's access. Never that all is well while something of it is known, or feared, to go on. */
export function stateOf({ may, chosen, left, trouble, ending, doors }: Row, t: T): { text: string; loud: boolean } {
	if (may) {
		if (trouble === "admin") return { text: t("notCutAdmin"), loud: true };
		return trouble === "" ? { text: "", loud: false } : { text: t("notCut", trouble), loud: true };
	}
	if (doors.length > 0) return { text: t("doorState", doors), loud: true };
	if (ending) return { text: t("endingState"), loud: false };
	if (trouble !== "") return { text: t("notStopped", trouble), loud: true };
	if (left.some(({ sure }) => sure)) return { text: t("leftState"), loud: true };
	if (left.length > 0) return { text: t("maybeState"), loud: true };
	return { text: t(chosen === "cut" ? "cutState" : "hiddenThere"), loud: false };
}

/** What is said while it is taken from everyone: that it is, only when it is so for each and all are known. */
export function everyoneWords(
	{ agents, everyone, whole }: Pick<View, "agents" | "everyone" | "whole">,
	may: number,
	t: T,
): string {
	const { at, missing } = everyone;
	const all = agents.length;
	if (!whole) return t("everyonePartly", at, all - may);
	if (missing.length > 0) return t("everyoneSome", at, all - missing.length, all);
	const doors = new Set(agents.flatMap((agent) => agent.doors));
	if (doors.size > 0) return t("everyoneDoors", at, [...doors]);
	if (agents.some(({ ending }) => ending)) return t("everyoneEnding", at);
	if (agents.some(({ may: has, left }) => !has && left.some(({ sure }) => sure))) return t("everyoneLeft", at);
	return may === 0 ? t("everyoneCut", at) : t("everyoneBut", at, may);
}
