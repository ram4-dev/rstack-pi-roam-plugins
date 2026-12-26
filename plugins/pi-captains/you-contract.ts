// The owner's own chat with their collie ("You"): the pieces it shows them, what they said, and what it answered. A
// contract and tables of its own, beside the logbook's: whoever reads the logbook reads this, only the collie shows, and
// only a person who may write to it answers.

import {
	arr,
	bool,
	EpochMs,
	int,
	lit,
	method,
	nul,
	num,
	obj,
	oneOf,
	opt,
	PersonId,
	queries,
	Server,
	SessionId,
	type Static,
	str,
	union,
	unknown,
	WorkspaceId,
	whileFollowed,
} from "@earendil-works/pi-roam/v1";
import { LogbookId } from "./contract.ts";
import { captainsPlugin } from "./plugin.ts";
import { KINDS, STAGES } from "./you-pieces.ts";

/** A piece as `readPiece` leaves it: its bounds, and what each kind has, are checked there. */
export const Piece = obj({
	/** The collie's own; the same one again changes the piece in its place. */
	id: str(),
	kind: oneOf(...KINDS),
	title: opt(str()),
	text: opt(str()),
	/** How it is called in passing: "the logo". */
	short: opt(str()),
	/** The session of the flock behind it, and where the detail is. */
	session: opt(str()),
	report: opt(str()),
	stage: opt(oneOf(...STAGES)),
	/** On the collie's machine. */
	files: opt(arr(obj({ path: str(), label: opt(str()) }))),
	actions: opt(arr(str())),
	/** The one the collie recommends, from 1. */
	pick: opt(int()),
	/** It costs money or can't be undone. */
	spends: opt(bool()),
	value: opt(str()),
	series: opt(arr(obj({ label: str(), value: num() }))),
	url: opt(str()),
});
export type Piece = Static<typeof Piece>;

export const Answer = obj({ what: str(), person: PersonId, name: str(), at: EpochMs });
export type Answer = Static<typeof Answer>;

const PIECE_ROW = {
	piece: Piece,
	/** Another one with each change, a later one after it: which version its owner had in front of them. */
	rev: str(),
	bornAt: EpochMs,
	changedAt: EpochMs,
	/** `null`: none, or it asks nothing. */
	answer: union([Answer, nul()]),
	seen: bool(),
	later: bool(),
};
export const PieceRow = obj(PIECE_ROW);
export type PieceRow = Static<typeof PieceRow>;

/** What the collie answered: a `text`, or its plain words where it showed none. */
export const Reply = obj({ piece: Piece, at: EpochMs });

/** One thing a person said, and what the collie answered. */
export const Exchange = obj({
	/** A later one sorts after it. */
	id: str(),
	/** They took one of a piece's answers, or wrote. */
	how: oneOf("answer", "say"),
	/** The piece it is about, and what that was called then; `CHAT` and "": none in particular. */
	piece: str(),
	title: str(),
	text: str(),
	person: PersonId,
	name: str(),
	at: EpochMs,
	/** Whether it reached the collie. */
	sent: bool(),
	reply: union([Reply, nul()]),
});
export type Exchange = Static<typeof Exchange>;

const PieceKey = str({ min: 1, max: 100 });
const RequestId = str({ min: 1, max: 200 });
/** The longest thing a person writes at once. */
export const SAID_MAX = 4_000;
const SaidText = str({ min: 1, max: SAID_MAX });

/** Backwards in time, from `before`; `words`: only those with all of them, whatever their case and accents. */
const Past = obj({ before: opt(str({ max: 100 })), words: opt(str({ max: 200 })) });
const PastPieces = obj({ rows: arr(PieceRow), before: opt(str()) });
const PastTalk = obj({ rows: arr(Exchange), before: opt(str()) });

/** What became of an answer: `already`, somebody gave that one; `changed`, the piece is another by now. */
export const Answered = union([
	obj({ kind: oneOf("taken", "changed") }),
	obj({ kind: lit("already"), answer: Answer }),
]);
/** The answer the piece has, where it was given one that still holds. */
export const Shown = obj({ answer: union([Answer, nul()]) });

const LATER = { id: PieceKey, later: bool() };
const SEEN = { id: PieceKey, rev: str() };
const ANSWER = { id: PieceKey, rev: str(), choice: str({ min: 1, max: 100 }), requestId: RequestId };
const SAY = { id: opt(PieceKey), text: SaidText, requestId: RequestId };
const SETTLE = { said: arr(str(), { max: 100 }), text: str({ max: SAID_MAX }) };

/** The chat of logbook `thing`, as seen at `workspace`. */
export const You = captainsPlugin.remote("you", {
	version: 1,
	params: { workspace: WorkspaceId, thing: LogbookId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: {
		/** All that wait and the newest others, in the order to look at them (`inOrder`). */
		pieces: whileFollowed(arr(PieceRow)),
		/** The newest first. */
		talk: whileFollowed(arr(Exchange)),
	},
	methods: {
		pastPieces: method(Past, PastPieces),
		pastTalk: method(Past, PastTalk),
		/** The collie's own; refused for anyone else, its flock too. `piece`: as its model gave it (`readPiece`). */
		show: method(obj({ piece: unknown() }), Shown),
		drop: method(obj({ id: PieceKey })),
		/** Its run ended with `text` after it was told these: those it showed no answer to get that. */
		settle: method(obj(SETTLE)),
		/** A person's who may write to the collie; the retry of a `requestId` changes nothing. */
		answer: method(obj(ANSWER), Answered),
		say: method(obj(SAY)),
		later: method(obj(LATER)),
		/** They saw it as it was at `rev`. */
		seen: method(obj(SEEN)),
	},
});

const BOOK = { logbook: LogbookId };
/** Who said something, and to which session. */
const SPEAKER = { captain: SessionId, person: PersonId, name: str() };

/** Every collie's chat, for this server's code: it checks no caller. */
export const YouStore = captainsPlugin.local("you-store", {
	version: 1,
	params: {},
	members: {
		pieces: queries(PieceRow, { waiting: obj(BOOK), newest: obj(BOOK) }),
		talk: queries(Exchange, { newest: obj(BOOK) }),
		pastPieces: method(obj({ ...BOOK, past: Past }), PastPieces),
		pastTalk: method(obj({ ...BOOK, past: Past }), PastTalk),
		show: method(obj({ ...BOOK, piece: Piece }), Shown),
		reply: method(obj({ ...BOOK, about: str(), piece: Piece })),
		settle: method(obj({ ...BOOK, ...SETTLE })),
		drop: method(obj({ ...BOOK, id: str() })),
		answer: method(obj({ ...BOOK, ...SPEAKER, ...ANSWER }), Answered),
		say: method(obj({ ...BOOK, ...SPEAKER, ...SAY })),
		later: method(obj({ ...BOOK, ...LATER })),
		seen: method(obj({ ...BOOK, ...SEEN })),
		/** The logbook is gone for good. */
		forget: method(obj(BOOK)),
	},
});

/** What a person said, as the collie's transcript keeps it beside their name. */
export type SaidData = Pick<Exchange, "id" | "how" | "piece" | "title" | "text">;
export const OwnerSaid = captainsPlugin.entry<SaidData>("said");
