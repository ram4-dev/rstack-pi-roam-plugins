// The captain kind's tool for every session's agents: a person asks any agent for a captain, and it makes it.

import { type FacetSelf, obj, str, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import {
	answered,
	defineTool,
	MAKER_NOTE,
	makeWorkspaceAsAgents,
	type SessionObjects,
	WORKSPACE_FROM,
	workspaceTools,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { COLLIES } from "./avatar.ts";
import { CAPTAIN_FIELDS, Captain } from "./contract.ts";

export function captainMakeTool(self: FacetSelf): void {
	workspaceTools(self, Captain, {
		description:
			"Collies (once called captains): long-lived agents that direct a flock of sessions. Make one when a person asks " +
			"for it.",
		tools: ({ here }) => [make(here)],
	});
}

function make(here: SessionObjects["here"]) {
	return defineTool({
		name: "make",
		description:
			`Makes a collie, also called a captain, right below a place (${WORKSPACE_FROM}; needs Editor there), only when a person asked for ` +
			"one: it starts on its `mission` by itself, uses models and opens sessions for the person who made your " +
			"session, its owner. Without `mission` it waits for a message. `machine` (a row's `thing`) and `folder` (a " +
			"full path there): where it and its flock work; left out, as sessions there start. `model`: the nearest " +
			"session defaults' when left out. `repos` (`owner/name`): where its issues live; needs Work on This device. " +
			`\`icon\`: its face, "collie:<look>:<color>" (looks: ${COLLIES.join(", ")}; color: six hex digits in lower case), ` +
			`"emoji:<emoji>" or a Lucide icon's name; left out, it gets a collie. Answers \`{ workspace }\`. ${MAKER_NOTE}`,
		parameters: obj({ workspace: WorkspaceId, name: str({ min: 1, max: 200 }), ...CAPTAIN_FIELDS }),
		structuredOutputSchema: obj({ workspace: WorkspaceId }),
		execute: async ({ workspace, name, ...input }, _api, context) =>
			answered({
				workspace: await chord(
					(ctx) => makeWorkspaceAsAgents(here, workspace, Captain, { name, input }, ctx),
					context,
				),
			}),
	});
}
