// Readers of 0.1 were sessions of Pi's with their way out covered, and could be uncovered. Theirs are archived, so no
// agent goes on in them; the access itself goes on here once its person gives it a model. A session its person takes out
// of the archive later is an ordinary one, with what it read in its conversation.

import { setTimeout } from "node:timers/promises";
import {
	type Context,
	type Ctx,
	type PiRoamPrincipal,
	reportError,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";

import type { Desk } from "./desk.ts";
import { world } from "./world.ts";

type Root = Ctx<PiRoamPrincipal>;
export type AsServer = <T>(fn: (root: Root) => Promise<T>, as?: PiRoamPrincipal) => Promise<T>;

/** The waits before each further try; the last one repeats. */
const AGAIN_MS = [1_000, 5_000, 30_000, 5 * 60_000];

/** Puts away every session `desk` still has from 0.1, and tries again until none is left. */
export async function retire(desk: Desk, asServer: AsServer, ctx: Context): Promise<void> {
	const stop = ctx.abortSignal ?? AbortSignal.any([]);
	for (let tries = 0; !stop.aborted; tries += 1) {
		for (const { id, session } of desk.unretired())
			await (world().putAway ?? putAway)(session as WorkspaceId, asServer)
				.then(() => desk.retired(id))
				.catch((error: unknown) => {
					// Said once: until it is done it has no tools (`former.ts`).
					if (tries === 0) reportError("agent-access: a reader of 0.1 is not archived yet", error, ctx);
				});
		if (desk.unretired().length === 0) return;
		await setTimeout(AGAIN_MS[Math.min(tries, AGAIN_MS.length - 1)], undefined, { signal: stop }).catch(
			() => undefined,
		);
	}
}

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
