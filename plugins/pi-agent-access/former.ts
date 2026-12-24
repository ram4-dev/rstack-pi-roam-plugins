// The sessions that were readers in 0.1: what they read is still in their conversation. They are archived (`legacy.ts`);
// until that is done, and if their person takes one out of the archive, no tool of theirs runs. The server says which
// they are. With this plugin off, or its server away, Mail knows them by what they called (`pi-mail/former.ts`).

import { defineExtension, hook, ToolTask } from "@earendil-works/pi-roam/v1/worker";
import { accessPlugin } from "./plugin.ts";

const CLOSED = "This session read a person's messages, so it has no tools. Its person goes on with the reader in Mail.";
/** How long the server is waited for, once. */
const ASK_MS = 3_000;
const LOOK_MS = 50;

/** `former`: what the server says of this session; neither yes nor no while it hasn't. */
export function formerGate(former: () => boolean | null | undefined) {
	let waited = 0;
	return defineExtension({
		name: accessPlugin.id("former"),
		hooks: [
			hook(ToolTask, {
				beforeTool: async () => {
					for (; typeof former() !== "boolean" && waited < ASK_MS; waited += LOOK_MS)
						await new Promise((resolve) => setTimeout(resolve, LOOK_MS));
					return former() === true ? { block: CLOSED } : undefined;
				},
			}),
		],
	});
}
