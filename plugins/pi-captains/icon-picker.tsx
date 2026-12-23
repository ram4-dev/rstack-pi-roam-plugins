// Picking a captain's icon: the library, asked of the server as the sheet opens, searched here.

import { Button, Skeleton, Stack } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	RowNote,
	SearchField,
	SheetFrame,
	useAction,
	useHeld,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useDialog } from "@earendil-works/pi-roam/v1/web/kit";
import { type ReactNode, useDeferredValue, useEffect, useMemo, useState } from "react";
import styles from "./captains.module.css";
import type { Icon, LibraryIcon } from "./contract.ts";
import { CaptainIcon, Drawn } from "./icon.tsx";
import { IconLibrary } from "./icon-library.ts";
import { findIcons } from "./icon-search.ts";
import { messages } from "./messages.ts";
import { useLogbook } from "./use-logbook.ts";

const ICON = ["icon"] as const;
/** How many icons show at first, and how many more each time. */
const STEP = 180;

/** Picks an icon for captain `workspace`, saved at once. */
export function IconPicker({ workspace, onClose }: { readonly workspace: WorkspaceId; readonly onClose: () => void }) {
	const logbook = useLogbook(workspace, ICON);
	const held = logbook.kind === "ready" ? logbook.held : undefined;
	const edit = held?.can.edit;
	const saving = useAction(edit);
	return (
		<IconSheet
			busy={saving.pending || edit === undefined}
			chosen={held?.data.icon?.name ?? null}
			error={saving.error}
			onClose={onClose}
			onPick={async (icon) => {
				if (edit === undefined) return false;
				return (await saving.run((ctx) => edit.setIcon({ name: icon?.name ?? null }, ctx))).kind === "done";
			}}
		/>
	);
}

type IconSheetProps = {
	/** The icon chosen now, by its name; `null`: the ship's wheel. */
	readonly chosen: string | null;
	/** Takes the pick (`null`: the ship's wheel); answers whether the sheet closes. */
	readonly onPick: (icon: Icon | null) => boolean | Promise<boolean>;
	readonly busy?: boolean;
	readonly error?: string | undefined;
	readonly onClose: () => void;
};

/** The library in a sheet of its own. */
export function IconSheet({ onClose, ...props }: IconSheetProps) {
	const { t } = useMessages(messages);
	const { sheet, open } = useDialog(onClose);
	return open ? (
		<SheetFrame onClose={sheet.close} title={t("changeIcon")}>
			<Library close={sheet.close} {...props} />
		</SheetFrame>
	) : null;
}

const NO_READ = [] as const;

function Library({
	chosen,
	onPick,
	busy = false,
	error,
	close,
}: Omit<IconSheetProps, "onClose"> & { readonly close: () => void }) {
	const { t } = useMessages(messages);
	const hold = useHeld(IconLibrary, {}, NO_READ);
	const library = hold.kind === "ready" ? hold.held : undefined;
	const loading = useAction(library);
	const [icons, setIcons] = useState<readonly LibraryIcon[]>();
	const [query, setQuery] = useState("");
	const [shown, setShown] = useState(STEP);
	const { run } = loading;
	useEffect(() => {
		if (library === undefined || icons !== undefined) return;
		void run((ctx) => library.plain.all({}, ctx)).then((got) => {
			if (got.kind === "done") setIcons(got.value);
		});
	}, [library, icons, run]);
	const asked = useDeferredValue(query);
	const found = useMemo(() => (icons === undefined ? undefined : findIcons(icons, asked)), [icons, asked]);
	const failed = hold.kind === "failed" ? hold.error : (loading.error ?? error);
	const pick = async (icon: Icon | null) => {
		if (await onPick(icon)) close();
	};
	return (
		<Stack align="stretch" data-captain-icons="" gap="small">
			<SearchField
				onChange={(next) => {
					setQuery(next);
					setShown(STEP);
				}}
				placeholder={t("searchIcons")}
				value={query}
			/>
			{found === undefined ? (
				failed === undefined ? (
					<Skeleton />
				) : null
			) : found.length === 0 ? (
				<RowNote>{t("noIcons")}</RowNote>
			) : (
				<div className={styles.icons}>
					{asked === "" ? (
						<Pick busy={busy} chosen={chosen === null} label={t("defaultIcon")} onPick={() => pick(null)}>
							<CaptainIcon />
						</Pick>
					) : null}
					{found.slice(0, shown).map(({ name, nodes }) => (
						<Pick
							busy={busy}
							chosen={chosen === name}
							key={name}
							label={name}
							onPick={() => pick({ name, nodes })}
						>
							<Drawn nodes={nodes} />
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
		</Stack>
	);
}

function Pick({
	label,
	chosen,
	busy,
	onPick,
	children,
}: {
	readonly label: string;
	readonly chosen: boolean;
	readonly busy: boolean;
	readonly onPick: () => void;
	readonly children: ReactNode;
}) {
	return (
		<button
			aria-label={label}
			aria-pressed={chosen}
			className={styles.pick}
			data-captain-pick={label}
			disabled={busy}
			onClick={onPick}
			title={label}
			type="button"
		>
			{children}
		</button>
	);
}
