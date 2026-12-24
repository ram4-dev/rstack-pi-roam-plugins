import type { IdOf, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useThing, useThings } from "@earendil-works/pi-roam/v1/web";
import { AccessKind } from "./contract.ts";

const MINE = ["mine"] as const;

/** The access as the person holds it; undefined while it loads, or where it isn't given. */
export function useAccess(workspace: WorkspaceId) {
	const rows = useThings(workspace, { kind: AccessKind });
	const thing = rows.kind === "ready" ? rows.rows.at(-1)?.thing : undefined;
	const hold = useThing(AccessKind, workspace, thing as IdOf<typeof AccessKind> | undefined, MINE);
	const can = hold.kind === "ready" ? hold.held.can.own : undefined;
	return hold.kind === "ready" && can !== undefined ? { mine: hold.held.data.mine, can } : undefined;
}
export type Mine = NonNullable<ReturnType<typeof useAccess>>;
