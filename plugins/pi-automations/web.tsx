import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { requestForm, thingPage } from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { entryRenderer } from "@earendil-works/pi-roam/v1/web/transcript";
import { AutomationDetail } from "./automation-detail.tsx";
import { boardRoute } from "./board-route.ts";
import { Board } from "./board-view.tsx";
import { CAPTAIN_PART } from "./captain-part.tsx";
import { CaptainPanelParts } from "./captains.web.ts";
import { AutomationKind, AutomationRun, AutomationView, BoardView, DeskKind, Told } from "./contract.ts";
import { AutomationIcon } from "./icon.tsx";
import { messages } from "./messages.ts";
import { DeskSettings, RunBody, ToldForm, ToldLine } from "./page-parts.tsx";
import { RAIL_SECTION } from "./rail-section.tsx";
import { SOURCE } from "./source.tsx";
import { AutomationsSource } from "./source.web.ts";

export default defineFacet((host, self) => {
	host.serve(AutomationsSource, { compose: ([first]) => first?.value });
	self.contribute(AutomationsSource, SOURCE);
	thingPage(self, DeskKind, {
		title: messages.message("automations"),
		icon: AutomationIcon,
		views: [
			{
				id: BoardView,
				title: messages.message("automations"),
				area: "main",
				component: Board,
				route: boardRoute,
				read: ["desk"],
			},
		],
		settings: { component: DeskSettings, read: ["desk"] },
	});
	thingPage(self, AutomationKind, {
		title: messages.message("automation"),
		icon: AutomationIcon,
		views: [
			{
				id: AutomationView,
				title: messages.message("automation"),
				area: "main",
				component: AutomationDetail,
				read: ["card", "name"],
			},
		],
	});
	entryRenderer(self, AutomationRun, RunBody);
	requestForm(self, Told, ToldForm, { icon: AutomationIcon, description: ToldLine });
	self.contribute(CodingRailSections, [RAIL_SECTION]);
	self.contribute(CaptainPanelParts, [CAPTAIN_PART]);
	self.contribute(Translations, messages.translations);
});
