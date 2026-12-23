import { editor, str, viewer } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { dinoPlugin } from "./plugin.ts";

export const GameView = dinoPlugin.view("game");

export const GameKind = dinoPlugin.thing("game", {
	version: 1,
	make: { atLeast: editor },
	state: { url: str() },
	methods: {},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["url"], atLeast: viewer },
	},
});
