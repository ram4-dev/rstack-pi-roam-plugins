import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useWorkspace } from "@earendil-works/pi-roam/v1/web";

const CHILDREN = ["children"] as const;

/**
 * With the Workspaces plugin, Root is the workspace of what is in no other: what is below its place for the others
 * (its kind, by name: this plugin works without it) is theirs. `waits` while it isn't known yet.
 */
export function useOthers(root: WorkspaceId): { readonly others: WorkspaceId | undefined; readonly waits: boolean } {
  const level = useWorkspace(root, CHILDREN);
  const others = level.kind === "ready"
    ? level.held.data.children.rows.find((row) => row.kind === "ram4.workspaces.hub")?.workspace
    : undefined;
  return { others, waits: level.kind === "loading" };
}
