// The desk: one in Pi, what the bar's entry opens. For people only. It answers nothing of anybody's messages: the page
// asks each service for them, as whoever looks, so being together gives nobody a new way in.

import { anyOf, attention, bool, type KindName, obj, unread, viewer } from "@earendil-works/pi-roam/v1";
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
