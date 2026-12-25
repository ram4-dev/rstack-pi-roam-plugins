// The desk: one in Pi, what the bar's entry opens. For people only: an agent gets nothing from it, not even a read; and
// each person gets their own WhatsApp and nobody else's. No chat is a thing of Pi: none is in its lists, searches or
// tools.

import {
	admin,
	arr,
	bool,
	int,
	lit,
	method,
	nul,
	obj,
	oneOf,
	opt,
	type Static,
	str,
	union,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { messages } from "./messages.ts";
import { whatsappPlugin } from "./plugin.ts";
import { TROUBLES } from "./trouble.ts";

export const DeskView = whatsappPlugin.view("desk");

/** A chat's address in WhatsApp: a person's or a group's. */
export const ChatId = str({ min: 3, max: 120, pattern: "^[0-9A-Za-z._-]+@[a-z.]+$" });
const MessageId = str({ min: 1, max: 120 });
const Failed = obj({ kind: lit("trouble"), trouble: oneOf(...TROUBLES) });

export const KINDS = [
	"text",
	"image",
	"video",
	"audio",
	"voice",
	"sticker",
	"document",
	"location",
	"contact",
	"poll",
	"call",
	"waiting",
	"deleted",
	"other",
] as const;
export type Kind = (typeof KINDS)[number];

export const Line = obj({
	/** `off`: none linked; `linking`: waiting for the phone; `waiting`: tries again by itself; `stopped`: needs its person. */
	state: oneOf("off", "connecting", "linking", "on", "waiting", "stopped"),
	trouble: opt(oneOf(...TROUBLES)),
	/** What the phone scans: how many squares a side, and the dark ones as an SVG path. */
	qr: opt(obj({ size: int(), path: str() })),
	/** What is typed in the phone, instead of scanning; for which number, and until when it is surely good. */
	code: opt(obj({ text: str(), phone: str(), until: int(), cut: bool() })),
	/** WhatsApp gives no more codes until then. */
	rest: opt(int()),
	/** What happened, for who helps: a stage and codes, with no number, name or word of WhatsApp's. */
	details: opt(str()),
	name: str(),
	phone: str(),
	unread: int(),
	/** Bringing what the phone hands over at first. */
	filling: bool(),
});
export type Line = Static<typeof Line>;

export const VIEWS = ["all", "unread", "groups", "archived"] as const;
export type View = (typeof VIEWS)[number];
export const Chat = obj({
	id: str(),
	name: str(),
	group: bool(),
	at: int(),
	/** Who wrote the last one, in a group; `""`: nobody to name. */
	who: str(),
	mine: bool(),
	kind: oneOf(...KINDS),
	text: str(),
	/** How many weren't read; -1: marked as unread by hand. */
	unread: int(),
	pinned: bool(),
	muted: bool(),
});
export type Chat = Static<typeof Chat>;
export const Found = obj({ chat: str(), name: str(), id: str(), at: int(), who: str(), text: str() });
export type Found = Static<typeof Found>;

export const Item = obj({
	id: str(),
	mine: bool(),
	who: str(),
	/** One number for each who writes, for their colour. */
	hue: int(),
	at: int(),
	kind: oneOf(...KINDS),
	text: str(),
	file: opt(
		obj({
			name: str(),
			type: str(),
			size: int(),
			seconds: int(),
			width: int(),
			height: int(),
			/** A tiny picture of it, as a `data:` address; `""`: none. */
			small: str(),
			/** Whether the page may show it, and not only save it. */
			shows: bool(),
		}),
	),
	quote: opt(obj({ who: str(), text: str(), kind: oneOf(...KINDS) })),
	reactions: arr(obj({ emoji: str(), count: int() })),
	/** 0: failed; 1: on its way; 2: sent; 3: delivered; 4: read. */
	status: int(),
	edited: bool(),
});
export type Item = Static<typeof Item>;

export const ASKS = ["summary", "reply", "pending", "question"] as const;
const InChat = { chat: ChatId };

export const DeskKindV1 = whatsappPlugin.thing("desk", {
	version: 1,
	state: {
		/** The person's line; `beat` goes up when there is something to read again. */
		mine: obj({ ready: bool(), beat: int(), line: Line, model: union([ModelChoice, nul()]) }),
	},
	methods: {
		list: method(
			obj({ view: oneOf(...VIEWS), words: str({ max: 200 }), limit: int({ min: 1, max: 1_000 }) }),
			obj({ chats: arr(Chat), more: bool(), found: arr(Found) }),
		),
		/** The newest of a chat; `reach`: as many as it takes to have that one. */
		chat: method(
			obj({ ...InChat, limit: int({ min: 1, max: 1_000 }), reach: opt(MessageId) }),
			union([
				obj({
					kind: lit("chat"),
					name: str(),
					group: bool(),
					phone: str(),
					archived: bool(),
					/** Whether the person may write in it. */
					writes: bool(),
					items: arr(Item),
					more: bool(),
				}),
				obj({ kind: lit("gone") }),
			]),
		),
		/** Asks the phone for what is older than what is here. */
		older: method(obj(InChat), union([obj({ kind: lit("done") }), Failed])),
		/** Only by the person's hand: no other method sends a message. */
		send: method(
			obj({ ...InChat, text: str({ min: 1, max: 20_000 }), quote: opt(MessageId) }),
			union([obj({ kind: lit("done"), id: str() }), Failed]),
		),
		/** The person says they read it: told in the phone too, and to who wrote. Showing a chat isn't saying it. */
		seen: method(obj(InChat)),
		/** An address to show or save a file, good for an hour. */
		file: method(obj({ ...InChat, message: MessageId }), union([obj({ kind: lit("url"), url: str() }), Failed])),
		/** Asks the model; it answers words, and does nothing. `chat` `""`: about the chats not read yet. */
		ask: method(
			obj({
				chat: union([ChatId, lit("")]),
				what: oneOf(...ASKS),
				words: str({ max: 2_000 }),
				model: ModelChoice,
			}),
			union([obj({ kind: lit("answer"), text: str() }), Failed]),
		),
		choose: method(obj({ model: ModelChoice })),
		/** Tries again now. */
		again: method(obj({})),
		/** Takes this device out of the phone's list, and the copy with it. */
		unlink: method(obj({})),
		/** Links the person's phone: the QR comes in `mine`. */
		link: method(obj({}), union([obj({ kind: lit("done") }), Failed])),
		/** For who can't scan: a code to type in the phone with this number, whole (`phoneIn`). Asked again, another. */
		code: method(
			obj({ phone: str({ min: 8, max: 15, pattern: "^[1-9][0-9]+$" }) }),
			union([obj({ kind: lit("done") }), Failed]),
		),
	},
	ticks: {
		read: {
			label: messages.message("tickRead"),
			for: "people",
			gives: [
				...(["mine", "list", "chat", "older", "send", "seen", "file"] as const),
				...(["ask", "choose", "again", "unlink"] as const),
			],
			atLeast: viewer,
		},
		connect: {
			label: messages.message("tickConnect"),
			for: "people",
			gives: ["read", "link", "code"],
			atLeast: admin,
		},
	},
	seed: { name: "WhatsApp", input: {} },
	input: obj({}),
});

// Version 2, of 0.2.0. It only adds: whoever has the first one goes on as before.

export const ROW_VIEWS = ["all", "waits", "unread", "groups", "archived"] as const;
export type RowView = (typeof ROW_VIEWS)[number];
export const RowsAsk = obj({
	view: oneOf(...ROW_VIEWS),
	words: str({ max: 200 }),
	/** Only the chats with these phones; none: with anybody. */
	people: arr(str({ min: 1, max: 40 })),
	limit: int({ min: 1, max: 1_000 }),
	/** The pinned first, and each by its last message, as in the phone; else by `stands`, to go among other things. */
	pins: bool(),
});
export type RowsAsk = Static<typeof RowsAsk>;
export const Row = obj({
	...{
		id: str(),
		name: str(),
		group: bool(),
		at: int(),
		who: str(),
		mine: bool(),
		kind: oneOf(...KINDS),
		text: str(),
	},
	...{ unread: int(), pinned: bool(), muted: bool() },
	phone: str(),
	archived: bool(),
	writes: bool(),
	/** Somebody waits for the person here (`WAITS`, copy.ts). In a group, `text` is then what named them. */
	waits: bool(),
	/** When the first one not read came; 0: all is read. */
	since: int(),
	/** Where it goes in a list by time: a busy group goes up once, and again if it names the person. */
	stands: int(),
});
export type Row = Static<typeof Row>;
const Did = union([obj({ kind: lit("done") }), Failed]);

export const DeskKind = DeskKindV1.evolve((e) =>
	e
		/** How many chats wait for the person. */
		.addState("waiting", int())
		.addMethod("rows", RowsAsk, obj({ rows: arr(Row), more: bool(), found: arr(Found) }))
		/** One of them, as `rows` gives it. */
		.addMethod("about", obj(InChat), union([obj({ kind: lit("chat"), row: Row }), obj({ kind: lit("gone") })]))
		/** In the phone too; each is so here only once WhatsApp has it. */
		.addMethod("archive", obj({ ...InChat, on: bool() }), Did)
		/** `until`: in milliseconds; -1: for ever; 0: not any more. */
		.addMethod("mute", obj({ ...InChat, until: int({ min: -1 }) }), Did)
		/** Nobody waits there, until something else comes; `done: false` takes it back. */
		.addMethod("settle", obj({ ...InChat, done: bool() }), Did)
		.changeTick("read", {
			gives: [
				...(["mine", "list", "chat", "older", "send", "seen", "file"] as const),
				...(["ask", "choose", "again", "unlink"] as const),
				...(["waiting", "rows", "about", "archive", "mute", "settle"] as const),
			],
		}),
);
