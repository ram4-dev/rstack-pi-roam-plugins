import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { command, pageHold } from "@earendil-works/pi-roam/v1/web";
import { preferenceView } from "@earendil-works/pi-roam/v1/web/preferences";
import { LimitsBar, OpenLimits, ShowBar } from "./bar.tsx";
import { Shown } from "./contract.ts";
import { messages } from "./messages.ts";
import { SOURCE } from "./source.tsx";
import { LimitsSource } from "./source.web.ts";

export default defineFacet((host, self) => {
	host.serve(LimitsSource, { compose: ([first]) => first?.value });
	self.contribute(LimitsSource, SOURCE);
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
