// The desk: one in Pi, what the bar's entry opens. For people only. It answers nothing of anybody's messages: the page
// asks each service for them, as whoever looks, so being together gives nobody a new way in.

import {
	anyOf,
	arr,
	attention,
	bool,
	int,
	type KindName,
	method,
	obj,
	oneOf,
	opt,
	Server,
	type Static,
	str,
	unread,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { ReadAt, SessionSummary, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { messages } from "./messages.ts";
import { inboxPlugin } from "./plugin.ts";

export const DeskView = inboxPlugin.view("desk");
export const DeskKind = inboxPlugin.thing("desk", {
	version: 1,
	state: { here: bool() },
	methods: {},
	ticks: { read: { label: messages.message("tickRead"), for: "people", gives: ["here"], atLeast: viewer } },
	seed: { name: "Inbox", input: {} },
	input: obj({}),
});

/** The sessions that failed, or answered something the person hasn't looked at. */
export const Unseen = inboxPlugin.selection("unseen", {
	kinds: [SessionWorkspace],
	depth: "below",
	where: anyOf(attention("failed"), unread(ReadAt, SessionSummary.field("answeredAt"))),
	sort: [{ by: "touchedAt", dir: "desc" }],
});
/** The collies' places (their plugin's kind, by name: this one works without it): what is in them, they tell. */
export const CaptainPlaces = inboxPlugin.selection("captain-places", {
	kinds: [{ name: "ram4.captains.captain" as KindName }],
	depth: "below",
	sort: [{ by: "touchedAt", dir: "desc" }],
});

/** Whom something can be asked of, but the Inbox's own (`EnginePlace`, engine.ts), told here to leave out what is in it. */
export const Askable = inboxPlugin.selection("askable", {
	kinds: [{ name: "ram4.captains.captain" as KindName }, { name: "ram4.inbox.engine" as KindName }, SessionWorkspace],
	depth: "below",
	sort: [{ by: "touchedAt", dir: "desc" }],
});

/** How sorting stands, for whoever asks: theirs alone. */
const SortingState = obj({
	on: bool(),
	/** Up when there is something to ask again; it says nothing of what. */
	beat: int(),
	trouble: oneOf("", "model", "login", "host", "most"),
	/** Today: how many went out, and what they cost, in millionths of a dollar. */
	count: int(),
	micros: int(),
	/** Who gets them; `""`: nobody chosen yet. */
	provider: str(),
	model: str(),
	host: str(),
});
export type SortingState = Static<typeof SortingState>;
const Choice = { provider: str({ min: 1, max: 200 }), model: str({ min: 1, max: 200 }) };
const Conversation = { source: str({ min: 1, max: 40 }), conversation: str({ min: 1, max: 2_000 }) };
const VerdictRow = obj({
	...Conversation,
	at: int(),
	important: bool(),
	said: str(),
	row: opt(obj({ who: str(), subject: str(), start: str(), group: bool() })),
});
/** Says what needs the person, with a model of theirs (`sorter.ts`). For people: an agent gets nothing of it. */
export const Sorting = inboxPlugin.remote("sorting", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { sorting: SortingState },
	methods: {
		/** The models that can be asked from here. */
		offers: method(obj({}), arr(obj({ provider: str(), name: str(), type: str(), models: arr(str()) }))),
		/** Where the words would go: what the person agrees to. */
		where: method(obj(Choice), obj({ name: str(), host: str() })),
		/** With `to`, on, for what comes from now on; without it, off. */
		turn: method(obj({ to: opt(obj({ ...Choice, host: str({ min: 1, max: 300 }), zone: str({ max: 60 }) })) })),
		verdicts: method(obj({}), arr(VerdictRow)),
		correct: method(obj({ ...Conversation, important: bool() })),
	},
});
