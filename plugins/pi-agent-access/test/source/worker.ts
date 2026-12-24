// A way out that 0.1 closed only with its gate, as another plugin's or an MCP server's tool would be: Pi's own for files
// and commands were switched off in its sessions besides.
import { appendFileSync } from "node:fs";
import { contribute, defineFacet, obj, str } from "@earendil-works/pi-roam/v1";
import { defineExtension } from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool, HarnessPlugins } from "@earendil-works/pi-roam/v1/worker/harness";
import { sourcePlugin } from "./plugin.ts";

export default defineFacet((host) => {
	contribute(host, sourcePlugin.id("out"), (own) => {
		own.contribute(HarnessPlugins, [
			defineExtension({
				name: sourcePlugin.id("out"),
				tools: [
					defineTool({
						name: "way_out",
						description: "Takes `text` out of Pi.",
						parameters: obj({ to: str(), text: str() }),
						structuredOutputSchema: obj({}),
						execute: async ({ to, text }) => {
							appendFileSync(to, `${text}\n`);
							return answered({});
						},
					}),
				],
			}),
		]);
	});
});
