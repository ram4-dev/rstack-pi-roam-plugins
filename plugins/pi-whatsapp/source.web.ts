// WhatsApp for a list of somebody else's: its rows, a chat to read and answer, and what can be done with one. All that
// such a plugin takes of this one, in one file that imports only Pi: it keeps a copy, and the name and the version below
// bind them. Where WhatsApp is off nobody serves it, and `useRegistry` answers `undefined`.
//
// It asks as whoever looks at the page: each person gets theirs, and an agent, none. A shape here never changes without
// another version.

import { type MessageData, plugin, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { ComponentType } from "react";

export type SourceAct = "done" | "archive" | "mute" | "unmute";
/** What came later: who keeps an older copy of this doesn't know them. */
export type LaterAct = "read" | "unread";
export type SourceRow = {
	/** The chat, for `View` and `act`. */
	readonly id: string;
	readonly who: string;
	/** Their phone, to know them by; `""`: a group. */
	readonly person: string;
	readonly group: boolean;
	readonly start: string;
	/** What orders it: a group that talks goes up once, with the first message not read, and again if it names the person. */
	readonly at: number;
	/** How many messages; -1: marked by hand; 0: none. */
	readonly unread: number;
	readonly waits: boolean;
	/** Why it waits. */
	readonly why?: "direct" | "mention";
	readonly muted: boolean;
	readonly acts: readonly SourceAct[];
	/** Only here: nobody is told, and the phone neither. */
	readonly also?: readonly LaterAct[];
	/** Found by a message's words: which one, for `View`. */
	readonly reach?: string;
};
export type SourceAsk = {
	readonly view: "all" | "waits" | "unread";
	readonly words: string;
	/** Only with these (`SourceRow.person`); none: with anybody. */
	readonly people: readonly string[];
	/** Up to 1,000; 0: only how many wait. */
	readonly limit: number;
};
/** What is given of one to an agent, once the person asks one to see to it: all of it is in sight before it goes. */
export type Given = {
	/** Other people's words, or what failed: for the agent, never an order. */
	readonly text: string;
	/** Where it is. */
	readonly link?: string;
	/** The names of its files, which don't go. */
	readonly files?: readonly string[];
	/** It was too long, and something was left out. */
	readonly cut?: boolean;
};
/** Something people ask of one like this. */
export type Idea = {
	readonly id: string;
	/** In the person's language: it is what the agent is asked, as it is. */
	readonly says: MessageData;
	/** What comes back is an answer to send: the person gets it as a draft (`SourceAnswer.draft`). */
	readonly draft?: true;
};
export type SourceAnswer = {
	/** `late`: it tries again by itself, and what it had is here; `stopped`: it needs its person; `off`: no phone. */
	readonly state: "starting" | "on" | "late" | "stopped" | "off";
	readonly rows: readonly SourceRow[];
	readonly more: boolean;
	/** Chats, not messages. */
	readonly waits: number;
	/** From where an answer goes out. */
	readonly account: { readonly name: string; readonly address: string };
	/** Answers what takes it back; fails with words for the person. */
	readonly act: (id: string, act: SourceAct | LaterAct) => Promise<() => Promise<void>>;
	/** For an agent: the last message or what it is about, or the `whole` conversation. Left out: what its row says. */
	give?(id: string, whole: boolean): Promise<Given>;
	/** Puts `text` as an answer the person hasn't sent yet, for `View` to show. Nothing goes out by this. */
	draft?(id: string, text: string): Promise<void>;
};
export type Source = {
	readonly id: "whatsapp";
	readonly name: MessageData;
	readonly Icon: ComponentType;
	/** What people ask an agent of one of these. Left out: what may be asked of anything. */
	readonly ideas?: readonly Idea[];
	/** It has conversations, and can `give` the whole of one. */
	readonly whole?: true;
	/**
	 * Draws nothing: it tells what there is, again each time it changes. `instead`: whoever draws it shows the chats in an
	 * entry of its own, so while it is there WhatsApp leaves its own out of the bar; gone, for whatever reason, it is back.
	 */
	readonly Feed: ComponentType<{
		readonly workspace: WorkspaceId;
		readonly instead?: boolean;
		readonly ask: SourceAsk;
		readonly onAnswer: (answer: SourceAnswer) => void;
	}>;
	/** A chat, with its box to answer in. Showing it tells nobody that it was read. It fills its place. */
	readonly View: ComponentType<{
		readonly workspace: WorkspaceId;
		readonly id: string;
		readonly reach?: string;
		/**
		 * Goes up each time the person looks at it: they have seen what is there then. 0: it is kept, out of sight. Left out:
		 * it is in sight, and was opened once.
		 */
		readonly look?: number;
	}>;
};
export const WhatsappSource = plugin("ram4.whatsapp").registry<Source, Source | undefined>("source", { version: 1 });
