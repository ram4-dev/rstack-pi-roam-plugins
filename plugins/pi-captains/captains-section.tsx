// The rail's Captains section: every captain the reader sees below the rail's root, each with its crew under its fold,
// and a button to make one; its title folds them all. A captain's place is left out of the tree, folded or not
// (captains.module.css). A crew session's row starts with its sheep, by the panel's own rule (`sheep.ts`).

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
	useHeld,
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
import { Captain, CaptainSessions, Captains, type FlockFact, FlockFacts, type LogbookId } from "./contract.ts";
import { CaptainOwnIcon } from "./icon.tsx";
import { IconPicker } from "./icon-picker.tsx";
import { messages } from "./messages.ts";
import { captainsPlugin } from "./plugin.ts";
import drawn from "./sheep.module.css";
import { type Seen, seenAs } from "./sheep.ts";
import { useAsking } from "./use-asking.ts";
import { useLogbook, useLogbookId } from "./use-logbook.ts";

const SCREEN = captainsPlugin.id("rail");
const MAKES = ["makes"] as const;
const OWN = ["captain"] as const;
const FACTS = ["facts"] as const;

/** Whether the person folded the section, kept over a reload. */
const Folded = plugin(captainsPlugin.name).pageSlot<boolean>("rail-folded", {
	initial: false,
	stored: { version: 1, schema: bool() },
});

type SessionRow = SelectionRow<WorkspaceId>;

/** Opens the picker for a captain, while the section is mounted: a row's menu item has no page of its own to ask. */
let changeIcon: ((captain: WorkspaceId) => void) | undefined;

/** The sessions that wait for whoever looks: read once for the section, whatever its rows. */
const Asking = createContext<ReadonlySet<string>>(new Set());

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
	const asking = useAsking();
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
						<Asking.Provider value={asking}>
							{rows.map((row) => (
								<CaptainItem key={row.row} model={model} row={row} />
							))}
						</Asking.Provider>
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
	const asking = useContext(Asking);
	const facts = useFacts(row.row, useLogbookId(row.row));
	const flock = useMemo(() => flockModel(model), [model]);
	return (
		<SideNavigation.Item data-captain={row.row}>
			<OwnSession.Provider value={own}>
				<RailRowView model={model} row={railRow} />
			</OwnSession.Provider>
			{folded && crew.length === 0 ? null : (
				<ul className={styles.crew} style={NESTED}>
					{!folded && sessions.kind === "failed" ? <ErrorLine text={sessions.error} /> : null}
					{crew.map((each) => (
						<CrewItem
							folded={folded}
							key={each.row}
							// As Pi draws it where its sheep can't be known.
							model={facts === "none" ? model : flock}
							row={each}
							{...(typeof facts === "string" ? undefined : seenOf(each, asking, facts))}
						/>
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
	sheep,
	says,
}: {
	readonly row: SessionRow;
	readonly model: RailModel;
	readonly folded: boolean;
} & Partial<Seen>) {
	const { t } = useMessages(messages);
	const railRow = useMemo(() => railRowOf(row), [row]);
	const selected = model.state.useSelected(railRow);
	const reason = reasonOf(row);
	const words = says === undefined ? undefined : t(says);
	const label = sheep === "negra" && reason !== undefined ? `${words}: ${reason}` : words;
	const drawing = useMemo(() => ({ sheep, label }), [sheep, label]);
	if (folded && !selected) return null;
	return (
		<SideNavigation.Item data-captain-crew={sessionOf(row.row)} data-captain-sheep={sheep} title={label}>
			<Drawing.Provider value={drawing}>
				<RailRowView model={model} row={railRow} />
			</Drawing.Provider>
		</SideNavigation.Item>
	);
});

/** What the logbook says of each session of a flock; `loading`; `none`: it can't be had. */
function useFacts(
	workspace: WorkspaceId,
	thing: LogbookId | undefined,
): ReadonlyMap<string, FlockFact> | "loading" | "none" {
	const params = useMemo(() => (thing === undefined ? undefined : { workspace, thing }), [workspace, thing]);
	const hold = useHeld(FlockFacts, params, FACTS);
	const facts = hold.kind === "ready" ? hold.held.data.facts : undefined;
	const known = useMemo(() => facts && new Map(facts.map((each) => [each.session as string, each])), [facts]);
	return known ?? (hold.kind === "loading" ? "loading" : "none");
}

function seenOf(row: SessionRow, asking: ReadonlySet<string>, facts: ReadonlyMap<string, FlockFact>): Seen {
	const now = { asks: asking.has(row.row), status: markOf(row), stopped: row.summary?.run === "stopped" };
	return seenAs(facts.get(sessionOf(row.row)), now);
}

/** A crew row's sheep and its words, none until known: around the row, so only its drawing changes with it. */
const Drawing = createContext<{ readonly sheep: Seen["sheep"] | undefined; readonly label: string | undefined }>({
	sheep: undefined,
	label: undefined,
});

function FlockSheep() {
	const { sheep, label } = useContext(Drawing);
	if (label === undefined) return <span className={drawn.sheep} data-flock-sheep="" />;
	return <span aria-label={label} className={drawn.sheep} data-flock-sheep="" data-sheep={sheep} role="img" />;
}

/** The sheep says at work and failed: at the row's end Pi's mark is only for an answer not read yet. */
function UnreadMark({ row }: { readonly row: RailRow }) {
	if (row.kind !== "workspace" || row.presence.kind !== "present") return null;
	return markOf(row.presence) === "unread" ? <SessionMark status="unread" /> : null;
}

/** Pi's own time of a session, but not at work: beside a sheep that works it would read as since when. */
const quietLines = new WeakMap<LineOf, LineOf>();
type LineOf = NonNullable<ReturnType<RailModel["look"]>["line"]>;
function quietLine(Line: LineOf): LineOf {
	const known = quietLines.get(Line);
	if (known !== undefined) return known;
	const Quiet: LineOf = ({ row }) =>
		row.kind === "workspace" && row.presence.kind === "present" && markOf(row.presence) === "working" ? null : (
			<Line row={row} />
		);
	quietLines.set(Line, Quiet);
	return Quiet;
}

const SHEEP_ICON = { kind: "row", component: FlockSheep } as const;

/** The rail's model, but for how a crew session's row looks. */
function flockModel(model: RailModel): RailModel {
	return {
		...model,
		look: (row) => {
			const { line } = model.look(row);
			return { lead: "icon", icon: SHEEP_ICON, mark: UnreadMark, line: line && quietLine(line) };
		},
	};
}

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
