// The bar's one entry, below Captains: it opens the section, its + a new one. What asks for a look shows on it, as a
// sign and not only a colour: an automation that paused by itself or failed, or one waiting long for room.

import { IconButton } from "@earendil-works/elanor-react";
import { mayMake, type ThingId, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { AddIcon, useLinks, useMessages, useSelection, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import type { CodingRailSection, RailModel, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { useMemo } from "react";
import styles from "./automations.module.css";
import { boardRoute } from "./board-route.ts";
import { AutomationKind, DeskKind, SeenAt, Troubled } from "./contract.ts";
import { AutomationIcon } from "./icon.tsx";
import { messages } from "./messages.ts";
import { automationsPlugin } from "./plugin.ts";
import { type Row, summaryOf, useDesk } from "./rows.tsx";

const MAKES = ["makes"] as const;

/** A failure the person has seen asks for nothing more; a pause or a wait does while it lasts. */
function asks(row: Row): boolean {
	if (row.attention === "needs-you" || summaryOf(row)?.state === "stopped") return true;
	const seen = row.marks[SeenAt.name];
	return row.touchedAt > (typeof seen === "number" ? seen : 0);
}

type Props = { readonly root: WorkspaceId; readonly model: RailModel };

function RailSection({ root, model }: Props) {
	const desk = useDesk(root);
	return desk === undefined ? null : <Entry desk={desk} model={model} root={root} />;
}

function Entry({ root, desk, model }: Props & { readonly desk: ThingId }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const place = useWorkspace(root, MAKES);
	const list = useSelection(Troubled, { workspace: root, screen: automationsPlugin.id("rail") });
	/** The desk as a row of the bar would be: how the bar knows what the main area shows. */
	const row = useMemo<RailRow>(
		() => ({
			...{ kind: "thing", workspace: root, thing: desk, thingKind: DeskKind.name, name: "", from: null },
			...{ letIn: true, shares: false, places: false, fixed: true, kept: false, hidden: false, path: [root] },
		}),
		[root, desk],
	);
	const current = model.state.useSelected(row);
	const offers = place.kind === "ready" && mayMake(place.held.data.makes, AutomationKind);
	const target = { kind: "thing", workspace: root, thing: desk } as const;
	const asking = (list.kind === "ready" ? list.rows : []).filter(asks);
	const failed = asking.filter(({ attention }) => attention === "failed").length;
	const waiting = asking.length - failed;
	const words = [
		...(failed === 0 ? [] : [t("railFailed", failed)]),
		...(waiting === 0 ? [] : [t("railWaiting", waiting)]),
	].join(", ");
	return (
		<div className={styles.entry} data-automations-rail="" data-current={current ? "" : undefined}>
			<a
				aria-current={current ? "page" : undefined}
				className={styles.entryLink}
				data-automations-open=""
				href={links.href(target)}
			>
				<span className={styles.entryIcon}>
					<AutomationIcon />
				</span>
				<span className={styles.entryName}>{t("automations")}</span>
				{asking.length === 0 ? null : (
					<span
						aria-label={words}
						className={styles.sign}
						data-automations-sign={failed > 0 ? "failed" : "waiting"}
						role="img"
						title={words}
					>
						{failed > 0 ? "!" : "…"}
					</span>
				)}
			</a>
			{offers ? (
				<IconButton
					aria-label={t("newAutomation")}
					data-automations-new=""
					density="compact"
					hierarchy="tertiary"
					onClick={() => links.open(target, { kind: "piece", piece: boardRoute.format({ kind: "new" }) })}
					title={t("newAutomation")}
				>
					<AddIcon />
				</IconButton>
			) : null}
		</div>
	);
}

/** After what is pinned (10) and Mail (14), before Captains (20) and the tree (50). */
export const RAIL_SECTION: CodingRailSection = {
	slot: "body",
	part: automationsPlugin.id("automations"),
	order: 16,
	component: RailSection,
};
