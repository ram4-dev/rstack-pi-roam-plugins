import { defineFacet, obj, opt, str, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import {
	answered,
	defineTool,
	makeAsAgents,
	type SessionObjects,
	thingTools,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { GameKind } from "./contract.ts";

export default defineFacet((_host, self) => {
	thingTools(self, GameKind, {
		description: "Dino game: the dinosaur runner with a public shared leaderboard.",
		tools: ({ here }) => [make(here)],
	});
});

function make(here: SessionObjects["here"]) {
	return defineTool({
		name: "make",
		description:
			"Makes a Dino game in your session, or in a place (`workspace` from pi__things__workspace__workspaces). " +
			"Answers `{ game }`; show it with pi__things__workspace__open.",
		parameters: obj({ workspace: opt(WorkspaceId), name: str({ min: 1, max: 200 }) }),
		structuredOutputSchema: obj({ game: str() }),
		execute: async ({ workspace, name }, _api, context) =>
			answered({ game: await chord((ctx) => makeAsAgents(here, workspace, GameKind, { name, input: {} }, ctx), context) }),
	});
}
