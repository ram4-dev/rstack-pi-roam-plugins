// The Lobby: one in Pi, the page of every collie with its flock. For people only. It answers nothing of anybody's
// collies: the page asks for each as whoever looks, so being on one page gives nobody a new way in.

import { bool, obj, viewer } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { captainsPlugin } from "./plugin.ts";

export const LobbyView = captainsPlugin.view("lobby");
export const LobbyKind = captainsPlugin.thing("lobby", {
	version: 1,
	state: { here: bool() },
	methods: {},
	ticks: { read: { label: messages.message("tickRead"), for: "people", gives: ["here"], atLeast: viewer } },
	seed: { name: "Lobby", input: {} },
	input: obj({}),
});
