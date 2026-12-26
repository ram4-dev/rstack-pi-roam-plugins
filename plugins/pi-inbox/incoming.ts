// What a service gives the Inbox's server, for it to say what needs the person: each message that isn't read, by itself.
// The common one: a plugin that has messages keeps a copy of this file and contributes to `IncomingSources` from its
// server. Nothing asks for it until a person turns sorting on, nor where there is no Inbox.

import { type PersonId, plugin } from "@earendil-works/pi-roam/v1";

export type Incoming = {
	/** The conversation, by the id its row has in the page (`SourceRow.id`). */
	readonly conversation: string;
	/** The message's own, the same for ever; it means nothing outside its service. */
	readonly message: string;
	readonly at: number;
	/** Who wrote it, as a person would say it; `""`: a number nobody saved. */
	readonly from: string;
	/** To know them by again (`known`); it is never sent. */
	readonly who: string;
	/** A mail's. */
	readonly subject: string;
	/** Its first words, only those of whoever wrote it: no files, no cards, nothing it answers. */
	readonly text: string;
	readonly mail: boolean;
	readonly group: boolean;
	/** What the person said of who writes. */
	readonly said: "always" | "never" | "";
	/** There are others not read in that conversation, from before what was asked for. */
	readonly older: boolean;
};
/** Every call names the person whose messages they are: a service answers nothing of anybody else's. */
export type IncomingSource = {
	/** The same as its rows' (`Source.id`). */
	readonly id: string;
	/** What isn't read, came at `since` or later and may need the person: nothing muted or put away. Newest first. */
	incoming(person: PersonId, since: number): Promise<readonly Incoming[]>;
	/** Whether `who` had written well before. */
	known(person: PersonId, who: string): Promise<boolean>;
};
export const IncomingSources = plugin("ram4.inbox").registry<IncomingSource, readonly IncomingSource[]>("incoming", {
	version: 1,
});
