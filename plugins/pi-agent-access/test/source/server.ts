// Two sources, bound as another plugin would: one that sends and one that doesn't. The tests hold them by a global.
import { contribute, defineFacet, plugin } from "@earendil-works/pi-roam/v1";
import type { Source } from "../../contract.server.ts";
import { sourcePlugin } from "./plugin.ts";

const Sources = plugin("ram4.agent-access").registry<Source, ReadonlyMap<string, Source>>("sources", { version: 1 });

const CrewListeners = plugin("ram4.captains").registry<
	{ ended(end: { readonly session: string; readonly text: string }): Promise<string | undefined> },
	unknown
>("crew-listener", { version: 1 });

export default defineFacet((host) => {
	contribute(host, sourcePlugin.id("chat"), (self) => {
		// What Verdicts hears of a flock's reports, and so what anybody would.
		self.contribute(CrewListeners, {
			ended: async (end) => {
				(globalThis as unknown as { testReports?: unknown[] }).testReports?.push(end);
				return undefined;
			},
		});
		self.contribute(Sources, (globalThis as unknown as { testSource: Source }).testSource);
	});
});
