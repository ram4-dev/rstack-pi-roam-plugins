// The start screen's machine: a button beside the access that names the machine the session will work on, and a list to
// choose another before the first message. The choice is the start screen's own (its "Work in…" sentence says it too).
import { Dropdown } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	ComputerIcon,
	ExpandMoreIcon,
	useMessages,
	usePopup,
	useThings,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { useMachines } from "@earendil-works/pi-roam/v1/web/environments";
import { commandsAt, useCommandsVersion } from "@earendil-works/pi-roam/v1/web/kit";
import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import { messages } from "./messages.ts";
import styles from "./model-picker.module.css";
import { machineOf, pickOf, type StartChoice, sameStart, startChoiceOf } from "./start-choice.ts";

const INFO = ["info"] as const;
const DEVICE = { kind: ThisDevice } as const;
/** Pi's own Change location…, which the start screen handles. */
const CHANGE_LOCATION = "pi.sessions.change-location";

/** The button, on a start screen; nothing in a session, whose composer has Pi's own. */
export function StartMachine({ workspace }: { readonly workspace: WorkspaceId }) {
	const place = useWorkspace(workspace, INFO);
	if (place.kind !== "ready" || place.held.data.info.kind === SessionWorkspace.name) return null;
	return <AtPlace workspace={workspace} />;
}

function AtPlace({ workspace }: { readonly workspace: WorkspaceId }) {
	const anchor = useRef<HTMLSpanElement>(null);
	const start = useStartChoice(workspace, anchor);
	return (
		<>
			<span hidden ref={anchor} />
			{start === undefined ? null : <Machine start={start} />}
		</>
	);
}

/** The start screen's location around `anchor`, followed: it draws its footer anew with each change of it. */
function useStartChoice(workspace: WorkspaceId, anchor: RefObject<HTMLElement | null>): StartChoice | undefined {
	const [start, setStart] = useState<StartChoice>();
	// The handler comes once the place's defaults are known.
	useCommandsVersion();
	// Each render: the screen's sentence, which has the handler, comes before the composer and is up to date by now.
	useLayoutEffect(() => {
		const command = commandsAt(anchor.current).find((each) => each.command === CHANGE_LOCATION);
		// Under an open menu the screen's commands are out of reach: what was known stays.
		const next = startChoiceOf(command?.handler.run(undefined));
		if (next !== undefined) setStart((last) => (sameStart(last, next) ? last : next));
	});
	return start?.workspace === workspace ? start : undefined;
}

function Machine({ start }: { readonly start: StartChoice }) {
	const { t } = useMessages(messages);
	const popup = usePopup();
	const machines = useMachines(start.workspace);
	const devices = useThings(start.workspace, DEVICE);
	if (machines.kind !== "ready" || devices.kind !== "ready") return null;
	// This device implements the machine interface: its thing's id is a machine's.
	const device = devices.rows[0]?.thing as MachineId | undefined;
	const at = machineOf(start.value, device);
	const rows = machines.rows.filter((row) => row.access === "use" || row.machine === at);
	if (rows.length === 0) return null;
	const name = rows.find((row) => row.machine === at)?.name ?? t("chooseMachine");
	const choose = (machine: MachineId | null) => {
		if (machine === null) return;
		const pick = pickOf(start, machine, device);
		if (pick === "preset") start.preset?.onPick();
		else if (pick === "scratch") start.onChange({ kind: "scratch", machine });
	};
	return (
		<Dropdown.Root onOpenChange={popup.onOpenChange} onValueChange={choose} open={popup.open} value={at ?? null}>
			<Dropdown.Trigger
				aria-label={`${t("machine")}: ${name}`}
				className={styles.access}
				data-start-machine={at ?? ""}
				density="compact"
				variant="ghost"
			>
				<ComputerIcon />
				<span className={styles.machineName}>{name}</span>
				<ExpandMoreIcon />
			</Dropdown.Trigger>
			<Dropdown.Portal>
				<Dropdown.Positioner>
					<Dropdown.Popup data-start-machines="">
						<Dropdown.List>
							{rows.map((row) => {
								const offline = row.status === "unavailable";
								const pick = pickOf(start, row.machine, device);
								return (
									<Dropdown.Item
										data-start-machine-option={row.machine}
										disabled={offline || row.access !== "use"}
										key={row.machine}
										value={row.machine}
									>
										<Dropdown.ItemText>{row.name}</Dropdown.ItemText>
										<span className={styles.machineHint}>
											{offline ? t("machineOffline") : pick === "current" ? null : t("machineGives", pick)}
										</span>
										<Dropdown.ItemIndicator />
									</Dropdown.Item>
								);
							})}
						</Dropdown.List>
					</Dropdown.Popup>
				</Dropdown.Positioner>
			</Dropdown.Portal>
		</Dropdown.Root>
	);
}
