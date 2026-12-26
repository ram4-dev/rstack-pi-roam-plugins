// The bar's one entry. In red, how many wait; nothing below it.

import { nul, type Static, ThingId, union, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { InboxIcon, plugin, useLinks, useMessages, usePageSlot, useThings } from "@earendil-works/pi-roam/v1/web";
import type { CodingRailSection, RailModel, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { useEffect, useMemo } from "react";
import { useRequestsBroke } from "./broken.ts";
import { DeskKind } from "./contract.ts";
import { useAnswers, useServices, waiting } from "./feeds.tsx";
import { Guard } from "./guard.tsx";
import styles from "./inbox.module.css";
import { messages } from "./messages.ts";
import { inboxPlugin } from "./plugin.ts";
import { AGENTS } from "./services.ts";
import type { SourceAnswer } from "./source.web.ts";

/** Its mark is how the bar knows its row in the tree, to leave it out there. */
export const DeskIcon = () => <InboxIcon data-inbox-icon="" />;

const SeenSchema = union([ThingId, nul()]);
const Seen = plugin(inboxPlugin.name).pageSlot<Static<typeof SeenSchema>>("rail-entry", {
	initial: null,
	stored: { version: 1, schema: SeenSchema },
});

type Props = { readonly root: WorkspaceId; readonly model: RailModel };
const COUNT = { view: "waits", words: "", people: [], limit: 0 } as const;
/** Requests are asked for whole, to see that each one counted can be shown. */
const REQUESTS = 100;

/** Whether every request that waits is surely in the list: only then is Pi's own button left out of the bar. */
export const hasAll = (requests: SourceAnswer | undefined): boolean =>
	requests?.state === "on" && requests.rows.length >= Math.min(requests.waits, REQUESTS);

function RailSection({ root, model }: Props) {
	const desks = useThings(root, { kind: DeskKind });
	const [seen, setSeen] = usePageSlot(Seen, root);
	const now =
		desks.kind === "ready" ? (desks.rows.at(-1)?.thing ?? null) : desks.kind === "unavailable" ? null : undefined;
	useEffect(() => {
		if (now !== undefined) setSeen(now);
	}, [now, setSeen]);
	// Until it is known, the one there was: from the first moment the bar has this entry, and not Mail's or WhatsApp's.
	const desk = now === undefined ? seen : now;
	if (desk === null) return now === undefined ? <span data-inbox-rail="starting" hidden /> : null;
	return (
		<Guard instead={null}>
			<Entry desk={desk} model={model} root={root} />
		</Guard>
	);
}

function Entry({ root, desk, model }: Props & { readonly desk: ThingId }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const { services } = useServices(root);
	const broke = useRequestsBroke();
	const { answers, feeds } = useAnswers(root, services, (id) =>
		// What was put aside, or is said twice, is known by its rows.
		services.find((each) => each.id === id)?.source.asides === true
			? { ask: { ...COUNT, limit: REQUESTS }, instead: true }
			: // Whatever happens to it: what needs the person is told, counted and put right in the list.
				{ ask: COUNT, instead: true },
	);
	/** The desk as a row of the bar would be: how the bar knows what the main area shows. */
	const row = useMemo<RailRow>(
		() => ({
			...{ kind: "thing", workspace: root, thing: desk, thingKind: DeskKind.name, name: "", from: null },
			...{ letIn: true, shares: false, places: false, fixed: true, kept: false, hidden: false, path: [root] },
		}),
		[root, desk],
	);
	const current = model.state.useSelected(row);
	const waits = waiting(answers);
	return (
		<div
			className={styles.entry}
			data-current={current ? "" : undefined}
			data-inbox-rail={!broke && hasAll(answers[AGENTS]) ? "whole" : "partly"}
		>
			{feeds}
			<a
				aria-current={current ? "page" : undefined}
				className={styles.entryLink}
				data-inbox-open=""
				href={links.href({ kind: "thing", workspace: root, thing: desk })}
			>
				<span className={styles.entryIcon}>
					<DeskIcon />
				</span>
				<span className={styles.entryName}>{t("inbox")}</span>
				{waits === 0 ? null : (
					<span
						aria-label={t("waitCount", waits)}
						className={`${styles.count} ${styles.signs}`}
						data-inbox-waits={waits}
						role="img"
						title={t("waitCount", waits)}
					>
						{waits > 99 ? "99+" : waits}
					</span>
				)}
			</a>
		</div>
	);
}

/** Over Mail (14) and WhatsApp (15), which come back to their places without it, or if it fails. */
export const RAIL_SECTION: CodingRailSection = {
	slot: "body",
	part: inboxPlugin.id("inbox"),
	order: 13,
	component: RailSection,
};
