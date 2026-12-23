import { contribute, defineFacet, str } from "@earendil-works/pi-roam/v1";
import { Http, thingServer } from "@earendil-works/pi-roam/v1/server";
import { GameKind } from "./contract.ts";
import { dinoPlugin } from "./plugin.ts";

const GAME_ORIGIN = "https://ram4-dev.github.io";

const Url = dinoPlugin.thingValue(GameKind, "url", {
	version: 1,
	schema: str(),
	empty: `${GAME_ORIGIN}/dino-ranking/`,
});

export default defineFacet((host) => {
	thingServer(host, GameKind, {
		values: [Url],
		implement: ({ thing, self }) => {
			const url = Url.at(self, thing);
			return { url: () => url.value };
		},
	});
	// Lets the Pi's page frame the game, served by GitHub Pages.
	contribute(host, dinoPlugin.id("frames"), (self) => {
		self.contribute(Http, { csp: { "frame-src": [GAME_ORIGIN] }, routes: {} });
	});
});
