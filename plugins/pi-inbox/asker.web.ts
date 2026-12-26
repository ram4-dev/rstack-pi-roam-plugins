// The Inbox's one way to ask an agent to see to something, for whatever page has something to ask about. A plugin that
// wants it keeps a copy of this file: bound by name and version, and `undefined` where there is no Inbox.

import { type MessageData, plugin } from "@earendil-works/pi-roam/v1";
import type { ComponentType } from "react";
import type { Given, Idea } from "./source.web.ts";

export type AskerProps = {
	/** What it is about: the service and the id its row has in the Inbox, where it says who has it and how it goes. */
	readonly about: { readonly source: string; readonly id: string; readonly who: string; readonly subject: string };
	/** What people ask of it, the likeliest first. */
	readonly ideas: readonly Idea[];
	/** What the agent gets, shown before it goes; `whole`: all there is, if the person wants it. */
	readonly give: (whole: boolean) => Promise<Given>;
	/** There is more to give than what goes by itself. */
	readonly whole?: boolean;
	readonly onClose: () => void;
	/** It was sent, to say so. */
	readonly onSent: (says: string) => void;
};
export type Asker = { readonly title: MessageData; readonly Sheet: ComponentType<AskerProps> };
export const AskerRegistry = plugin("ram4.inbox").registry<Asker, Asker | undefined>("asker", { version: 1 });
