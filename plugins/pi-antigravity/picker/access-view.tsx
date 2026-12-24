// The access modes on the page: a button naming the one in effect, which opens a small card to choose another. It is in
// the model card's foot and beside a composer's model.
import { SegmentedControl, Text } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	EditIcon,
	ErrorLine,
	ExpandLessIcon,
	Popover,
	SettingsIcon,
	TerminalIcon,
	useMessages,
	usePopup,
	VisibilityIcon,
} from "@earendil-works/pi-roam/v1/web";
import { useRef, useState } from "react";
import { CODEX } from "../harnesses.ts";
import { type Mode, MODES, useAccess } from "./access.ts";
import { messages } from "./messages.ts";
import styles from "./model-picker.module.css";

const ICONS = { read: VisibilityIcon, edit: EditIcon, full: TerminalIcon, custom: SettingsIcon } as const;

/** The button and its card; nothing while the access isn't known. `harness`: the one the chosen model runs in. */
export function AccessButton({ workspace, harness }: { readonly workspace: WorkspaceId; readonly harness?: string }) {
	const { t } = useMessages(messages);
	const access = useAccess(workspace);
	const popup = usePopup();
	// The mode under the pointer or the focus is told before it is chosen.
	const [looked, setLooked] = useState<Mode>();
	const card = useRef<HTMLDivElement>(null);
	if (access === undefined) return null;
	const { mode, choose, why } = access;
	const shown = looked ?? mode;
	const Icon = ICONS[mode];
	return (
		<Popover.Root popup={popup}>
			<Popover.Trigger
				aria-label={`${t("access")}: ${t("mode", mode)}`}
				className={styles.access}
				data-access={mode}
				type="button"
			>
				<Icon />
				<span>{t("mode", mode)}</span>
				<ExpandLessIcon />
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner align="end" side="top" sideOffset={6}>
					<Popover.Popup
						aria-label={t("access")}
						className={styles.accessCard}
						data-access-card=""
						// The focus starts on the mode in effect: the first one's words would read as if it were chosen.
						initialFocus={() => card.current?.querySelector<HTMLElement>("[aria-pressed=true]") ?? card.current}
						ref={card}
					>
						<Text className={styles.quiet}>{t("access")}</Text>
						<SegmentedControl.Root
							aria-label={t("access")}
							className={styles.modes}
							disabled={choose === undefined || access.pending}
							onValueChange={([next]) => next !== undefined && choose?.(next)}
							value={mode === "custom" ? [] : [mode]}
						>
							{MODES.map((each) => {
								const Each = ICONS[each];
								return (
									<SegmentedControl.Item
										aria-label={t("mode", each)}
										data-access-mode={each}
										key={each}
										onBlur={() => setLooked(undefined)}
										onFocus={() => setLooked(each)}
										onPointerEnter={() => setLooked(each)}
										onPointerLeave={() => setLooked(undefined)}
										value={each}
									>
										<Each />
									</SegmentedControl.Item>
								);
							})}
						</SegmentedControl.Root>
						{/* All the modes' words in one place, one of them seen: a card growing under the pointer would move the buttons. */}
						<div className={styles.modeWords}>
							{([...MODES, "custom"] as const).map((each) => (
								<div aria-hidden={each !== shown} data-shown={each === shown ? "" : undefined} key={each}>
									<Text>{t("mode", each)}</Text>
									<Text className={styles.quiet}>{t("modeHint", each)}</Text>
									{each === "edit" && harness === CODEX.id ? (
										<Text className={styles.quiet}>{t("codexReads")}</Text>
									) : null}
									{each === "full" ? null : <Text className={styles.quiet}>{t("othersApart")}</Text>}
								</div>
							))}
						</div>
						{why === undefined ? null : <Text>{t(why === "place" ? "accessPlace" : "accessRole")}</Text>}
						<ErrorLine text={access.error} />
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}
