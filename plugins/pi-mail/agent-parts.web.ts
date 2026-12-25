// What the Agent access plugin adds to a conversation and to the section: it draws them, Mail says where. Another
// message plugin has a registry of its own with this shape.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { ComponentType } from "react";
import { mailPlugin } from "./plugin.ts";

/** One conversation, as the source names it (`scopeOf`). */
type Of = { readonly workspace: WorkspaceId; readonly source: string; readonly scope: string; readonly name: string };
export type AgentParts = {
	/** The button that hands it to an agent. */
	readonly Hand: ComponentType<Of>;
	/** Who reads it besides its person, and the drafts that wait in it. */
	readonly Waiting: ComponentType<
		Of & {
			/**
			 * Takes a draft's words to where the person answers; `false`: they stay where they are. Nothing is sent. `key`: the
			 * message it was written for, as the source names it (`SourceMessage.key`); none: nobody knows.
			 */
			readonly onWrite?: (text: string, key?: string) => Promise<boolean>;
		}
	>;
	/** Everything agents have to do with the person's messages. */
	readonly Overview: ComponentType<{
		readonly workspace: WorkspaceId;
		readonly onOpen: (source: string, scope: string, name: string) => void;
	}>;
	/** How many drafts wait, for a button and the bar; nothing at none. */
	readonly Count: ComponentType<{ readonly workspace: WorkspaceId; readonly look: "count" | "sign" }>;
};
export const MailAgentParts = mailPlugin.registry<AgentParts, AgentParts | undefined>("agent-parts", { version: 1 });
