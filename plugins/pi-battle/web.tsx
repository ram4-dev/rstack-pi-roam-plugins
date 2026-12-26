import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { Components, command, componentOf, thingPage } from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections, CodingScreenTitle } from "@earendil-works/pi-roam/v1/web/coding";
import { ArenaKind, ArenaView } from "./contract.ts";
import { Game, GameSettings } from "./game.tsx";
import { messages } from "./messages.ts";
import { BattleIcon, OpenBattle, RAIL_SECTION } from "./rail.tsx";
import { ScreenTitle } from "./title.tsx";

export default defineFacet((_host, self) => {
	thingPage(self, ArenaKind, {
		title: messages.message("title"),
		icon: BattleIcon,
		views: [
			{ id: ArenaView, title: messages.message("title"), area: "main", component: Game, read: ["view", "far"] },
		],
		settings: { component: GameSettings, read: ["view", "far"] },
	});
	command(self, OpenBattle);
	self.contribute(CodingRailSections, [RAIL_SECTION]);
	self.contribute(Components, [componentOf(CodingScreenTitle, ScreenTitle, { replaces: true })]);
	self.contribute(Translations, messages.translations);
});
