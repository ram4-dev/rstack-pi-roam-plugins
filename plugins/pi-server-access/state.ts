import type { AgentRow } from "./contract.ts";
import type { T } from "./messages.ts";

/** What is said of an agent's access. Never that all is well while something of it is known to run. */
export function stateOf(
	{ may, chosen, left, trouble }: Pick<AgentRow, "may" | "chosen" | "left" | "trouble">,
	t: T,
): { text: string; loud: boolean } {
	if (may) {
		if (trouble === "admin") return { text: t("notCutAdmin"), loud: true };
		return trouble === "" ? { text: "", loud: false } : { text: t("notCut", trouble), loud: true };
	}
	if (trouble !== "") return { text: t("notStopped", trouble), loud: true };
	if (left.length > 0) return { text: t("leftState"), loud: true };
	return { text: t(chosen === "cut" ? "cutState" : "hiddenThere"), loud: false };
}
