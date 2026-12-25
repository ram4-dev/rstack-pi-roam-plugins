// The desk: one in Pi, what the bar's entry opens. For people only. It answers nothing of anybody's messages: the page
// asks each service for them, as whoever looks, so being together gives nobody a new way in.

import { bool, obj, viewer } from "@earendil-works/pi-roam/v1";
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
