import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { thingPage } from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { Board } from "./board.tsx";
import { DeskKind, DeskView } from "./contract.ts";
import { messages } from "./messages.ts";
import { MailIcon } from "./parts.tsx";
import { RAIL_SECTION } from "./rail.tsx";
import { mailRoute } from "./route.ts";

export default defineFacet((_host, self) => {
	thingPage(self, DeskKind, {
		title: messages.message("mail"),
		icon: MailIcon,
		views: [
			{
				id: DeskView,
				title: messages.message("mail"),
				area: "main",
				component: Board,
				route: mailRoute,
				read: ["mine"],
			},
		],
	});
	self.contribute(CodingRailSections, [RAIL_SECTION]);
	self.contribute(Translations, messages.translations);
});
