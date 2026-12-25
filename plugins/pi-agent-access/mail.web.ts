// Where Mail lets this plugin draw (its `agent-parts.web.ts`), copied: bound by name and version.

import { plugin, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { ComponentType } from "react";

/** One conversation, as its source names it. */
export type Of = {
	readonly workspace: WorkspaceId;
	readonly source: string;
	readonly scope: string;
	readonly name: string;
};
/**
 * `onWrite`: takes a draft's words to where the person answers; `false`: they stay where they are. Nothing is sent. `key`:
 * the message it was written for, as the source names it (`SourceMessage.key`); none: nobody knows.
 */
export type Writes = Of & { readonly onWrite?: (text: string, key?: string) => Promise<boolean> };
export type AgentParts = {
	readonly Hand: ComponentType<Of>;
	readonly Waiting: ComponentType<Writes>;
	readonly Overview: ComponentType<{
		readonly workspace: WorkspaceId;
		readonly onOpen: (source: string, scope: string, name: string) => void;
	}>;
	readonly Count: ComponentType<{ readonly workspace: WorkspaceId; readonly look: "count" | "sign" }>;
};
export const MailAgentParts = plugin("ram4.mail").registry<AgentParts, AgentParts | undefined>("agent-parts", {
	version: 1,
});
