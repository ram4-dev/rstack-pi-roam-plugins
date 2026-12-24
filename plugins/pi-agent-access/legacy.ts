// Readers of 0.1 were sessions of Pi's with their way out covered, and could be uncovered. Theirs are archived, so no
// agent goes on in them; the access itself goes on here once its person gives it a model. A session its person takes out
// of the archive later is an ordinary one, with what it read in its conversation.

import {
	type Ctx,
	type PiRoamPrincipal,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";

type Root = Ctx<PiRoamPrincipal>;
type AsServer = <T>(fn: (root: Root) => Promise<T>, as?: PiRoamPrincipal) => Promise<T>;

/** Archives `session`; done already, or gone for good, it is as well. */
export async function putAway(session: WorkspaceId, asServer: AsServer): Promise<void> {
	const { owner, there } = await asServer(async (root) => {
		const things = await root.get(Things, {});
		const [row] = await things.archivedOf({ workspaces: [session] }, root);
		return { owner: await things.owner({}, root), there: row !== undefined && !row.archived };
	});
	if (!there) return;
	// As the owner of this Pi: whoever made it may not archive there any more.
	await asServer(
		async (root) => {
			const { parent } = await until((await root.get(Workspace, { workspace: session })).info, () => true, root);
			const above = withTicks(await root.get(Workspace, { workspace: parent! }), "move");
			await above!.archiveWorkspace({ workspace: session, archived: true }, root);
		},
		{ kind: "person", person: owner, name: "" },
	);
}
