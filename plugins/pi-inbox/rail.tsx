// The bar's one entry. In red, how many wait; nothing below it.

import type { ThingId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { AutoAwesomeIcon, InboxIcon, useLinks, useMessages, useThings } from "@earendil-works/pi-roam/v1/web";
import type { CodingRailSection, RailModel, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { useMemo } from "react";
import { useRequestsBroke } from "./broken.ts";
import { DeskKind } from "./contract.ts";
import { useAnswers, useServices, waiting } from "./feeds.tsx";
import { Guard } from "./guard.tsx";
import styles from "./inbox.module.css";
import { messages } from "./messages.ts";
import { inboxPlugin } from "./plugin.ts";
import { AGENTS } from "./services.ts";
import type { SourceAnswer } from "./source.web.ts";
import { useSorting } from "./use-sorting.ts";

/** Its mark is how the bar knows its row in the tree, to leave it out there. */
export const DeskIcon = () => <InboxIcon data-inbox-icon="" />;

/** The mark of the place where messages are asked about: nobody has anything to do there, and the bar leaves it out. */
export const EngineIcon = () => <AutoAwesomeIcon data-inbox-engine="" />;

type Props = { readonly root: WorkspaceId; readonly model: RailModel };
const COUNT = { view: "waits", words: "", people: [], limit: 0 } as const;
/** Requests are asked for whole, to see that each one counted can be shown. */
const REQUESTS = 100;

/** Whether every request that waits is surely in the list: only then is Pi's own button left out of the bar. */
export const hasAll = (requests: SourceAnswer | undefined): boolean =>
	requests?.state === "on" && requests.rows.length >= Math.min(requests.waits, REQUESTS);

function RailSection({ root, model }: Props) {
	const desks = useThings(root, { kind: DeskKind });
	const desk = desks.kind === "ready" ? desks.rows.at(-1)?.thing : undefined;
	return desk === undefined ? null : (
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
	const { verdicts } = useSorting();
	const count = (id: string, state: SourceAnswer["state"] | undefined) =>
		// What was put aside, or is said twice, is known by its rows.
		services.find((each) => each.id === id)?.source.asides === true
			? { ask: { ...COUNT, limit: REQUESTS }, instead: true }
			: // One that needs its person keeps its entry: that is where it is put right.
				{ ask: COUNT, instead: state !== "off" && state !== "stopped" };
	const { answers, feeds } = useAnswers(root, services, count, verdicts);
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

/** Over Mail (14) and WhatsApp (15), which come back to their places without it. */
export const RAIL_SECTION: CodingRailSection = {
	slot: "body",
	part: inboxPlugin.id("inbox"),
	order: 13,
	component: RailSection,
};
