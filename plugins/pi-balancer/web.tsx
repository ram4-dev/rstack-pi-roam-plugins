import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { MemoryIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { BalancerKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { BalancerSettings } from "./settings.tsx";

export default defineFacet((_host, self) => {
	thingPage(self, BalancerKind, {
		title: messages.message("title"),
		icon: MemoryIcon,
		views: [],
		configuration: true,
		settings: { component: BalancerSettings },
	});
	self.contribute(Translations, messages.translations);
});
