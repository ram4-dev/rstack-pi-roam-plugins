import { collectedByKey, defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { MenuBookIcon, requestForm, thingPage, workspacePage } from "@earendil-works/pi-roam/v1/web";
import { CodingRailActions, CodingRailRows, CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { CaptainMake } from "./captain-make.tsx";
import { CaptainScreen } from "./captain-view.tsx";
import { CAPTAIN_ROWS, CAPTAINS_SECTION, CHANGE_ICON } from "./captains-section.tsx";
import { Captain, CaptainView, LogbookKind } from "./contract.ts";
import { CaptainPanelParts } from "./contract.web.ts";
import { CaptainIcon } from "./icon.tsx";
import { captainRoute } from "./issue-route.ts";
import { LobbyIcon } from "./lobby-button.tsx";
import { LobbyKind, LobbyView } from "./lobby-contract.ts";
import { LobbyPage } from "./lobby-page.tsx";
import { lobbyRoute } from "./lobby-route.ts";
import { LOGBOOK_READ, LogbookSettings } from "./logbook-panel.tsx";
import { messages } from "./messages.ts";
import { Unattended } from "./owed-contract.ts";
import { UnattendedForm, UnattendedLine } from "./owed-form.tsx";
import { SOURCE } from "./source.tsx";
import { CaptainsSource } from "./source.web.ts";

export default defineFacet((host, self) => {
	host.serve(CaptainsSource, { compose: ([first]) => first?.value });
	self.contribute(CaptainsSource, SOURCE);
	host.serve(CaptainPanelParts, {
		compose: (table, { report }) =>
			[...collectedByKey(table, ({ part }) => part, report).values()]
				.map(({ value }) => value)
				.sort((a, b) => a.order - b.order),
	});
	workspacePage(self, Captain, {
		title: messages.message("captain"),
		icon: CaptainIcon,
		make: { component: CaptainMake },
		views: [{ id: CaptainView, title: messages.message("view"), component: CaptainScreen, route: captainRoute }],
	});
	thingPage(self, LogbookKind, {
		title: messages.message("logbook"),
		icon: MenuBookIcon,
		views: [],
		settings: { component: LogbookSettings, read: LOGBOOK_READ },
	});
	thingPage(self, LobbyKind, {
		title: messages.message("lobby"),
		icon: LobbyIcon,
		views: [
			{
				id: LobbyView,
				title: messages.message("lobby"),
				area: "main",
				component: LobbyPage,
				route: lobbyRoute,
				read: [],
			},
		],
	});
	requestForm(self, Unattended, UnattendedForm, { icon: CaptainIcon, description: UnattendedLine });
	self.contribute(CodingRailSections, [CAPTAINS_SECTION]);
	self.contribute(CodingRailActions, [CHANGE_ICON]);
	self.contribute(CodingRailRows, [CAPTAIN_ROWS]);
	self.contribute(Translations, messages.translations);
});
