// What a service gives the Inbox's server, for it to say what needs the person: each message that isn't read, by itself.
// The common one: a plugin that has messages keeps a copy of this file and contributes to `IncomingSources` from its
// server. Nothing asks for it until a person turns sorting on, nor where there is no Inbox.

import { type PersonId, plugin } from "@earendil-works/pi-roam/v1";

/** One that isn't read and may need the person: nothing muted, archived or put aside. */
export type Unread = {
	/** The conversation, by the id its row has in the page (`SourceRow.id`). */
	readonly conversation: string;
	/** The message's own, the same for ever, whatever its conversation comes to be called. */
	readonly message: string;
	readonly at: number;
	/** To know who wrote it by again (`known`); it is never sent. */
	readonly who: string;
	/** What the person said of who writes. */
	readonly said: "always" | "never" | "";
	/** There are others not read in that conversation, from before what was asked for. */
	readonly older: boolean;
};
export type Incoming = Unread & {
	/** Who wrote it, as a person would say it; `""`: a number nobody saved. */
	readonly from: string;
	/** A mail's: its sender's domain. */
	readonly site: string;
	readonly subject: string;
	/** Its first words, only those of whoever wrote it: no files, no cards, nothing it answers, no signature. */
	readonly text: string;
	/** Whether `text` is surely only that. If not, it isn't sent. */
	readonly sure: boolean;
	/** What was said just before, or what it answers: only to know what it is about. It is never sent. */
	readonly near: string;
	readonly mail: boolean;
	readonly group: boolean;
	/** The service that got it proved that its sender is who it says. */
	readonly proved: boolean;
};
/** Every call names the person whose messages they are: a service answers nothing of anybody else's. */
export type IncomingSource = {
	/** The same as its rows' (`Source.id`). */
	readonly id: string;
	/** All that came at `since` or later, newest first, however many: one left out could be the one that matters. */
	unread(person: PersonId, since: number): Promise<readonly Unread[]>;
	/** One of those as it is now; `undefined`: it no longer is. Asked again right before it is sent. */
	one(person: PersonId, of: Pick<Unread, "conversation" | "message">): Promise<Incoming | undefined>;
	/** Whether the person wrote to `who`, or `who` has written for long: once isn't enough. */
	known(person: PersonId, who: string): Promise<boolean>;
};
export const IncomingSources = plugin("ram4.inbox").registry<IncomingSource, readonly IncomingSource[]>("incoming", {
	version: 1,
});
