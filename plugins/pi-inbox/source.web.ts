// What a service gives the Inbox: its rows, a conversation to read and answer, and what can be done with one. The common
// one: a plugin that wants to be here keeps a copy of this file and serves `sourceOf("<its name>")` from its page, and
// the Inbox knows its name (services.ts). WhatsApp 0.2.0 serves a narrower one of the same shape, from its
// own `source.web.ts`: `test/services.test.ts` says that it still fits.
//
// A service asks as whoever looks at the page: each person gets theirs, and an agent, none. It is off, or fails: the
// others go on. A shape here never changes without another version, and only grows by what may be left out.

import { type MessageData, plugin, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { ComponentType } from "react";

/** `quiet`: never to be told of who writes there; and `always`, below. Offered once one is `done`. */
export type SourceAct = "done" | "archive" | "trash" | "mute" | "unmute" | "quiet";
/** What came later: an Inbox of before doesn't know them, and must not find them among `acts`. */
export type LaterAct = "read" | "unread" | "always";
/** From where an answer goes out: a mail's account, a phone. */
export type SourceAccount = { readonly name: string; readonly address: string };
export type SourceRow = {
	/** The conversation, for `View` and `act`. */
	readonly id: string;
	readonly who: string;
	/** A phone or an address, to know them by; `""`: a group, or nobody. */
	readonly person: string;
	readonly group: boolean;
	/** A mail's; left out: it has none, as a chat. */
	readonly subject?: string;
	readonly start: string;
	/** What orders it: not always its last word, as a group that talks goes up once. */
	readonly at: number;
	/** How many messages; -1: marked by hand; 0: none. */
	readonly unread: number;
	/** Somebody waits for the person, by a rule the service can explain. */
	readonly waits: boolean;
	readonly why?: "direct" | "mention" | "agent";
	/** The same in a few words of the service's own, said in place of `why`. */
	readonly reason?: string;
	readonly muted: boolean;
	/** Somebody new, and it isn't sure that they are a person: it is said, and doesn't count. */
	readonly first?: boolean;
	/** How many messages it has, starred, with files, its labels; and the address it came to, when it isn't the usual one. */
	readonly count?: number;
	readonly starred?: boolean;
	readonly files?: boolean;
	readonly labels?: readonly string[];
	readonly got?: string;
	/** An agent left a draft here. */
	readonly draft?: boolean;
	/** Something else to say of it, in a few words. */
	readonly note?: string;
	/** Where it is: pressed, one goes there, and `View` isn't drawn. */
	readonly href?: string;
	/** What it is about, `session:<id>` say: of several rows about the same, from any service, one shows. */
	readonly about?: string;
	/** Whose it is, when it is a program that repeats itself: several of one show together. */
	readonly origin?: string;
	/** Of a service with `asides`: put aside at this, only a greater one asks again; left out: `at`. */
	readonly mark?: number;
	readonly acts: readonly SourceAct[];
	readonly also?: readonly LaterAct[];
	/** What people ask an agent of this very one, before what its source says of any (`Source.ideas`). */
	readonly ideas?: readonly Idea[];
	/** Found by a message's words: which one, for `View`. */
	readonly reach?: string;
	/** Its own, where the service has several (`SourceAnswer.account`). */
	readonly account?: SourceAccount;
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
	/** `late`: it tries again by itself, and what it had is here; `stopped`: it needs its person; `off`: nothing linked. */
	readonly state: "starting" | "on" | "late" | "stopped" | "off";
	readonly rows: readonly SourceRow[];
	readonly more: boolean;
	/** Conversations, not messages. */
	readonly waits: number;
	/** Those with `first`, for a place apart: some of them, newest first, and how many there are. */
	readonly firsts?: { readonly count: number; readonly rows: readonly SourceRow[] };
	readonly account: SourceAccount;
	/** Answers what takes it back; fails with words for the person. A service is asked only for what a row's `acts` and `also` say. */
	act(id: string, act: SourceAct | LaterAct): Promise<() => Promise<void>>;
	/** For an agent: the last message or what it is about, or the `whole` conversation. Left out: what its row says. */
	give?(id: string, whole: boolean): Promise<Given>;
	/** Puts `text` as an answer the person hasn't sent yet, for `View` to show. Nothing goes out by this. */
	draft?(id: string, text: string): Promise<void>;
};
export type Source = {
	readonly id: string;
	readonly name: MessageData;
	readonly Icon: ComponentType;
	/** `false`: one can't answer from here yet. */
	readonly answers?: false;
	/**
	 * It has no place of its own for what the person put aside: it says what there is, and the Inbox remembers. `act` hears
	 * `done` some seconds after, once it isn't taken back, for what else there is to do.
	 */
	readonly asides?: true;
	/** What people ask an agent of one of these. Left out: what may be asked of anything. */
	readonly ideas?: readonly Idea[];
	/** It has conversations, and can `give` the whole of one. */
	readonly whole?: true;
	/**
	 * Draws nothing: it tells what there is, again each time it changes. `instead`: the Inbox shows it, so while this is
	 * drawn the service leaves its own entry out of the bar; gone, for whatever reason, it is back.
	 */
	readonly Feed: ComponentType<{
		readonly workspace: WorkspaceId;
		readonly instead?: boolean;
		readonly ask: SourceAsk;
		readonly onAnswer: (answer: SourceAnswer) => void;
	}>;
	/** A conversation in the service's own form, with its box to answer in, filling its place. Looking tells nobody. */
	readonly View: ComponentType<{
		readonly workspace: WorkspaceId;
		readonly id: string;
		readonly reach?: string;
		/**
		 * Goes up each time the person looks at it: they have seen what is there then. 0: it is kept, out of sight. Left out:
		 * it is in sight, and was opened once.
		 */
		readonly look?: number;
		/** Done with from inside: whoever shows it closes it, says `did` and takes it back. Left out: it says so itself. */
		readonly onClose?: (did?: { readonly says: string; readonly undo?: () => Promise<void> }) => void;
	}>;
};
/** Served by the service itself, so that nothing is left calling when there is no Inbox. */
export const sourceOf = (name: string) => plugin(name).registry<Source, Source | undefined>("source", { version: 1 });
