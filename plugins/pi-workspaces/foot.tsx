// The spaces at the sidebar's end: an icon each, the current one with its name, and
// a ⋯ with everything else. Those that don't fit are in the ⋯, which says how many and what they ask for.

import {
	type ArchivedRow,
	BACKGROUND_CONTEXT as BACKGROUND,
	type Context,
	Pi,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import {
	ActionRow,
	AddIcon,
	ArchiveIcon,
	CheckIcon,
	ChoiceRow,
	type Command,
	DeleteIcon,
	EditIcon,
	LayersIcon,
	Menu,
	MoreHorizIcon,
	MoveUpIcon,
	RowList,
	RowSheet,
	SettingsIcon,
	UnarchiveIcon,
	useArchived,
	useCommand,
	useHeld,
	useLinks,
	useMessages,
	useNarrowViewport,
	usePageSlot,
	usePopup,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import type { RailAction } from "@earendil-works/pi-roam/v1/web/coding";
import {
	type ComponentType,
	type ReactElement,
	type ReactNode,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { Hub, Space, Spaces } from "./contract.ts";
import { Badge } from "./looks.tsx";
import { messages } from "./messages.ts";
import { Archive, Archived, Bring, Create, Edit, EditMain, type MovedRow, MoveTo, Remove } from "./sheets.tsx";
import {
	Last,
	type SpaceRow,
	type SpacesHere,
	type Status,
	statusOf,
	useAsked,
	useCurrent,
	useNowhere,
	useStartElsewhere,
	useStatus,
} from "./spaces.ts";
import { StatusMark, useWords } from "./status.tsx";
import { Tip } from "./tip.tsx";
import { workspacesWeb } from "./web-plugin.ts";
import styles from "./workspaces.module.css";

/** Opens the sheet that moves a row, while the spaces are drawn: a row's menu item has no page of its own to ask. */
let moveRow: ((row: MovedRow) => void) | undefined;

/** "Move to another workspace…" on a captain, a project or a session, the main one among the choices. */
export const MOVE_ROW: RailAction = {
	id: workspacesWeb.id("move"),
	title: messages.message("moveRow"),
	order: 41,
	icon: MoveUpIcon,
	appliesTo: (row) =>
		row.kind === "workspace" && ![Hub.name, Space.name, Pi.name].includes(row.workspaceKind) && row.path.length > 1,
	run: async (row) => {
		const parent = row.path.at(-2);
		if (row.kind === "workspace" && parent !== undefined)
			moveRow?.({ parent, workspace: row.workspace, kind: row.workspaceKind, name: row.name });
	},
};

export const SwitchSpace: Command = {
	id: workspacesWeb.id("switch"),
	title: messages.message("switchTo"),
	icon: LayersIcon,
};

/** The collapsed sidebar's room is its height, which Pi's own icons need too. */
const COLLAPSED_MAX = 5;
/** Pixels: an icon with its gap, the least the current one with its name takes, the ⋯, and what its "+3" adds. */
const ROOM = {
	pointer: { icon: 34, current: 100, more: 36, count: 28 },
	touch: { icon: 46, current: 104, more: 48, count: 28 },
};

type Asked = ReadonlyMap<WorkspaceId, number>;
type Sheet = "create" | "edit" | "archive" | "remove" | "archived" | "bring" | "loose";
type ArchivedSpaces = {
	readonly rows: readonly ArchivedRow[];
	readonly more: ((ctx: Context) => Promise<unknown>) | undefined;
};

export function Switcher({ compact, spaces }: { readonly compact: boolean; readonly spaces: SpacesHere }) {
	const { t } = useMessages(messages);
	const current = useCurrent(spaces);
	const asked = useAsked(spaces);
	const links = useLinks();
	const [last, setLast] = usePageSlot(Last);
	const [sheet, setSheet] = useState<Sheet>();
	const [moving, setMoving] = useState<MovedRow>();
	useEffect(() => {
		let over = false;
		// A phone's row menu is a sheet, and takes with it, as it closes, any opened over it.
		const open = (row: MovedRow) => {
			if (over) return;
			if (document.querySelector("[data-coding-menu-sheet]") === null) setMoving(row);
			else setTimeout(() => open(row), 50);
		};
		const ask = (row: MovedRow) => void setTimeout(() => open(row));
		moveRow = ask;
		return () => {
			over = true;
			if (moveRow === ask) moveRow = undefined;
		};
	}, []);
	const popup = usePopup();
	const mayCreate = useMayCreate(spaces);
	const own = useWorkspace(current?.id, NO_READ);
	const mayEdit = own.kind === "ready" && own.held.can.rename !== undefined;
	const nowhere = useNowhere();
	const elsewhere = useStartElsewhere(spaces);
	useCommand(SwitchSpace, spaces.rows.length === 0 ? undefined : () => popup.onOpenChange(true));
	// With no place in the address, the page goes on in the last one; the main one shows there as it is.
	useEffect(() => {
		const back = nowhere ? spaces.rows.find((row) => row.id === last) : undefined;
		if (back !== undefined) links.replace({ kind: "workspace", workspace: back.id });
	}, [nowhere, spaces, last, links]);
	useEffect(() => {
		if (elsewhere !== undefined)
			links.replace(
				{ kind: "workspace", workspace: elsewhere },
				{ kind: "app", app: CodingApp, piece: ["~new", elsewhere] },
			);
	}, [elsewhere, links]);
	const [fits, measure] = useRoom(spaces.rows.length, compact);
	const go = (space: WorkspaceId) => {
		if (space === spaces.pi) setLast(null);
		links.open({ kind: "workspace", workspace: space });
	};
	const [shown, hidden] = useMemo(() => split(spaces.rows, current, fits), [spaces, current, fits]);
	const leave = () => {
		const at = spaces.rows.findIndex((row) => row.id === current?.id);
		const next = spaces.rows[at + 1] ?? spaces.rows[at - 1];
		if (next !== undefined) go(next.id);
	};
	const done = () => setSheet(undefined);
	const { hub } = spaces;
	const options = (archived: ArchivedSpaces) => (
		<Options
			archived={archived}
			asked={asked}
			current={current}
			go={go}
			mayCreate={mayCreate}
			mayEdit={mayEdit}
			open={setSheet}
			popup={popup}
			spaces={spaces}
			trigger={<More asked={asked} compact={compact} hidden={hidden} spaces={spaces} />}
		/>
	);
	if (spaces.rows.length === 0 && hub === undefined) return null;
	return (
		<nav aria-label={t("switcher")} className={styles.switcher} data-compact={compact ? "" : undefined}>
			<ul className={styles.chips} ref={measure}>
				{shown.map((row) => (
					<li data-current={row === current ? "" : undefined} key={row.id}>
						<Chip asked={asked} compact={compact} current={row === current} go={go} row={row} spaces={spaces} />
					</li>
				))}
			</ul>
			{hub === undefined ? (
				options(NONE)
			) : (
				<WithArchived hub={hub}>
					{(archived) => (
						<>
							{options(archived)}
							{sheet === "archived" ? (
								<Archived hub={hub} more={archived.more} onClose={done} onRestored={go} rows={archived.rows} />
							) : null}
						</>
					)}
				</WithArchived>
			)}
			{moving === undefined ? null : (
				<MoveTo key={moving.workspace} moved={moving} onClose={() => setMoving(undefined)} spaces={spaces} />
			)}
			{sheet === "create" ? <Create onClose={done} onMade={go} spaces={spaces} /> : null}
			{current === undefined ? null : (
				<>
					{sheet === "edit" ? (
						current.main ? (
							<EditMain onClose={done} space={current} />
						) : (
							<Edit onClose={done} space={current} />
						)
					) : null}
					{sheet === "bring" ? <Bring onClose={done} places={spaces.strays} space={current} /> : null}
					{sheet === "loose" ? <Bring onClose={done} places={spaces.loose} space={current} /> : null}
					{sheet === "archive" && hub !== undefined ? (
						<Archive hub={hub} leave={leave} onClose={done} space={current} />
					) : null}
					{sheet === "remove" ? <Remove leave={leave} onClose={done} space={current} /> : null}
				</>
			)}
		</nav>
	);
}

const NO_READ = [] as const;
const NONE: ArchivedSpaces = { rows: [], more: undefined };
const SCREEN = { screen: workspacesWeb.id("archived") };

function WithArchived({
	hub,
	children,
}: {
	readonly hub: WorkspaceId;
	readonly children: (archived: ArchivedSpaces) => ReactNode;
}) {
	const list = useArchived(hub, SCREEN);
	if (list.kind !== "ready") return children(NONE);
	return children({
		rows: list.rows.filter((row) => row.kind === Space.name),
		more: list.moreAfter ? list.more : undefined,
	});
}

/** Asked again when a space comes or goes: the first one makes the hub, where another role may count. */
function useMayCreate({ hub }: SpacesHere): boolean {
	const server = useHeld(Spaces, {}, NO_READ);
	const plain = server.kind === "ready" ? server.held.plain : undefined;
	const [may, setMay] = useState(false);
	useEffect(() => {
		if (plain === undefined) return;
		let over = false;
		void hub;
		plain.mayCreate({}, BACKGROUND).then(
			(answer) => {
				if (!over) setMay(answer);
			},
			() => {},
		);
		return () => {
			over = true;
		};
	}, [plain, hub]);
	return may;
}

/** How many icons beside the current one's fit, measured as the sidebar is resized. */
function useRoom(count: number, compact: boolean): readonly [number, (list: HTMLElement | null) => void] {
	const narrow = useNarrowViewport();
	const [list, setList] = useState<HTMLElement | null>(null);
	const [width, setWidth] = useState<number>();
	useLayoutEffect(() => {
		if (list === null || compact) return;
		// The row's, which how many show doesn't change; its list's gives way to the ⋯.
		const row = list.parentElement ?? list;
		const read = () => {
			const { paddingInlineStart, paddingInlineEnd } = getComputedStyle(row);
			setWidth(row.clientWidth - Number.parseFloat(paddingInlineStart) - Number.parseFloat(paddingInlineEnd));
		};
		read();
		const observer = new ResizeObserver(read);
		observer.observe(row);
		return () => observer.disconnect();
	}, [list, compact]);
	if (compact) return [COLLAPSED_MAX, setList];
	const { icon, current, more, count: said } = narrow ? ROOM.touch : ROOM.pointer;
	if (width === undefined) return [count, setList];
	const fits = (room: number) => 1 + Math.max(0, Math.floor((room - current) / icon));
	const all = fits(width - more);
	return [all >= count ? count : fits(width - more - said), setList];
}

/** The first `fits` spaces in their order, the current one always among them; the others. */
function split(rows: readonly SpaceRow[], current: SpaceRow | undefined, fits: number) {
	if (rows.length <= fits) return [rows, []] as const;
	const shown = new Set(rows.slice(0, fits));
	if (current !== undefined && !shown.has(current)) {
		shown.delete(rows[fits - 1]!);
		shown.add(current);
	}
	return [rows.filter((row) => shown.has(row)), rows.filter((row) => !shown.has(row))] as const;
}

type One = {
	readonly row: SpaceRow;
	readonly current: boolean;
	readonly asked: Asked;
	readonly spaces: SpacesHere;
	readonly go: (space: WorkspaceId) => void;
};

function useOne({ row, current, asked, spaces }: Omit<One, "go">) {
	const { t } = useMessages(messages);
	const words = useWords();
	const status = useStatus(row, spaces, asked);
	const says = words(status);
	const name = current ? t("current", row.name) : row.name;
	return { status, says, label: says === "" ? name : `${name}: ${says}` };
}

function Chip({ compact, ...one }: One & { readonly compact: boolean }) {
	const { row, current, go } = one;
	const { status, says, label } = useOne(one);
	return (
		<Tip side={compact ? "inline-end" : "top"} tip={says === "" ? row.name : `${row.name} · ${says}`}>
			<button
				aria-current={current ? "true" : undefined}
				aria-label={label}
				className={styles.chip}
				data-space={row.id}
				data-status={statusOf(status)}
				onClick={() => go(row.id)}
				type="button"
			>
				<span className={styles.icon}>
					<Badge look={row.look} />
					<StatusMark status={status} />
				</span>
				{current && !compact ? <span className={styles.name}>{row.name}</span> : null}
			</button>
		</Tip>
	);
}

/** The ⋯, with how many spaces are only in it and the most pressing thing any of those asks for. */
function More({
	hidden,
	asked,
	compact,
	spaces,
	...props
}: {
	readonly spaces: SpacesHere;
	readonly hidden: readonly SpaceRow[];
	readonly asked: Asked;
	readonly compact: boolean;
}) {
	const { t } = useMessages(messages);
	const [asks, setAsks] = useState<ReadonlyMap<WorkspaceId, Status>>(new Map());
	const words = useWords();
	const sum = { failed: 0, waiting: 0, working: 0 };
	for (const row of hidden) {
		const each = asks.get(row.id);
		sum.failed += each?.failed ?? 0;
		sum.waiting += each?.waiting ?? 0;
		sum.working += each?.working ?? 0;
	}
	const says = words(sum);
	const label = hidden.length === 0 ? t("menu") : `${t("menuMore", hidden.length)}${says === "" ? "" : `: ${says}`}`;
	return (
		<button {...props} aria-label={label} className={styles.more} data-spaces-menu="" title={label} type="button">
			{hidden.map((row) => (
				<Listen asked={asked} key={row.id} row={row} spaces={spaces} tell={setAsks} />
			))}
			{hidden.length === 0 ? null : (
				<span className={styles.count}>
					+{hidden.length}
					<StatusMark status={sum} />
				</span>
			)}
			{hidden.length > 0 && compact ? null : <MoreHorizIcon />}
		</button>
	);
}

/** Holds what one hidden space asks for, drawing nothing. */
function Listen({
	row,
	asked,
	spaces,
	tell,
}: {
	readonly spaces: SpacesHere;
	readonly row: SpaceRow;
	readonly asked: Asked;
	readonly tell: (change: (before: ReadonlyMap<WorkspaceId, Status>) => ReadonlyMap<WorkspaceId, Status>) => void;
}) {
	const status = useStatus(row, spaces, asked);
	useEffect(() => tell((before) => new Map(before).set(row.id, status)), [tell, row.id, status]);
	return null;
}

type OptionsProps = {
	readonly spaces: SpacesHere;
	readonly current: SpaceRow | undefined;
	readonly archived: ArchivedSpaces;
	readonly asked: Asked;
	readonly mayCreate: boolean;
	readonly mayEdit: boolean;
	readonly go: (space: WorkspaceId) => void;
	readonly open: (sheet: Sheet) => void;
	readonly popup: ReturnType<typeof usePopup>;
	readonly trigger: ReactElement;
};

type Act = {
	readonly id: Sheet | "settings";
	readonly label: string;
	readonly Icon: ComponentType;
	readonly danger?: true;
	readonly run: () => void;
};

/** What this person may do: nothing is offered to be refused. */
function useActs({ spaces, current, archived, mayCreate, mayEdit, open }: OptionsProps): readonly Act[] {
	const { t } = useMessages(messages);
	const links = useLinks();
	const { mayMoveOut, mayBring } = spaces;
	const strays = spaces.strays.length;
	const sheet = (id: Sheet, label: string, Icon: ComponentType): Act => ({ id, label, Icon, run: () => open(id) });
	const acts: Act[] = [];
	if (mayCreate) acts.push(sheet("create", t("create"), AddIcon));
	if (current !== undefined) {
		if (mayEdit) acts.push(sheet("edit", t("edit", current.name), EditIcon));
		// The main one's are Global settings, in Pi's own foot right above.
		if (!current.main)
			acts.push({
				id: "settings",
				label: t("settings", current.name),
				Icon: SettingsIcon,
				run: () => links.open({ kind: "workspace", workspace: current.id }, { kind: "settings" }),
			});
		const main = spaces.rows.find((row) => row.main);
		if (mayBring && !current.main && main !== undefined && strays > 0)
			acts.push(sheet("bring", t("bring", strays, current.name, main.name), MoveUpIcon));
		if (mayMoveOut && spaces.loose.length > 0)
			acts.push(sheet("loose", t("loose", spaces.loose.length, current.name), MoveUpIcon));
		if (mayMoveOut && !current.main) {
			acts.push(sheet("archive", t("archive", current.name), ArchiveIcon));
			acts.push({ ...sheet("remove", t("remove", current.name), DeleteIcon), danger: true });
		}
	}
	if (mayMoveOut && archived.rows.length > 0) {
		const count = archived.rows.length;
		const label = archived.more === undefined ? t("archived", count) : t("archivedMany", count);
		acts.push(sheet("archived", label, UnarchiveIcon));
	}
	return acts;
}

/** The list of spaces with what each asks for, then what may be done: a menu, on a phone a sheet. */
function Options(props: OptionsProps) {
	const { t } = useMessages(messages);
	const narrow = useNarrowViewport();
	const acts = useActs(props);
	const { spaces, current, asked, go, popup, trigger } = props;
	// An act waits for the sheet's end: what it opens is a step of the page's history of its own.
	const next = useRef<(() => void) | undefined>(undefined);
	if (narrow)
		return (
			<>
				<span className={styles.trigger} onClickCapture={() => popup.onOpenChange(true)}>
					{trigger}
				</span>
				{popup.open ? (
					<RowSheet
						data={{ "data-spaces-popup": "" }}
						Icon={LayersIcon}
						line={null}
						onClose={() => {
							popup.onOpenChange(false);
							next.current?.();
							next.current = undefined;
						}}
						title={t("switcher")}
					>
						{({ close }) => (
							<RowList>
								{spaces.rows.map((row) => (
									<PhoneRow
										asked={asked}
										current={row === current}
										go={go}
										key={row.id}
										row={row}
										spaces={spaces}
									/>
								))}
								{acts.map(({ id, label, Icon, danger, run }) => (
									<ActionRow
										data={{ "data-spaces-act": id }}
										danger={danger === true}
										Icon={Icon}
										key={id}
										label={label}
										onChoose={() => {
											next.current = run;
											close();
										}}
										plain={danger !== true}
									/>
								))}
							</RowList>
						)}
					</RowSheet>
				) : null}
			</>
		);
	return (
		<Menu.Root popup={popup}>
			<Menu.Trigger render={trigger} />
			<Menu.Portal>
				<Menu.Positioner align="end" side="top" sideOffset={8}>
					<Menu.Popup className={styles.menu} data-spaces-popup="">
						{spaces.rows.map((row) => (
							<MenuRow asked={asked} current={row === current} go={go} key={row.id} row={row} spaces={spaces} />
						))}
						{spaces.rows.length === 0 ? null : <Menu.Separator />}
						{acts.map(({ id, label, Icon, danger, run }) => (
							<Menu.Item
								className={danger === true ? styles.danger : undefined}
								closeOnClick
								data-spaces-act={id}
								icon={<Icon />}
								key={id}
								onClick={run}
							>
								<span className={styles.act}>{label}</span>
							</Menu.Item>
						))}
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

/** A space in the menu: its name, and in words what it asks for. */
function Words({ row, status, says }: { readonly row: SpaceRow; readonly status: Status; readonly says: string }) {
	return (
		<span className={styles.item}>
			<span className={styles.act}>{row.name}</span>
			{says === "" ? null : (
				<small>
					<StatusMark status={status} />
					{says}
				</small>
			)}
		</span>
	);
}

function MenuRow(one: One) {
	const { row, current, go } = one;
	const { status, says } = useOne(one);
	return (
		<Menu.Item
			aria-current={current ? "true" : undefined}
			closeOnClick
			data-space-item={row.id}
			endAdornment={current ? <CheckIcon /> : undefined}
			icon={<Badge look={row.look} />}
			onClick={() => go(row.id)}
		>
			<Words row={row} says={says} status={status} />
		</Menu.Item>
	);
}

function PhoneRow(one: One) {
	const { row, current, go } = one;
	const { status, says } = useOne(one);
	return (
		<ChoiceRow
			current={current}
			data={{ "data-space-item": row.id }}
			end={current ? <CheckIcon /> : undefined}
			Icon={undefined}
			name={
				<span className={styles.named}>
					<Badge look={row.look} />
					<Words row={row} says={says} status={status} />
				</span>
			}
			onChoose={() => go(row.id)}
		/>
	);
}
