// The desk: one in Pi, what the bar's entry opens. For people only: an agent gets nothing from it, not even a read; and
// each person gets their own accounts and nobody else's. No account is a thing of Pi: its name, its address and its mail
// are in no list, search or tool of Pi's.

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
	Server,
	type Static,
	str,
	union,
	viewer,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { mailPlugin } from "./plugin.ts";
import { KINDS } from "./provider-kinds.ts";
import { SEND_TROUBLES } from "./send-troubles.ts";
import { CODES, TRIED_AS, TROUBLES } from "./trouble.ts";

export const DeskView = mailPlugin.view("desk");

export const AccountId = str({ min: 1, max: 60 });
export const AccountKind = oneOf(...KINDS);
export const Trouble = oneOf(...TROUBLES);
const Address = str({ min: 3, max: 320, pattern: '^[^\\s@<>"]+@[^\\s@<>"]+$' });
const Name = str({ min: 1, max: 60 });
/** How a sign-in was answered: a known code, and which form of the user it was for. Safe to copy to anyone. */
const Tries = arr(obj({ as: oneOf(...TRIED_AS), code: oneOf(...CODES) }));
const Failed = obj({ kind: lit("trouble"), trouble: Trouble, tries: Tries });

/** What every account has by the same name; `folder:<id>`: one of its own. */
export const ROLES = ["inbox", "starred", "drafts", "sent", "archive", "junk", "trash"] as const;
export type Role = (typeof ROLES)[number];

export const Account = obj({
	id: AccountId,
	name: str(),
	kind: AccountKind,
	/** The one it signs in with. */
	address: str(),
	/** Its others: aliases, the person's own domain. */
	others: arr(str()),
	/** Shown only from the workspace it was added in, and from Principal. */
	here: bool(),
	/** Its colour. */
	hue: int(),
	state: oneOf("connecting", "on", "waiting", "stopped"),
	trouble: opt(Trouble),
	tries: Tries,
	filling: bool(),
	refused: int(),
	/** When it was last like the server's; 0: never. */
	synced: int(),
	unread: int(),
	/** Gmail's are labels: a conversation has many. The others' are folders: it is in one. */
	labels: bool(),
	own: arr(obj({ id: int(), name: str() })),
});
export type Account = Static<typeof Account>;

export const Row = obj({
	account: AccountId,
	thread: str(),
	who: str(),
	subject: str(),
	start: str(),
	at: int(),
	count: int(),
	unread: bool(),
	starred: bool(),
	files: bool(),
	labels: arr(str()),
	/** The person's address it came to, when it isn't the account's own; `""`. */
	got: str(),
});
export type Row = Static<typeof Row>;
const Page = obj({
	rows: arr(Row),
	/** There are more here. */
	more: bool(),
	/** The mail server has older ones. */
	older: bool(),
});

const Someone = obj({ name: str(), address: str() });
export const Message = obj({
	id: int(),
	from: Someone,
	to: arr(Someone),
	cc: arr(Someone),
	at: int(),
	/** The person's address it came to, or was sent from: what its answer is to be sent from. `""`: it doesn't say. */
	got: str(),
	start: str(),
	files: arr(obj({ part: str(), name: str(), size: int(), runs: bool() })),
});
export type Message = Static<typeof Message>;
export const Thread = obj({
	subject: str(),
	starred: bool(),
	unread: bool(),
	labels: arr(str()),
	/** Where it is, by role; `""`: in one of the account's own folders. */
	places: arr(str()),
	/** The account's own folder it is in; 0: none. */
	folder: int(),
	messages: arr(Message),
});
export type Thread = Static<typeof Thread>;

export const ACTIONS = [
	"archive",
	"trash",
	"inbox",
	"move",
	"read",
	"unread",
	"star",
	"unstar",
	"label",
	"unlabel",
] as const;
const Where = { account: union([AccountId, lit("")]), place: str({ max: 40 }) };
const One = { account: AccountId, thread: str({ max: 500 }) };
const Id = int({ min: 1 });
const Person = { name: Name, address: Address, others: arr(Address) };
const Done = union([obj({ kind: lit("done"), account: AccountId }), Failed]);

export const DeskKindV1 = mailPlugin.thing("desk", {
	version: 1,
	state: {
		/** The person's accounts, as seen from the workspace asked; `beat` goes up when there is something to read again. */
		mine: obj({
			...{ ready: bool(), beat: int() },
			accounts: arr(Account),
			/** The person's other ones, which don't show in this workspace. */
			elsewhere: arr(obj({ id: AccountId, name: str(), address: str() })),
		}),
	},
	methods: {
		/** `got`: only what came to that address; `""`: all. */
		list: method(
			obj({ ...Where, got: str({ max: 320 }), words: str({ max: 200 }), limit: int({ min: 1, max: 1_000 }) }),
			Page,
		),
		/** Asks for what is older, or for `words`, at the mail servers. */
		older: method(obj(Where)),
		find: method(obj({ account: Where.account, words: str({ min: 1, max: 200 }) }), bool()),
		/** Looks again now. */
		refresh: method(obj({})),
		thread: method(obj(One), union([Thread, obj({ kind: lit("gone") })])),
		/** Its text, or a one-time address of its HTML, cleaned, for a frame of its own; `images`: with its remote ones. */
		body: method(
			obj({ message: Id, images: bool() }),
			union([
				obj({ kind: lit("text"), text: str() }),
				obj({ kind: lit("html"), url: str(), blocked: int() }),
				Failed,
			]),
		),
		/** An address to download a file, good for an hour. */
		file: method(
			obj({ message: Id, part: str({ max: 40 }) }),
			union([obj({ kind: lit("url"), url: str() }), Failed]),
		),
		/** Answers what undoes it, for a few seconds; `""`: nothing to undo. */
		act: method(
			obj({ ...One, place: str({ max: 40 }), act: oneOf(...ACTIONS), arg: opt(str({ max: 500 })) }),
			union([obj({ kind: lit("done"), undo: str() }), Failed]),
		),
		undo: method(obj({ ...One, batch: str({ max: 60 }) }), bool()),
		/** The person's own account: what it is called, its other addresses, whether it shows in this workspace. */
		change: method(obj({ account: AccountId, name: Name, others: arr(Address), here: opt(bool()) })),
		/** Shows it in this workspace. */
		show: method(obj({ account: AccountId })),
		remove: method(obj({ account: AccountId })),
		/** The person saw that some act was refused. */
		noted: method(obj({ account: AccountId })),

		// Adding one, or signing in again (`account`); it shows in the workspace `from`. Nothing secret comes back.
		/** With a password the provider made for this app: the way in to both. */
		password: method(
			obj({
				...{ account: opt(AccountId), kind: AccountKind, ...Person, from: WorkspaceId },
				password: str({ min: 1, max: 1_000 }),
			}),
			Done,
		),
		/** Gmail with the person's own Google app, for who has one. */
		/** `clientId` `""`: the one it had. */
		google: method(
			obj({
				...{ account: opt(AccountId), ...Person, from: WorkspaceId },
				...{ clientId: str({ max: 300 }), clientSecret: str({ max: 300 }) },
			}),
			union([obj({ kind: lit("go"), url: str(), attempt: str() }), Failed]),
		),
		googleBack: method(obj({ attempt: str({ max: 60 }), address: str({ max: 5_000 }) }), Done),
	},
	ticks: {
		read: {
			label: messages.message("tickRead"),
			for: "people",
			gives: [
				...(["mine", "list", "older", "find", "refresh", "thread", "body", "file", "act", "undo"] as const),
				...(["change", "show", "remove", "noted"] as const),
			],
			atLeast: viewer,
		},
		connect: {
			label: messages.message("tickConnect"),
			for: "people",
			gives: ["read", "password", "google", "googleBack"],
			atLeast: admin,
		},
	},
	seed: { name: "Mail", input: {} },
	input: obj({}),
});

// Version 2, of 0.5.0. It only adds: whoever has the first one goes on as before.

export const VIEWS = ["all", "waits", "unread"] as const;
export type View = (typeof VIEWS)[number];
export const RowsAsk = obj({
	account: Where.account,
	view: oneOf(...VIEWS),
	words: str({ max: 200 }),
	/** Only from these addresses; none: from anybody. */
	people: arr(str({ min: 1, max: 320 })),
	limit: int({ min: 1, max: 1_000 }),
});
export type RowsAsk = Static<typeof RowsAsk>;
/** `waits`: somebody waits for the person there (`waiting`, index-db.ts). `address`: who it is from. */
export const WaitRow = obj({
	...{ account: AccountId, thread: str(), who: str(), subject: str(), start: str(), at: int(), count: int() },
	...{ unread: bool(), starred: bool(), files: bool(), labels: arr(str()), got: str() },
	...{ waits: bool(), address: str() },
});
export type WaitRow = Static<typeof WaitRow>;

export const DeskKindV2 = DeskKindV1.evolve((e) =>
	e
		/** How many conversations wait for the person, of the accounts of `mine`. */
		.addState("waiting", int())
		/** Of the inbox. */
		.addMethod("rows", RowsAsk, obj({ rows: arr(WaitRow), more: bool() }))
		.addMethod("isWaiting", obj(One), bool())
		/** Nobody waits there, until something else comes; `done: false` takes it back. Only here: the server isn't told. */
		.addMethod("settle", obj({ ...One, done: bool() }), nul())
		.changeTick("read", {
			gives: [
				...(["mine", "list", "older", "find", "refresh", "thread", "body", "file", "act", "undo"] as const),
				...(["change", "show", "remove", "noted"] as const),
				...(["waiting", "rows", "isWaiting", "settle"] as const),
			],
		}),
);

/** Version 3, of 0.5.1. It only adds, too. */
export const DeskKindV3 = DeskKindV2.evolve((e) =>
	e
		/** How many first contacts there are in doubt: in no number of who waits. */
		.addState("firsts", int())
		.addMethod("firstRows", obj({ account: Where.account, limit: int({ min: 1, max: 1_000 }) }), arr(WaitRow))
		/** How one stands. `from`: whom to know it by; `quiet`: the person said that nobody ever waits of theirs. */
		.addMethod("standing", obj(One), obj({ waits: bool(), first: bool(), quiet: bool(), from: str() }))
		.addMethod("quiet", obj({ account: AccountId, from: str({ min: 1, max: 320 }), on: bool() }), nul())
		.changeTick("read", {
			gives: [
				...(["mine", "list", "older", "find", "refresh", "thread", "body", "file", "act", "undo"] as const),
				...(["change", "show", "remove", "noted"] as const),
				...(["waiting", "rows", "isWaiting", "settle"] as const),
				...(["firsts", "firstRows", "standing", "quiet"] as const),
			],
		}),
);

/** Why a mail needs attention (`Why`, index-db.ts): only those that count. */
export const REASONS = ["always", "reply", "written", "person", "gmail"] as const;
export type Reason = (typeof REASONS)[number];
const SAID = ["always", "never", ""] as const;

/** Version 4, of 0.5.3. It only adds: `waiting` and `rows` tell what needs attention, by the new rule. */
export const DeskKindV4 = DeskKindV3.evolve((e) =>
	e
		.addMethod("reasons", obj({}), arr(obj({ account: AccountId, thread: str(), why: oneOf(...REASONS) })))
		/** Whom a conversation is with, and what the person said of them: to be told always, never, or as of anybody. */
		.addMethod("sender", obj(One), obj({ from: str(), said: oneOf(...SAID) }))
		.addMethod("tell", obj({ account: AccountId, from: str({ min: 1, max: 320 }), said: oneOf(...SAID) }), nul())
		.changeTick("read", {
			gives: [
				...(["mine", "list", "older", "find", "refresh", "thread", "body", "file", "act", "undo"] as const),
				...(["change", "show", "remove", "noted"] as const),
				...(["waiting", "rows", "isWaiting", "settle"] as const),
				...(["firsts", "firstRows", "standing", "quiet"] as const),
				...(["reasons", "sender", "tell"] as const),
			],
		}),
);

// Version 5, of 0.6.0: writing and sending. A tick of its own, for people only: an agent has none of it.

export const HOWS = ["new", "answer", "all", "forward"] as const;
export const LETTER_STATES = ["draft", "queued", "sending", "sent", "failed", "unknown"] as const;
const LetterId = str({ min: 1, max: 60 });
const SendTrouble = oneOf(...SEND_TROUBLES);
const NoLetter = obj({ kind: lit("trouble"), trouble: SendTrouble });
const Whom = arr(obj({ name: str({ max: 200 }), address: str({ max: 320 }) }));
/** Those of one mail together, to all of `To`, `Cc` and `Bcc`. */
export const MOST_PEOPLE = 100;
/** What its files weigh together: with it, both providers take the mail. */
export const MOST_BYTES = 14 * 1024 * 1024;
const Fate = {
	state: oneOf(...LETTER_STATES),
	/** Queued: when it goes, and until when it can be taken back. Sent: when it went. */
	at: int(),
	trouble: opt(SendTrouble),
	/** The server's numbers. */
	code: str(),
	/** Those it was refused for. */
	people: arr(str()),
};
/**
 * How an address of the person's stands with its account's server. `yes`: the account's own, or one it went out from;
 * `new`: never tried from here; `taken`: the server took a mail from it and shows no copy that says how it went; `no`:
 * it went out as another, or was refused.
 */
export const STANDS = ["yes", "new", "taken", "no"] as const;
export const Letter = obj({
	...{ id: LetterId, rev: int(), account: str(), thread: str(), how: oneOf(...HOWS) },
	/** `address` `""`: the person hasn't chosen yet. */
	from: Someone,
	/** `main`: the account's own address, which its server may put in its place. */
	...{ stands: oneOf(...STANDS), main: str() },
	/** The address it was written to, when it isn't good to answer from; `""`. */
	unfit: str(),
	...{ to: arr(Someone), cc: arr(Someone), bcc: arr(Someone), subject: str() },
	/** The least HTML (`rich.ts`). */
	body: str(),
	/** What it answers, in words; `quoted`: it goes with it. */
	quote: union([nul(), obj({ head: str(), text: str() })]),
	quoted: bool(),
	files: arr(obj({ id: str(), name: str(), size: int() })),
	/** Its answer was asked for at another address than the sender's. */
	instead: union([nul(), obj({ asked: arr(Someone), sender: Someone })]),
	...Fate,
});
export type Letter = Static<typeof Letter>;
export const LetterLine = obj({
	...{ id: LetterId, rev: int(), files: int(), account: str() },
	/** The conversation it was written in, and the account that has it; `""`: none. */
	...{ thread: str(), home: str() },
	/** Whom to, in one line. */
	to: str(),
	...{ subject: str(), start: str(), changed: int() },
	/** Its copy is among the sent. */
	copied: bool(),
	/** To be told once: `swapped`, it went out from `went` and not from `from`; `found`, it had gone already, and once. */
	note: oneOf("", "swapped", "found"),
	...{ from: str(), went: str() },
	...Fate,
});
export type LetterLine = Static<typeof LetterLine>;
export const Sender = obj({ account: AccountId, address: str(), name: str(), stands: oneOf(...STANDS) });
export type Sender = Static<typeof Sender>;
/** What the person sees when they send it: any other thing doesn't go. */
const Seen = {
	...{ id: LetterId, rev: int(), account: str({ max: 60 }), from: str({ max: 320 }) },
	...{ to: Whom, cc: Whom, bcc: Whom, subject: str({ max: 500 }) },
};
const Gone = obj({ kind: lit("gone") });
const Changed = obj({ kind: lit("changed"), letter: Letter });

export const DeskKind = DeskKindV4.evolve(
	(e) =>
		e
			/** Those begun and those that went a moment ago; one nobody wrote in isn't told. */
			.addState("letters", arr(LetterLine))
			/** What the person may write from. */
			.addMethod("senders", obj({}), arr(Sender))
			/** Whom they wrote to before. */
			.addMethod("known", obj({ words: str({ max: 200 }) }), arr(Someone))
			/** Begins one, or goes on with the one there is for that message. `text`: words to begin with, at the top. */
			.addMethod(
				"begin",
				obj({
					...{ account: str({ max: 60 }), message: opt(Id), how: oneOf(...HOWS) },
					/** In place of `message`: one of a conversation, by the name its source gives it to agents. */
					of: opt(obj({ thread: str({ max: 500 }), key: str({ min: 1, max: 500 }) })),
					...{ text: opt(str({ max: 200_000 })), lang: oneOf("es", "en"), zone: str({ max: 60 }) },
				}),
				union([Letter, NoLetter]),
			)
			.addMethod("letter", obj({ id: LetterId }), union([Letter, Gone]))
			/** `changed`: it was written in elsewhere, and this kept nothing. */
			.addMethod(
				"keep",
				obj({ ...Seen, body: str({ max: 400_000 }), quoted: bool() }),
				union([obj({ kind: lit("kept"), rev: int() }), Changed, Gone]),
			)
			.addMethod("discard", obj({ id: LetterId }), nul())
			/** Where to `PUT` a file for it, once. */
			.addMethod(
				"attach",
				obj({ id: LetterId, name: str({ min: 1, max: 255 }), size: int({ min: 0 }) }),
				union([obj({ kind: lit("url"), url: str() }), NoLetter]),
			)
			/** A file of a message received, for it. */
			.addMethod(
				"bring",
				obj({ id: LetterId, message: Id, part: str({ max: 40 }) }),
				union([obj({ kind: lit("done") }), NoLetter]),
			)
			.addMethod("detach", obj({ id: LetterId, file: str({ max: 60 }) }), nul())
			/**
			 * Only ever by a person's own hand. `again`: they know that it may arrive twice. `already`: it had gone, or was
			 * about to: nothing was done. `unsure`: nobody knows that it goes out from there, and nothing was done until they
			 * say so with `sure`.
			 */
			.addMethod(
				"send",
				obj({ ...Seen, files: arr(str({ max: 60 })), again: bool(), sure: bool() }),
				union([
					obj({ kind: lit("queued"), until: int() }),
					obj({ kind: lit("already"), state: Fate.state }),
					obj({ kind: lit("unsure"), main: str() }),
					Changed,
					Gone,
					NoLetter,
				]),
			)
			/** Takes it back while it waits; `false`: it went. */
			.addMethod("unsend", obj({ id: LetterId }), bool())
			/** Its `note` was read. */
			.addMethod("noticed", obj({ id: LetterId }), nul())
			// Told with the rest: a page that may only read says nothing less of what went.
			.changeTick("read", {
				gives: [
					...(["mine", "list", "older", "find", "refresh", "thread", "body", "file", "act", "undo"] as const),
					...(["change", "show", "remove", "noted"] as const),
					...(["waiting", "rows", "isWaiting", "settle"] as const),
					...(["firsts", "firstRows", "standing", "quiet"] as const),
					...(["reasons", "sender", "tell", "letters"] as const),
				],
			})
			.addTick("write", {
				label: messages.message("tickWrite"),
				gives: [
					...(["read", "senders", "known", "begin", "letter", "keep", "discard"] as const),
					...(["attach", "bring", "detach", "send", "unsend", "noticed"] as const),
				],
			}),
	// Said here, as an edit can't: left out, it would be agents' too.
	{ for: { write: "people" }, atLeast: { write: viewer } },
);

/**
 * A conversation in words, for the person themselves: what they give an agent when they ask one to see to it, from the
 * Inbox. `whole`: all of it, as far as it fits; if not, only its last message.
 */
export const Given = mailPlugin.remote("given", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: {},
	methods: {
		of: method(
			obj({ ...One, whole: bool() }),
			obj({
				messages: arr(obj({ who: str(), at: int(), text: str() })),
				/** Some were left out. */
				cut: bool(),
				/** The names of their files. */
				files: arr(str()),
			}),
		),
	},
});
