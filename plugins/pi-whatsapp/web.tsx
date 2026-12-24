import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { thingPage } from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { Board } from "./board.tsx";
import { DeskKind, DeskView } from "./contract.ts";
import { messages } from "./messages.ts";
import { RAIL_SECTION, WhatsappIcon } from "./rail.tsx";
import { chatRoute } from "./route.ts";
import { SOURCE } from "./source.tsx";
import { WhatsappSource } from "./source.web.ts";

export default defineFacet((host, self) => {
	host.serve(WhatsappSource, { compose: ([first]) => first?.value });
	self.contribute(WhatsappSource, SOURCE);
	thingPage(self, DeskKind, {
		title: messages.message("whatsapp"),
		icon: WhatsappIcon,
		views: [
			{
				id: DeskView,
				title: messages.message("whatsapp"),
				area: "main",
				component: Board,
				route: chatRoute,
				read: ["mine"],
			},
		],
	});
	self.contribute(CodingRailSections, [RAIL_SECTION]);
	self.contribute(Translations, messages.translations);
});
