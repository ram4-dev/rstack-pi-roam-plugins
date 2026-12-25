// Where the choice a picker shows is for: in a session, the machine its main conversation works on; elsewhere no
// machine, and what every machine the person may use there has.
import type { SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import { createContext, useCallback, useEffect, useMemo } from "react";
import { HarnessesHere, type MachineHarnesses } from "../contract.ts";
import { NOWHERE, type Where } from "./picker-scope.ts";

const MACHINES = ["machines"] as const;

/** What a picker's lists read: where the choice is for, and asking again what is old. */
export type WhereNow = { readonly where: Where; readonly check: () => void };
export const WhereContext = createContext<WhereNow>({ where: NOWHERE, check: () => {} });

/**
 * The harnesses of the machines at `workspace`. A showing asks only the machines never asked, or with `fresh` what is
 * old too: asking runs the harnesses' commands on every machine, too much for each session opened.
 */
export function useHarnesses(workspace: WorkspaceId, fresh = false): {
	readonly machines: readonly MachineHarnesses[] | undefined;
	readonly check: () => void;
} {
	const hold = useHeld(HarnessesHere, { workspace }, MACHINES);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const plain = held?.plain;
	const { overlap } = useAction();
	// A failure leaves what is known: the turn checks for itself.
	const check = useCallback(() => {
		if (plain !== undefined) void overlap((ctx) => plain.check({}, ctx));
	}, [plain, overlap]);
	const machines = held?.data.machines;
	const asks = fresh || (machines ?? []).some(({ at }) => at === 0);
	useEffect(() => {
		if (asks) check();
	}, [asks, check]);
	return { machines, check };
}

/** `at`: a session's id in its composer, a place's elsewhere (a place has no agents, so no location). */
export function useWhere(at: WorkspaceId): WhereNow {
	const location = useConversationLocation(at as WorkspaceId as SessionId, undefined);
	const { machines, check } = useHarnesses(at);
	const machine = location.kind === "ready" ? location.chosen?.machine : undefined;
	return useMemo(() => ({ where: { machine, machines }, check }), [machine, machines, check]);
}
