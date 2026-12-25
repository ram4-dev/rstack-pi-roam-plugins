// The bar's one entry: it opens the section and says how many wait for the person, or that an account needs them.

import type { IdOf, ThingId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useLinks, useMessages, useRegistry, useThing } from "@earendil-works/pi-roam/v1/web";
import type { CodingRailSection, RailModel, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { useEffect, useMemo } from "react";
import { MailAgentParts } from "./agent-parts.web.ts";
import { DeskKind } from "./contract.ts";
import { useElsewhere } from "./elsewhere.ts";
import styles from "./mail.module.css";
import { messages } from "./messages.ts";
import { MailIcon } from "./parts.tsx";
import { mailPlugin } from "./plugin.ts";
import { useSeenEntry } from "./seen-entry.ts";
import { needsPerson } from "./use-mail.ts";

type Props = { readonly root: WorkspaceId; readonly model: RailModel };
const MINE = ["mine", "waiting", "letters"] as const;

function RailSection({ root, model }: Props) {
	const seen = useSeenEntry(root);
	if (seen === null) return null;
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
	/** Shown by the Inbox: out of the bar, but for a sign that something here needs the person (`ceded`). */
	const elsewhere = useElsewhere();
	const parts = useRegistry(MailAgentParts);
	const hold = useThing(DeskKind, root, desk as IdOf<typeof DeskKind>, MINE);
	const accounts = hold.kind === "ready" ? hold.held.data.mine.accounts : [];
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
	const asks =
		accounts.some(({ state, refused }) => state === "stopped" || refused > 0) ||
		(ready && hold.held.data.letters.some(needsPerson));
	return (
		<div
			className={elsewhere ? `${styles.entry} ${styles.ceded}` : styles.entry}
			data-current={current ? "" : undefined}
			data-mail-rail=""
		>
			<a
				aria-current={current ? "page" : undefined}
				className={styles.entryLink}
				data-mail-open=""
				href={links.href({ kind: "thing", workspace: root, thing: desk })}
			>
				<span className={styles.entryIcon}>
					<MailIcon />
				</span>
				<span className={styles.entryName}>{t("mail")}</span>
				<span className={styles.signs} data-mail-signs="">
					{parts === undefined ? null : <parts.Count look="sign" workspace={root} />}
					{asks ? (
						<span
							aria-label={t("needsYou")}
							className={styles.sign}
							data-mail-asks=""
							role="img"
							title={t("needsYou")}
						>
							!
						</span>
					) : null}
					{waits === 0 || elsewhere ? null : (
						<span aria-label={t("waitCount", waits)} className={styles.count} data-mail-waits={waits} role="img">
							{waits > 99 ? "99+" : waits}
						</span>
					)}
				</span>
			</a>
		</div>
	);
}

/** After what is pinned (10), before Automations (16), Captains (20) and the tree (50). */
export const RAIL_SECTION: CodingRailSection = {
	slot: "body",
	part: mailPlugin.id("mail"),
	order: 14,
	component: RailSection,
};
