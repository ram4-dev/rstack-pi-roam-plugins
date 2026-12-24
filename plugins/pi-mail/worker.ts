import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { HarnessPlugins } from "@earendil-works/pi-roam/v1/worker/harness";
import { formerGate } from "./former.ts";
import { mailPlugin } from "./plugin.ts";

export default defineFacet((host) => {
	contribute(host, mailPlugin.id("former"), (own) => {
		own.contribute(HarnessPlugins, [formerGate()]);
	});
});
