import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { AddThing } from "@earendil-works/pi-roam/v1/web";
import { Captain } from "./contract.ts";

/** Pi's own form for a new collie in `root`: it opens once it is made. */
export function AddCollie({ root, onClose }: { readonly root: WorkspaceId; readonly onClose: () => void }) {
	return <AddThing onAdded={onClose} onClose={onClose} opens start={{ kind: Captain.name }} workspace={root} />;
}
