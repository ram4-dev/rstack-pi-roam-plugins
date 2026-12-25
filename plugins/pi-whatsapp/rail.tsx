// The bar's one entry: it opens the section and says how many chats wait for the person, or that it needs its person.

import type { IdOf, ThingId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ChatBubbleIcon, useLinks, useMessages, useThing } from "@earendil-works/pi-roam/v1/web";
import type { CodingRailSection, RailModel, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { useEffect, useMemo } from "react";
import { DeskKind } from "./contract.ts";
import { useElsewhere } from "./elsewhere.ts";
import { messages } from "./messages.ts";
import { whatsappPlugin } from "./plugin.ts";
import { useSeenEntry } from "./seen-entry.ts";
import styles from "./whatsapp.module.css";

/** Its mark is how the bar knows its row in the tree, to leave it out there. */
export const WhatsappIcon = () => <ChatBubbleIcon data-wa-icon="" />;

type Props = { readonly root: WorkspaceId; readonly model: RailModel };
const MINE = ["mine", "waiting"] as const;

function RailSection({ root, model }: Props) {
	const elsewhere = useElsewhere();
	const seen = useSeenEntry(root);
	if (seen === null) return null;
	// Its mark stays: with it the bar's tree leaves the desk out, as when the entry is here.
	if (elsewhere) return <span data-wa-rail="elsewhere" hidden />;
	return <Entry desk={seen.desk} model={model} onSeen={seen.setSeen} root={root} was={seen.waiting} />;
}

type EntryProps = Props & {
	readonly desk: ThingId;
	/** How many waited when it was last seen: shown until the desk says. */
	readonly was: number;
	readonly onSeen: (seen: { readonly desk: ThingId; readonly waiting: number }) => void;
};

function Entry({ root, desk, model, was, onSeen }: EntryProps) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const hold = useThing(DeskKind, root, desk as IdOf<typeof DeskKind>, MINE);
	const line = hold.kind === "ready" ? hold.held.data.mine.line : undefined;
	/** The desk as a row of the bar would be: how the bar knows what the main area shows. */
	const row = useMemo<RailRow>(
		() => ({
			...{ kind: "thing", workspace: root, thing: desk, thingKind: DeskKind.name, name: "", from: null },
			...{ letIn: true, shares: false, places: false, fixed: true, kept: false, hidden: false, path: [root] },
		}),
		[root, desk],
	);
	const current = model.state.useSelected(row);
	const ready = hold.kind === "ready";
	const waits = ready ? hold.held.data.waiting : was;
	useEffect(() => {
		if (ready) onSeen({ desk, waiting: waits });
	}, [ready, desk, waits, onSeen]);
	const asks = line?.state === "stopped";
	return (
		<div className={styles.entry} data-current={current ? "" : undefined} data-wa-rail="">
			<a
				aria-current={current ? "page" : undefined}
				className={styles.entryLink}
				data-wa-open=""
				href={links.href({ kind: "thing", workspace: root, thing: desk })}
			>
				<span className={styles.entryIcon}>
					<WhatsappIcon />
				</span>
				<span className={styles.entryName}>{t("whatsapp")}</span>
				<span className={styles.signs}>
					{asks ? (
						<span
							aria-label={t("needsYou")}
							className={styles.sign}
							data-wa-asks=""
							role="img"
							title={t("needsYou")}
						>
							!
						</span>
					) : null}
					{waits === 0 ? null : (
						<span aria-label={t("waitCount", waits)} className={styles.count} data-wa-waits={waits} role="img">
							{waits > 99 ? "99+" : waits}
						</span>
					)}
				</span>
			</a>
		</div>
	);
}

/** After Mail (14), before Automations (16), Captains (20) and the tree (50). */
export const RAIL_SECTION: CodingRailSection = {
	slot: "body",
	part: whatsappPlugin.id("whatsapp"),
	order: 15,
	component: RailSection,
};
