import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { thingPage } from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { Board } from "./board.tsx";
import { DeskKind, DeskView } from "./contract.ts";
import { messages } from "./messages.ts";
import { DeskIcon, RAIL_SECTION } from "./rail.tsx";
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
	self.contribute(CodingRailSections, [RAIL_SECTION]);
	self.contribute(Translations, messages.translations);
});
