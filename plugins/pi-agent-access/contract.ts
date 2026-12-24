// What agents may do with a person's messages, whatever service they are of. One thing in Pi, with two ticks that share
// nothing: a person's gives access, takes it back and decides on drafts; an agent's reads what it was let into and
// proposes. No method an agent has sends, deletes, forwards or lets anyone in.

import {
	arr,
	bool,
	int,
	method,
	obj,
	oneOf,
	opt,
	SessionId,
	type Static,
	str,
	viewer,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { messages } from "./messages.ts";
import { accessPlugin } from "./plugin.ts";

export const AccessView = accessPlugin.view("access");

/** A conversation, a folder, a label or a channel: `scope` means something to its source alone. */
export const Scope = obj({
	source: str({ min: 1, max: 60 }),
	scope: str({ min: 1, max: 1_000 }),
	name: str({ max: 300 }),
	account: str({ max: 200 }),
});
export type Scope = Static<typeof Scope>;
const WHICH = { source: str({ min: 1, max: 60 }), scope: str({ min: 1, max: 1_000 }) };

export const Access = obj({
	id: str(),
	name: str(),
	/** The reader: the only one who reads. */
	session: SessionId,
	/** The captain it reads for; `""`: for the person alone. */
	captain: str(),
	scopes: arr(Scope),
	/** What it was when handed over, nothing newer. */
	once: bool(),
	/** 0: until cut. */
	until: int(),
	/** When it last read; 0: never. */
	read: int(),
});
export type Access = Static<typeof Access>;

export const Draft = obj({
	id: str(),
	access: str(),
	/** The reader's name. */
	by: str(),
	/** `answer`: to send in `scope`; `note`: for the captain. */
	kind: oneOf("answer", "note"),
	scope: opt(Scope),
	captain: str(),
	text: str(),
	/** Goes up when the agent writes it again. */
	revision: int(),
	at: int(),
	/** Its source can send it: else it is copied. */
	sends: bool(),
	/** Who it would go out as, and where, in the source's words; a note's captain. `""`: it is copied. */
	to: str(),
});
export type Draft = Static<typeof Draft>;

export const Said = obj({ who: str(), at: int(), text: str(), unread: bool() });
export type Said = Static<typeof Said>;

export const TEXT_MAX = 20_000;
const Id = str({ min: 1, max: 100 });
const Text = str({ min: 1, max: TEXT_MAX });
/** A draft as the person saw it, where it was going (`Draft.to`) included. */
const Seen = obj({ draft: Id, revision: int(), to: str({ max: 1_000 }), text: Text });
const Outcome = oneOf("done", "changed", "gone");

export const AccessKind = accessPlugin.thing("access", {
	version: 1,
	state: {
		mine: obj({
			accesses: arr(Access),
			drafts: arr(Draft),
			/** Model providers a reader can't work with: another program's harness gets none of Pi's tools. */
			harnesses: arr(str()),
		}),
		/** For the agent that asks. `known`: false while the server starts, when nothing may be concluded. */
		shared: obj({
			known: bool(),
			/** It reads, or did: it has no way out, for good. */
			reader: bool(),
			forCaptain: bool(),
			open: arr(Scope),
			/** The readers that work for it, when it is a captain. */
			leads: arr(obj({ reader: str(), name: str(), scopes: arr(str()) })),
		}),
	},
	methods: {
		/** The folders, labels and channels that can be opened as a whole. */
		scopes: method(obj({}), arr(Scope)),
		/** Makes a reader and tells it what the person wants. `captain`: its place, or `""`. */
		open: method(
			obj({
				place: WorkspaceId,
				captain: str({ max: 100 }),
				scopes: arr(obj(WHICH), { min: 1, max: 30 }),
				once: bool(),
				days: int({ min: 0, max: 365 }),
				ask: str({ min: 1, max: 10_000 }),
				model: ModelChoice,
			}),
			obj({ session: SessionId, name: str() }),
		),
		cut: method(obj({ access: Id })),
		discard: method(obj({ draft: Id })),
		/** Sends an answer where it was written for, or a note to its captain. */
		send: method(Seen, Outcome),

		read: method(
			obj({ ...WHICH, unread: bool(), limit: int({ min: 1, max: 50 }) }),
			obj({ messages: arr(Said), left: int() }),
		),
		propose: method(obj({ ...WHICH, text: Text }), obj({ draft: str(), revision: int() })),
		note: method(obj({ text: Text }), obj({ draft: str(), revision: int() })),
		/** A captain's question to a reader of its own. */
		ask: method(obj({ reader: Id, question: str({ min: 1, max: 10_000 }) })),
	},
	ticks: {
		own: {
			label: messages.message("tickMine"),
			for: "people",
			gives: ["mine", "scopes", "open", "cut", "discard", "send"],
			atLeast: viewer,
		},
		use: {
			label: messages.message("tickUse"),
			for: "agents",
			gives: ["shared", "read", "propose", "note", "ask"],
			atLeast: viewer,
		},
	},
	seed: { name: "Agent access", input: {} },
	input: obj({}),
});
