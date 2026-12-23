// The one row every list draws: the bar's, the section's and a captain's panel's.

import type { SelectionRow, ThingId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useMe, useMessages, usePerson, useThings } from "@earendil-works/pi-roam/v1/web";
import styles from "./automations.module.css";
import { type AutomationSummary, DeskKind, OPEN_STATES, type Owner } from "./contract.ts";
import { messages } from "./messages.ts";

export type Row = SelectionRow<ThingId>;
export const summaryOf = (row: Row) => row.summary as AutomationSummary | null;

/** Whether it won't run again by itself: on, with no time left, and no run under way. */
export function isFinished(row: Row): boolean {
	const summary = summaryOf(row);
	if (summary === null || summary.state !== "on" || summary.next !== undefined) return false;
	return summary.last === undefined || !OPEN_STATES.includes(summary.last);
}

/** The desk as `workspace` sees it: what every link to the section names. */
export function useDesk(workspace: WorkspaceId): ThingId | undefined {
	const desks = useThings(workspace, { kind: DeskKind });
	return desks.kind === "ready" ? desks.rows.at(-1)?.thing : undefined;
}

export function OwnerName({ owner }: { readonly owner: Owner }) {
	const { t } = useMessages(messages);
	const me = useMe();
	const mine = owner.kind === "person" && me?.kind === "person" && me.person === owner.person;
	const other = usePerson(owner.kind === "person" && !mine ? owner.person : undefined, ["info"]);
	if (owner.kind === "captain") return t("captain", owner.name);
	if (mine) return t("you");
	return other.kind === "ready" ? other.held.data.info.name : "";
}

/** When it runs next, or why it doesn't. */
export function NextLine({ summary }: { readonly summary: AutomationSummary }) {
	const { t } = useMessages(messages);
	const { state, next, when } = summary;
	if (state !== "on") return <span className={state === "stopped" ? styles.bad : undefined}>{t(state)}</span>;
	return next === undefined ? t("noNext") : t("at", next, when.zone);
}
