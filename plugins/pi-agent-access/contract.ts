// What agents may do with a person's messages, whatever service they are of. A reader is no session of Pi's: it is this
// plugin asking a model on the server (`reader.ts`), with four tools and no more. So nothing here is an agent's but a
// captain's question; all the rest is a person's.

import { arr, bool, int, nul, obj, oneOf, opt, type Static, str, union } from "@earendil-works/pi-roam/v1";
import { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { AccessKindV1, DRAFT, Said, Scope, TEXT_MAX } from "./contract-v1.ts";
import { accessPlugin } from "./plugin.ts";

export { Said, Scope, TEXT_MAX };
export const AccessView = accessPlugin.view("access");

/** Why a reader gave no answer. */
export const TROUBLES = [
	"noModel",
	"provider",
	"model",
	"stopped",
	"interrupted",
	"long",
	"gone",
	"away",
	"paused",
	"costly",
	"today",
] as const;
export type Trouble = (typeof TROUBLES)[number];

/** One place a reader looked at (`reading.ts`): `got` of the `of` newest messages its source hands over. */
export const Look = obj({
	source: str(),
	scope: str(),
	/** What people call the source, the folder and its account. `place` `""`: a conversation, whose name is a stranger's. */
	service: str(),
	place: str(),
	account: str(),
	/** Of the unread ones alone. */
	unread: bool(),
	/** Of what there was when it was handed over. */
	once: bool(),
	got: int(),
	of: int(),
	/** Besides `got`: those of which only the subject or how they begin came. */
	start: int(),
	/** Of `got`, those whose end it didn't get. */
	cut: int(),
	/** It went to look, and got nothing. */
	failed: bool(),
});
export type Look = Static<typeof Look>;
/** What was read to write something: for that question, and before it in the conversation. `more`: older looks left out. */
export const Reading = obj({ now: arr(Look), before: arr(Look), more: int() });
export type Reading = Static<typeof Reading>;

/** `reading`: as it was when this text was written; none: written by 0.1. */
export const Draft = obj({ ...DRAFT, reading: opt(Reading) });
export type Draft = Static<typeof Draft>;

export const Turn = obj({
	id: str(),
	/** `schedule`: its own hour came. */
	who: oneOf("person", "captain", "schedule", "reader"),
	at: int(),
	text: str(),
	trouble: opt(oneOf(...TROUBLES)),
	/** With each answer. */
	reading: opt(Reading),
});
export type Turn = Static<typeof Turn>;

export const Reader = obj({
	id: str(),
	/** The captain it reads for; `""`: for the person alone. */
	captain: str(),
	scopes: arr(Scope),
	/** What it was when handed over, nothing newer. */
	once: bool(),
	/** 0: until cut. */
	until: int(),
	/** When it last read; 0: never. */
	read: int(),
	/** The hour it is asked by itself each day, `"07:30"`; `""`: never. */
	daily: str(),
	/** `null`: one of 0.1, which has to be given one. */
	model: union([ModelChoice, nul()]),
	busy: bool(),
	/** Cut or over: it reads no more, and only its answers are left. */
	ended: bool(),
	/** Its person cut it and that couldn't be kept: it reads nothing now, and would again once Pi restarts. */
	uncut: bool(),
	/** Answers its person hasn't seen. */
	unseen: int(),
	/** It took all it may today of what nobody typed: when it takes more; 0: it hasn't. */
	full: int(),
	/** The newest, oldest first. */
	turns: arr(Turn),
});
export type Reader = Static<typeof Reader>;

const Id = str({ min: 1, max: 100 });
const Which = obj({ source: str({ min: 1, max: 60 }), scope: str({ min: 1, max: 1_000 }) });
export const Ask = str({ min: 1, max: 10_000 });
/** Each day at an hour, where the person is. */
const Daily = obj({ time: str({ pattern: "^([01][0-9]|2[0-3]):[0-5][0-9]$" }), zone: str({ min: 1, max: 60 }) });

/** Version 2: a reader is no session any more. What a page or an agent of version 1 called is gone, not changed. */
export const AccessKindV2 = AccessKindV1.evolve((e) =>
	e
		.addState(
			"desk",
			obj({
				readers: arr(Reader),
				drafts: arr(Draft),
			}),
		)
		/** For the captain that asks: its readers. Neither what they read nor a word of it is in their names. */
		.addState("leads", arr(obj({ reader: str(), name: str(), scopes: arr(str()) })))
		/** Which of these model providers a reader can use. */
		.addMethod("usable", obj({ providers: arr(str({ max: 100 }), { max: 200 }) }), arr(str()))
		.addMethod(
			"start",
			obj({
				captain: str({ max: 100 }),
				scopes: arr(Which, { min: 1, max: 30 }),
				once: bool(),
				days: int({ min: 0, max: 365 }),
				daily: union([Daily, nul()]),
				ask: Ask,
				model: ModelChoice,
			}),
			obj({ reader: str() }),
		)
		/** The person's next question, answered after what it is at. */
		.addMethod("say", obj({ reader: Id, text: Ask }), nul())
		.addMethod("stop", obj({ reader: Id }), nul())
		.addMethod("choose", obj({ reader: Id, model: ModelChoice }), nul())
		.addMethod("seen", obj({ reader: Id }), nul())
		/** Takes a reader that was cut, or not, away with its answers. */
		.addMethod("remove", obj({ reader: Id }), nul())
		.removeState("mine")
		.removeState("shared")
		.removeMethod("open")
		.removeMethod("read")
		.removeMethod("propose")
		.removeMethod("note")
		.changeTick("own", {
			gives: [
				"desk",
				"scopes",
				"usable",
				"start",
				"say",
				"stop",
				"choose",
				"seen",
				"cut",
				"remove",
				"discard",
				"send",
			],
		})
		.changeTick("use", { gives: ["leads", "ask"] }),
);

/** Version 3, of 0.2.1. It only adds. */
export const AccessKind = AccessKindV2.evolve((e) =>
	e
		/** The message each draft was written for, by its source's name for it. One that isn't here: nobody knows. */
		.addState("answers", arr(obj({ draft: str(), message: str() })))
		.changeTick("own", {
			gives: [
				"desk",
				"scopes",
				"usable",
				"start",
				"say",
				"stop",
				"choose",
				"seen",
				"cut",
				"remove",
				"discard",
				"send",
				"answers",
			],
		}),
);
