// Where the session about to start will work, as the start screen has it, and what choosing a machine there does.
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { LocationChoice, LocationChoiceOrNull } from "@earendil-works/pi-roam/v1/sessions";
import { isValidElement } from "react";

/** The start screen's location: its value, how to change it and, at a project, the way back to the project's own. */
export type StartChoice = {
	readonly workspace: WorkspaceId;
	/** `null`: a new folder on This device. */
	readonly value: LocationChoiceOrNull;
	readonly onChange: (choice: LocationChoice) => unknown;
	readonly preset?: { readonly value: LocationChoiceOrNull; readonly onPick: () => unknown } | undefined;
};

/**
 * The start screen's location out of what its Change location… command answers: a page over a holder. Pi hands it to a
 * plugin in no other way, so its shape is checked here: anything else (a session's own command, a later Pi) is `undefined`.
 */
export function startChoiceOf(answer: unknown): StartChoice | undefined {
	const page = (answer as { readonly page?: unknown } | null | undefined)?.page;
	if (!isValidElement<{ readonly holder?: unknown }>(page)) return undefined;
	const holder = page.props.holder as (Partial<StartChoice> & { readonly takes?: unknown }) | null | undefined;
	if (holder?.takes !== "choice" || typeof holder.onChange !== "function") return undefined;
	if (typeof holder.workspace !== "string" || holder.value === undefined) return undefined;
	return holder as StartChoice;
}

/** The machine `choice` is on; `device`: This device's, a `null` choice's. */
export function machineOf(choice: LocationChoiceOrNull, device: MachineId | undefined): MachineId | undefined {
	if (choice === null) return device;
	return choice.kind === "folder" ? choice.location.machine : choice.machine;
}

/** What choosing `machine` gives: nothing new, the project's own folder (it is on that machine), or a new folder. */
export function pickOf(
	start: StartChoice,
	machine: MachineId,
	device: MachineId | undefined,
): "current" | "preset" | "scratch" {
	if (machineOf(start.value, device) === machine) return "current";
	return start.preset !== undefined && machineOf(start.preset.value, device) === machine ? "preset" : "scratch";
}

/** Whether `a` and `b` show and do the same. */
export function sameStart(a: StartChoice | undefined, b: StartChoice | undefined): boolean {
	if (a === undefined || b === undefined) return a === b;
	return (
		a.workspace === b.workspace &&
		a.onChange === b.onChange &&
		a.preset?.onPick === b.preset?.onPick &&
		sameChoice(a.value, b.value) &&
		sameChoice(a.preset?.value, b.preset?.value)
	);
}

function sameChoice(a: LocationChoiceOrNull | undefined, b: LocationChoiceOrNull | undefined): boolean {
	if (a === b) return true;
	if (a === null || b === null || a === undefined || b === undefined) return false;
	if (a.kind === "scratch") return b.kind === "scratch" && a.machine === b.machine;
	return b.kind === "folder" && a.location.machine === b.location.machine && a.location.folder === b.location.folder;
}
