// Picking a collie's face: the drawings and the colour behind them, an emoji, or an icon of the library. The last two are
// asked of the server as their tab opens, and searched here.

import { Button, SegmentedControl, Skeleton } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	AddIcon,
	ErrorLine,
	Popover,
	RowNote,
	SearchField,
	SheetFrame,
	useAction,
	useHeld,
	useMessages,
	usePopup,
} from "@earendil-works/pi-roam/v1/web";
import { useDialog } from "@earendil-works/pi-roam/v1/web/kit";
import {
	type CSSProperties,
	type ReactNode,
	useDeferredValue,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { CLASSIC, COLLIES, type Collie, collieIcon, collieIn, collieOf, EMOJI, GROUNDS } from "./avatar.ts";
import type { Icon, LibraryIcon } from "./contract.ts";
import { CollieFace, Face } from "./icon.tsx";
import { IconLibrary } from "./icon-library.ts";
import styles from "./icon-picker.module.css";
import { findIcons } from "./icon-search.ts";
import { messages } from "./messages.ts";
import { useLogbook } from "./use-logbook.ts";

const ICON = ["icon"] as const;
/** How many icons show at first, and how many more each time. */
const STEP = 180;
const TABS = ["collie", "emojis", "icons"] as const;
type Tab = (typeof TABS)[number];

type FacesProps = {
	/** The icon chosen now, by its name. */
	readonly chosen: string;
	/** Takes the pick; answers whether it was taken. */
	readonly onPick: (icon: Icon) => boolean | Promise<boolean>;
	readonly busy?: boolean;
	readonly error?: string | undefined;
};

/** Picks a face for the collie at `workspace`, saved at once, in a sheet of its own. */
export function IconPicker({ workspace, onClose }: { readonly workspace: WorkspaceId; readonly onClose: () => void }) {
	const { t } = useMessages(messages);
	const { sheet, open } = useDialog(onClose);
	const logbook = useLogbook(workspace, ICON);
	const held = logbook.kind === "ready" ? logbook.held : undefined;
	const edit = held?.can.edit;
	const saving = useAction(edit);
	if (!open) return null;
	return (
		<SheetFrame onClose={sheet.close} title={t("changeIcon")}>
			{held === undefined ? (
				<Skeleton />
			) : (
				<Faces
					busy={saving.pending || edit === undefined}
					chosen={held.data.icon?.name ?? collieIcon(collieOf(workspace)).name}
					close={sheet.close}
					error={saving.error}
					onPick={async ({ name }) => {
						if (edit === undefined) return false;
						return (await saving.run((ctx) => edit.setIcon({ name }, ctx))).kind === "done";
					}}
				/>
			)}
		</SheetFrame>
	);
}

/** The face as a button, and what it may be in a popover under it. */
export function FaceButton({
	icon,
	onPick,
	disabled,
}: {
	readonly icon: Icon;
	readonly onPick: (icon: Icon) => void;
	readonly disabled: boolean;
}) {
	const { t } = useMessages(messages);
	const popup = usePopup();
	return (
		<Popover.Root popup={popup}>
			<Popover.Trigger
				render={
					<button
						aria-label={t("changeIcon")}
						className={styles.tile}
						data-captain-make-icon={icon.name}
						disabled={disabled}
						title={t("changeIcon")}
						type="button"
					>
						<Face icon={icon} />
					</button>
				}
			/>
			<Popover.Portal>
				<Popover.Positioner align="center" side="bottom" sideOffset={8}>
					<Popover.Popup aria-label={t("changeIcon")} className={styles.popup}>
						<Faces
							chosen={icon.name}
							close={() => popup.onOpenChange(false)}
							onPick={(picked) => {
								onPick(picked);
								return true;
							}}
						/>
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}

/** The three kinds of face, on the tab of the one chosen now. */
function Faces({ chosen, onPick, busy = false, error, close }: FacesProps & { readonly close: () => void }) {
	const { t } = useMessages(messages);
	const [tab, setTab] = useState<Tab>(() =>
		collieIn(chosen) !== undefined ? "collie" : chosen.startsWith(EMOJI) ? "emojis" : "icons",
	);
	return (
		<div className={styles.faces} data-captain-icons={tab}>
			<SegmentedControl.Root<Tab>
				aria-label={t("changeIcon")}
				density="compact"
				onValueChange={([next]) => {
					if (next !== undefined) setTab(next);
				}}
				value={[tab]}
			>
				{TABS.map((each) => (
					<SegmentedControl.Item data-captain-icons-tab={each} key={each} value={each}>
						{t(`${each}Tab`)}
					</SegmentedControl.Item>
				))}
			</SegmentedControl.Root>
			{tab === "collie" ? (
				<Collies busy={busy} chosen={collieIn(chosen)} onPick={(collie) => void onPick(collieIcon(collie))} />
			) : (
				<Library busy={busy} chosen={chosen} close={close} emojis={tab === "emojis"} key={tab} onPick={onPick} />
			)}
			<ErrorLine text={error} />
		</div>
	);
}

/** A collie and the colour behind it: two choices, so a pick closes nothing. */
function Collies({
	chosen,
	busy,
	onPick,
}: {
	readonly chosen: Collie | undefined;
	readonly busy: boolean;
	readonly onPick: (collie: Collie) => void;
}) {
	const { t } = useMessages(messages);
	const now = chosen ?? CLASSIC;
	const own = chosen !== undefined && !(GROUNDS as readonly string[]).includes(chosen.ground);
	// Never disabled while one is saved: the keyboard would lose its place.
	const pick = (next: Partial<Collie>) => {
		if (!busy) onPick({ ...now, ...next });
	};
	return (
		<>
			<div className={styles.collies}>
				{COLLIES.map((collie) => (
					<Pick
						chosen={chosen?.collie === collie}
						key={collie}
						label={t("collieNamed", collie)}
						name={collie}
						onPick={() => pick({ collie })}
					>
						<CollieFace collie={collie} ground={now.ground} />
					</Pick>
				))}
			</div>
			<fieldset aria-label={t("ground")} className={styles.grounds}>
				{GROUNDS.map((ground) => (
					<button
						aria-label={t("groundNamed", ground)}
						aria-pressed={chosen?.ground === ground}
						className={styles.ground}
						data-captain-ground={ground}
						key={ground}
						onClick={() => pick({ ground })}
						style={{ "--ground": `#${ground}` } as CSSProperties}
						type="button"
					/>
				))}
				<OwnGround ground={now.ground} onPick={(ground) => pick({ ground })} pressed={own} />
			</fieldset>
		</>
	);
}

/** Any other colour, by the system's own picker: taken as that one closes, not at each colour passed over. */
function OwnGround({
	ground,
	pressed,
	onPick,
}: {
	readonly ground: string;
	readonly pressed: boolean;
	readonly onPick: (ground: string) => void;
}) {
	const { t } = useMessages(messages);
	const field = useRef<HTMLInputElement>(null);
	const latest = useRef(onPick);
	latest.current = onPick;
	useLayoutEffect(() => {
		if (field.current !== null) field.current.value = `#${ground}`;
	}, [ground]);
	useEffect(() => {
		const input = field.current;
		if (input === null) return;
		// React's `onChange` is the DOM's `input`.
		const take = () => latest.current(input.value.slice(1).toLowerCase());
		input.addEventListener("change", take);
		return () => input.removeEventListener("change", take);
	}, []);
	return (
		<label
			className={styles.ground}
			data-own=""
			data-pressed={pressed ? "" : undefined}
			style={pressed ? ({ "--ground": `#${ground}` } as CSSProperties) : undefined}
			title={t("ownGround")}
		>
			<AddIcon aria-hidden="true" />
			<input aria-label={t("ownGround")} data-captain-own-ground="" ref={field} type="color" />
		</label>
	);
}

const NO_READ = [] as const;

function Library({
	emojis,
	chosen,
	onPick,
	busy,
	close,
}: Omit<FacesProps, "error"> & { readonly emojis: boolean; readonly busy: boolean; readonly close: () => void }) {
	const { t } = useMessages(messages);
	const hold = useHeld(IconLibrary, {}, NO_READ);
	const library = hold.kind === "ready" ? hold.held : undefined;
	const loading = useAction(library);
	const [all, setAll] = useState<readonly LibraryIcon[]>();
	const [query, setQuery] = useState("");
	const [shown, setShown] = useState(STEP);
	const { run } = loading;
	useEffect(() => {
		if (library === undefined || all !== undefined) return;
		void run((ctx) => library.plain.all({}, ctx)).then((got) => {
			if (got.kind === "done") setAll(got.value.filter(({ name }) => name.startsWith(EMOJI) === emojis));
		});
	}, [library, all, emojis, run]);
	const asked = useDeferredValue(query);
	const found = useMemo(() => (all === undefined ? undefined : findIcons(all, asked)), [all, asked]);
	const failed = hold.kind === "failed" ? hold.error : loading.error;
	return (
		<>
			<SearchField
				onChange={(next) => {
					setQuery(next);
					setShown(STEP);
				}}
				placeholder={t(emojis ? "searchEmojis" : "searchIcons")}
				value={query}
			/>
			{found === undefined ? (
				failed === undefined ? (
					<Skeleton />
				) : null
			) : found.length === 0 ? (
				<RowNote>{t(emojis ? "noEmojis" : "noIcons")}</RowNote>
			) : (
				<div className={styles.icons}>
					{found.slice(0, shown).map(({ name, nodes }) => (
						<Pick
							busy={busy}
							chosen={chosen === name}
							key={name}
							label={emojis ? name.slice(EMOJI.length) : name}
							name={name}
							onPick={async () => {
								if (await onPick({ name, nodes })) close();
							}}
						>
							<Face icon={{ name, nodes }} />
						</Pick>
					))}
				</div>
			)}
			{found !== undefined && found.length > shown ? (
				<Button hierarchy="tertiary" onClick={() => setShown(shown + STEP)}>
					{t("more")}
				</Button>
			) : null}
			<ErrorLine text={failed} />
		</>
	);
}

function Pick({
	name,
	label,
	chosen,
	busy = false,
	onPick,
	children,
}: {
	readonly name: string;
	readonly label: string;
	readonly chosen: boolean;
	readonly busy?: boolean;
	readonly onPick: () => void;
	readonly children: ReactNode;
}) {
	return (
		<button
			aria-label={label}
			aria-pressed={chosen}
			className={styles.pick}
			data-captain-pick={name}
			disabled={busy}
			onClick={onPick}
			title={label}
			type="button"
		>
			{children}
		</button>
	);
}
