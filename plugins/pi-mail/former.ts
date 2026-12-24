// Agent access 0.1 read mail with sessions of Pi, kept from their other tools by that plugin alone. Updated, it comes
// switched off, and then nobody would keep them: the mail is still in their conversation. So Mail does, whether that
// plugin is there or not: a session that called its read has no tools any more.

import { defineExtension, hook, ToolTask } from "@earendil-works/pi-roam/v1/worker";
import { mailPlugin } from "./plugin.ts";

/** The tool a reader of 0.1 read with. Nothing has that name since. */
const READ = "ram4__agent_access__access__read";
const CLOSED = "This session read a person's mail, so it has no tools. Archive it, or delete it.";
const PAGE = 200;

/** Whether `value`, an entry of a conversation, holds a call to `READ`: one made, or a script that is making it. */
export function read(value: unknown): boolean {
	if (typeof value !== "object" || value === null) return false;
	if (Array.isArray(value)) return value.some(read);
	const { type, name, arguments: args, nestedCalls } = value as Record<string, unknown>;
	if (type === "toolCall")
		// A text that names it, such as a file being written, is no call.
		return (
			name === READ ||
			(name === "codemode" && String((args as { code?: unknown } | null)?.code).includes(`tools.${READ}(`))
		);
	const made = (nestedCalls as { calls?: readonly { name?: unknown }[] } | undefined)?.calls;
	if (Array.isArray(made) && made.some((each) => each?.name === READ)) return true;
	return Object.values(value).some(read);
}

export function formerGate() {
	/** By conversation: looked through once, since nothing can call it any more. */
	const looked = new Map<string, Promise<boolean>>();
	return defineExtension({
		name: mailPlugin.id("former"),
		hooks: [
			hook(ToolTask, {
				beforeTool: async (_call, api, context) => {
					const look = async () => {
						let page = await api.entries({}, PAGE, undefined, context);
						for (;;) {
							if (page.items.some(read)) return true;
							if (page.next === undefined) return false;
							page = await api.entries({}, PAGE, page.next, context);
						}
					};
					const known = looked.get(String(api.conversationId)) ?? look();
					looked.set(String(api.conversationId), known);
					// Not looked through, it isn't let: the throw blocks, and the next call looks again.
					const was = await known.catch((error: unknown) => {
						looked.delete(String(api.conversationId));
						throw error;
					});
					return was ? { block: CLOSED } : undefined;
				},
			}),
		],
	});
}
