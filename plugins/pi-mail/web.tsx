import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { thingPage } from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { MailAgentParts } from "./agent-parts.web.ts";
import { Board } from "./board.tsx";
import { DeskKind, DeskView } from "./contract.ts";
import { messages } from "./messages.ts";
import { MailIcon } from "./parts.tsx";
import { RAIL_SECTION } from "./rail.tsx";
import { mailRoute } from "./route.ts";
import { SOURCE } from "./source.tsx";
import { MailSource } from "./source.web.ts";

export default defineFacet((host, self) => {
	host.serve(MailAgentParts, { compose: ([first]) => first?.value });
	host.serve(MailSource, { compose: ([first]) => first?.value });
	self.contribute(MailSource, SOURCE);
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
				read: ["mine", "letters"],
			},
		],
	});
	self.contribute(CodingRailSections, [RAIL_SECTION]);
	self.contribute(Translations, messages.translations);
});
