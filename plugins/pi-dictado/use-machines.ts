import { PI_WORKSPACE, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { useMachines } from "@earendil-works/pi-roam/v1/web/environments";

const INFO = ["info"] as const;

/** Pi itself, where a person's setup looks for machines; `undefined` while it isn't known. */
export function usePi(): WorkspaceId | undefined {
	const hold = useWorkspace(PI_WORKSPACE, INFO);
	return hold.kind === "ready" ? hold.held.data.info.workspace : undefined;
}

/** The machines the person may use at Pi, by name. */
export function useMyMachines(): readonly { readonly machine: string; readonly name: string }[] {
	const hold = useMachines(usePi() ?? PI_WORKSPACE);
	return hold.kind === "ready" ? hold.rows.filter(({ access }) => access === "use") : [];
}
