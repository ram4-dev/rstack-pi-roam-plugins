// A run that shows nothing new and runs no command, as one whose model never answers.
import { AssistantEntry, defineFacet } from "@earendil-works/pi-roam/v1";
import { defineExtension, GenerationTask, hook } from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins } from "@earendil-works/pi-roam/v1/worker/harness";

export default defineFacet((_host, self) => {
	self.contribute(HarnessPlugins, [
		defineExtension({
			name: "ram4.captains-test-stall",
			hooks: [
				hook(GenerationTask, {
					afterRun: async (run, api, context) => {
						const said = JSON.stringify((await api.entry(AssistantEntry, run.answer, context))?.model ?? "");
						if (said.includes("STALL"))
							await new Promise<void>((resolve) =>
								context.abortSignal?.addEventListener("abort", () => resolve(), { once: true }),
							);
						return undefined;
					},
				}),
			],
		}),
	]);
});
