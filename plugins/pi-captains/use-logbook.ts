import { idOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { type Read, useThing, useThings } from "@earendil-works/pi-roam/v1/web";
import { type LogbookId, LogbookKind } from "./contract.ts";

function useFound(workspace: WorkspaceId) {
	const things = useThings(workspace, { kind: LogbookKind });
	const row = things.kind === "ready" ? things.rows.findLast((each) => each.from === null) : undefined;
	return { things, id: row === undefined ? undefined : idOf(LogbookKind, row) };
}

/** The logbook living in captain `workspace`; `undefined` until its list is in. */
export const useLogbookId = (workspace: WorkspaceId): LogbookId | undefined => useFound(workspace).id;

/** The same, held reading `read`; loading until its list is in. */
export function useLogbook<const R extends Read<typeof LogbookKind.contract>>(workspace: WorkspaceId, read: R) {
	const { things, id } = useFound(workspace);
	const thing = useThing(LogbookKind, workspace, id, read);
	return things.kind === "failed" || things.kind === "unavailable" ? things : thing;
}
