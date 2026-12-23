import { idOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { type Read, useThing, useThings } from "@earendil-works/pi-roam/v1/web";
import { LogbookKind } from "./contract.ts";

/** The logbook living in captain `workspace`, held reading `read`; loading until its list is in. */
export function useLogbook<const R extends Read<typeof LogbookKind.contract>>(workspace: WorkspaceId, read: R) {
	const things = useThings(workspace, { kind: LogbookKind });
	const row = things.kind === "ready" ? things.rows.findLast((each) => each.from === null) : undefined;
	const thing = useThing(LogbookKind, workspace, row === undefined ? undefined : idOf(LogbookKind, row), read);
	return things.kind === "failed" || things.kind === "unavailable" ? things : thing;
}
