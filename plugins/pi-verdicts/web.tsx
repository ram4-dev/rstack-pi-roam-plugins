import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { TaskAltIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { VerdictsKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { SETTINGS_READ, VerdictsSettings } from "./settings.tsx";

export default defineFacet((_host, self) => {
	thingPage(self, VerdictsKind, {
		title: messages.message("title"),
		icon: TaskAltIcon,
		views: [],
		configuration: true,
		settings: { component: VerdictsSettings, read: SETTINGS_READ },
	});
	self.contribute(Translations, messages.translations);
});
