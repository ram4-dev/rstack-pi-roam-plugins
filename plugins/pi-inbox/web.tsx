import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { thingPage, workspacePage } from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { entryRenderer } from "@earendil-works/pi-roam/v1/web/transcript";
import { Board } from "./board.tsx";
import { DeskKind, DeskView } from "./contract.ts";
import { EnginePlace } from "./engine.ts";
import { ErrandBody } from "./errand-bar.tsx";
import { ErrandEntry } from "./errand-contract.ts";
import { messages } from "./messages.ts";
import { DeskIcon, EngineIcon, RAIL_SECTION } from "./rail.tsx";
import { inboxRoute } from "./route.ts";

export default defineFacet((_host, self) => {
	thingPage(self, DeskKind, {
		title: messages.message("inbox"),
		icon: DeskIcon,
		views: [
			{
				id: DeskView,
				title: messages.message("inbox"),
				area: "main",
				component: Board,
				route: inboxRoute,
				read: [],
			},
		],
	});
	workspacePage(self, EnginePlace, { title: messages.message("sort"), icon: EngineIcon });
	entryRenderer(self, ErrandEntry, ErrandBody);
	self.contribute(CodingRailSections, [RAIL_SECTION]);
	self.contribute(Translations, messages.translations);
});
