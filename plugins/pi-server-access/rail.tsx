// The bar's one entry, after the sections of what one does every day.

import type { ThingId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { LockIcon, useLinks, useMessages, useThings } from "@earendil-works/pi-roam/v1/web";
import type { CodingRailSection, RailModel, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { useMemo } from "react";
import styles from "./access.module.css";
import { DeskKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { accessPlugin } from "./plugin.ts";

/** Its mark is how the bar knows its row in the tree, to leave it out there. */
export const DeskIcon = () => <LockIcon data-server-access-icon="" />;

type Props = { readonly root: WorkspaceId; readonly model: RailModel };

function RailSection({ root, model }: Props) {
	const desks = useThings(root, { kind: DeskKind });
	const desk = desks.kind === "ready" ? desks.rows.at(-1) : undefined;
	return desk === undefined || !desk.letIn ? null : <Entry desk={desk.thing} model={model} root={root} />;
}

function Entry({ root, desk, model }: Props & { readonly desk: ThingId }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	/** The desk as a row of the bar would be: how the bar knows what the main area shows. */
	const row = useMemo<RailRow>(
		() => ({
			...{ kind: "thing", workspace: root, thing: desk, thingKind: DeskKind.name, name: "", from: null },
			...{ letIn: true, shares: false, places: false, fixed: true, kept: false, hidden: false, path: [root] },
		}),
		[root, desk],
	);
	const current = model.state.useSelected(row);
	return (
		<div className={styles.entry} data-current={current ? "" : undefined} data-server-access-rail="">
			<a
				aria-current={current ? "page" : undefined}
				className={styles.entryLink}
				data-server-access-open=""
				href={links.href({ kind: "thing", workspace: root, thing: desk })}
			>
				<span className={styles.entryIcon}>
					<DeskIcon />
				</span>
				<span className={styles.entryName}>{t("title")}</span>
			</a>
		</div>
	);
}

/** After Automations (16), before Collies (20) and the tree (50). */
export const RAIL_SECTION: CodingRailSection = {
	slot: "body",
	part: accessPlugin.id("entry"),
	order: 18,
	component: RailSection,
};
