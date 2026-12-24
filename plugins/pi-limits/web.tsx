import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { command, pageHold } from "@earendil-works/pi-roam/v1/web";
import { preferenceView } from "@earendil-works/pi-roam/v1/web/preferences";
import { LimitsBar, OpenLimits, ShowBar } from "./bar.tsx";
import { Shown } from "./contract.ts";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	command(self, OpenLimits);
	pageHold(self, LimitsBar);
	preferenceView(self, {
		preference: Shown,
		title: messages.message("showBar"),
		group: messages.message("title"),
		description: messages.message("barLine"),
		component: ShowBar,
	});
});
