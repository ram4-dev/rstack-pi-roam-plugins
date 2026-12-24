// The rail's Captains section: every captain the reader sees below the rail's root, each with its crew under its fold,
// and a button to make one; its title folds them all. A captain's place is left out of the tree, folded or not
// (captains.module.css).

import { Button, IconButton, SideNavigation } from "@earendil-works/elanor-react";
import { bool, mayMake, type SelectionRow, sessionOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	AddIcon,
	AddThing,
	ErrorLine,
	KeyboardArrowDownIcon,
	plugin,
	ShapesIcon,
	useAction,
	useMessages,
	usePageSlot,
	useSelection,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import {
	type CodingRailRow,
	type CodingRailSection,
	type RailAction,
	type RailModel,
	type RailRow,
	RailRowView,
} from "@earendil-works/pi-roam/v1/web/coding";
import { markOf, reasonOf, SessionMark } from "@earendil-works/pi-roam/v1/web/sessions";
import { type CSSProperties, createContext, memo, useContext, useEffect, useId, useMemo, useState } from "react";
import styles from "./captains.module.css";
import { Captain, CaptainSessions, Captains } from "./contract.ts";
import { CaptainOwnIcon } from "./icon.tsx";
import { IconPicker } from "./icon-picker.tsx";
import { messages } from "./messages.ts";
import { captainsPlugin } from "./plugin.ts";
import { useLogbook } from "./use-logbook.ts";

const SCREEN = captainsPlugin.id("rail");
const MAKES = ["makes"] as const;
const OWN = ["captain"] as const;

/** Whether the person folded the section, kept over a reload. */
const Folded = plugin(captainsPlugin.name).pageSlot<boolean>("rail-folded", {
	initial: false,
	stored: { version: 1, schema: bool() },
});

type SessionRow = SelectionRow<WorkspaceId>;

/** Opens the picker for a captain, while the section is mounted: a row's menu item has no page of its own to ask. */
let changeIcon: ((captain: WorkspaceId) => void) | undefined;

/** The captain's own session, for its row's mark. */
const OwnSession = createContext<SessionRow | undefined>(undefined);

function CaptainsSection({ root, model }: { readonly root: WorkspaceId; readonly model: RailModel }) {
	const { t } = useMessages(messages);
	const label = useId();
	const [changing, setChanging] = useState<WorkspaceId>();
	useEffect(() => {
		changeIcon = setChanging;
		return () => {
			if (changeIcon === setChanging) changeIcon = undefined;
		};
	}, []);
	const [folded, setFolded] = usePageSlot(Folded);
	const [adding, setAdding] = useState(false);
	const place = useWorkspace(root, MAKES);
	const captains = useSelection(Captains, { workspace: root, screen: SCREEN });
	const action = useAction();
	const offers = place.kind === "ready" && mayMake(place.held.data.makes, Captain);
	if (captains.kind === "loading" || captains.kind === "unavailable") return null;
	const rows = captains.kind === "ready" ? captains.rows : [];
	if (captains.kind === "ready" && rows.length === 0 && !offers) return null;
	return (
		<div data-captains={captains.kind}>
			<div className={styles.head}>
				<Button
					aria-expanded={!folded}
					className={styles.sectionFold}
					data-captains-fold=""
					hierarchy="tertiary"
					onClick={() => setFolded(!folded)}
				>
					<span id={label}>{t("captains")}</span>
					<KeyboardArrowDownIcon aria-hidden="true" className={styles.sectionChevron} />
				</Button>
				{offers ? (
					<IconButton
						aria-label={t("newCaptain")}
						data-captains-new=""
						density="compact"
						hierarchy="tertiary"
						onClick={() => setAdding(true)}
						title={t("newCaptain")}
					>
						<AddIcon />
					</IconButton>
				) : null}
			</div>
			{folded ? null : captains.kind === "failed" ? (
				<ErrorLine text={captains.error} />
			) : rows.length === 0 ? (
				<p className={styles.empty}>{t("empty")}</p>
			) : (
				<SideNavigation.Root aria-labelledby={label}>
					<SideNavigation.List>
						{rows.map((row) => (
							<CaptainItem key={row.row} model={model} row={row} />
						))}
						{captains.moreAfter ? (
							<SideNavigation.Item>
								<button className={styles.more} onClick={() => action.run(captains.more)} type="button">
									{t("more")}
								</button>
								<ErrorLine text={action.error} />
							</SideNavigation.Item>
						) : null}
					</SideNavigation.List>
				</SideNavigation.Root>
			)}
			{changing === undefined ? null : (
				<IconPicker key={changing} onClose={() => setChanging(undefined)} workspace={changing} />
			)}
			{adding ? (
				<AddThing
					onAdded={() => setAdding(false)}
					onClose={() => setAdding(false)}
					opens
					start={{ kind: Captain.name }}
					workspace={root}
				/>
			) : null}
		</div>
	);
}

const NESTED = { "--rail-depth": 1 } as CSSProperties;

/** One captain: its row, and its crew below while its fold is open. */
const CaptainItem = memo(function CaptainItem({ row, model }: { readonly row: SessionRow; readonly model: RailModel }) {
	const { t } = useMessages(messages);
	const sessions = useSelection(CaptainSessions, { workspace: row.row, screen: SCREEN });
	const opening = model.state.useOpening(row.row);
	const action = useAction();
	const railRow = useMemo(() => railRowOf(row), [row]);
	const rows = sessions.kind === "ready" ? sessions.rows : [];
	const logbook = useLogbook(row.row, OWN);
	const captain = logbook.kind === "ready" ? logbook.held.data.captain : undefined;
	const own = rows.find((each) => each.row === captain);
	const crew = captain === undefined ? [] : rows.filter((each) => each !== own);
	const folded = opening === "folded";
	return (
		<SideNavigation.Item data-captain={row.row}>
			<OwnSession.Provider value={own}>
				<RailRowView model={model} row={railRow} />
			</OwnSession.Provider>
			{folded && crew.length === 0 ? null : (
				<ul className={styles.crew} style={NESTED}>
					{!folded && sessions.kind === "failed" ? <ErrorLine text={sessions.error} /> : null}
					{crew.map((each) => (
						<CrewItem folded={folded} key={each.row} model={model} row={each} />
					))}
					{!folded && sessions.kind === "ready" && sessions.moreAfter ? (
						<li>
							<button className={styles.more} onClick={() => action.run(sessions.more)} type="button">
								{t("more")}
							</button>
							<ErrorLine text={action.error} />
						</li>
					) : null}
				</ul>
			)}
		</SideNavigation.Item>
	);
});

/** A crew session's row; under a folded captain only the one the main area shows, at work or not. */
const CrewItem = memo(function CrewItem({
	row,
	model,
	folded,
}: {
	readonly row: SessionRow;
	readonly model: RailModel;
	readonly folded: boolean;
}) {
	const railRow = useMemo(() => railRowOf(row), [row]);
	const selected = model.state.useSelected(railRow);
	if (folded && !selected) return null;
	return (
		<SideNavigation.Item data-captain-crew={sessionOf(row.row)}>
			<RailRowView model={model} row={railRow} />
		</SideNavigation.Item>
	);
});

function railRowOf(row: SessionRow): RailRow {
	const { touchedAt, attention, summary, marks } = row;
	return {
		kind: "workspace",
		workspace: row.row,
		workspaceKind: row.kind,
		name: row.name,
		path: [row.parent, row.row],
		presence: { kind: "present", touchedAt, attention, summary, marks },
		access: undefined,
	};
}

/** A captain's row shows its own session's status. */
function CaptainMark() {
	const own = useContext(OwnSession);
	if (own === undefined) return null;
	const status = markOf(own);
	return status === "idle" ? null : <SessionMark reason={reasonOf(own)} status={status} />;
}

export const CAPTAIN_ROWS: CodingRailRow = {
	kind: Captain.name,
	icon: ({ row }) => <CaptainOwnIcon workspace={row.workspace} />,
	mark: CaptainMark,
};

/** After Pinned, before the tree. */
export const CAPTAINS_SECTION: CodingRailSection = {
	slot: "body",
	part: captainsPlugin.id("captains"),
	order: 20,
	component: CaptainsSection,
};

/** "Change icon" on a captain's row; the section draws the picker. */
export const CHANGE_ICON: RailAction = {
	id: captainsPlugin.id("change-icon"),
	title: messages.message("changeIcon"),
	order: 31,
	icon: ShapesIcon,
	appliesTo: (row) => row.kind === "workspace" && row.workspaceKind === Captain.name,
	run: async (row) => changeIcon?.(row.workspace),
};
