// A captain's automations, in its own panel: its place's, whoever made them.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ActionRow,
	AddIcon,
	ErrorLine,
	RowHeading,
	RowList,
	RowNote,
	useLinks,
	useMessages,
	useSelection,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { boardRoute } from "./board-route.ts";
import type { CaptainPanelPart } from "./captains.web.ts";
import { AutomationsHere } from "./contract.ts";
import { messages } from "./messages.ts";
import { automationsPlugin } from "./plugin.ts";
import { NextLine, summaryOf, useDesk } from "./rows.tsx";

function CaptainAutomations({ captain }: { readonly captain: WorkspaceId }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const desk = useDesk(captain);
	const list = useSelection(AutomationsHere, { workspace: captain, screen: automationsPlugin.id("captain") });
	if (desk === undefined || list.kind === "loading" || list.kind === "unavailable") return null;
	const at = (piece: readonly string[]) =>
		links.href({ kind: "thing", workspace: captain, thing: desk }, { kind: "piece", piece });
	return (
		<div data-automations-captain="">
			<RowHeading>{t("automations")}</RowHeading>
			{list.kind === "failed" ? <ErrorLine text={list.error} /> : null}
			{list.kind === "ready" && list.rows.length === 0 ? <RowNote>{t("emptyCaptain")}</RowNote> : null}
			<RowList>
				{(list.kind === "ready" ? list.rows : []).map((row) => {
					const summary = summaryOf(row);
					return (
						<ValueRow
							description={summary === null ? undefined : t("when", JSON.stringify(summary.when))}
							href={at(boardRoute.format({ kind: "one", place: row.parent, thing: row.row, edit: false }))}
							key={row.row}
							label={row.name}
							value={summary === null ? undefined : <NextLine summary={summary} />}
						/>
					);
				})}
				<ActionRow href={at(boardRoute.format({ kind: "new" }))} Icon={AddIcon} label={t("newAutomation")} />
			</RowList>
		</div>
	);
}

export const CAPTAIN_PART: CaptainPanelPart = {
	part: automationsPlugin.id("automations"),
	order: 10,
	component: CaptainAutomations,
};
