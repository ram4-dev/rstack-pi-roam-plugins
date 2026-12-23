import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { HeldThings, switchedTools, switchesTools } from "@earendil-works/pi-roam/v1/worker/harness";
import { PR_SWITCHES, ReviewToolsKind } from "./contract.ts";
import { githubPrsPlugin } from "./plugin.ts";
import { DESCRIPTION, INSTRUCTIONS, reviewTools } from "./tools.ts";

export default defineFacet((host, self) => {
	switchesTools(self, ReviewToolsKind, {
		description: DESCRIPTION,
		instructions: INSTRUCTIONS,
		names: PR_SWITCHES,
		seed: "GitHub PR reviews",
	});
	// The tools read the holding: a registry is read from an object's `self`.
	contribute(host, githubPrsPlugin.id("agent"), (part) => {
		switchedTools(part, ReviewToolsKind, reviewTools(part.registry(HeldThings)));
	});
});
