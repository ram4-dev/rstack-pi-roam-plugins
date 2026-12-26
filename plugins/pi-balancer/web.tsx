import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { MemoryIcon, requestForm, thingPage } from "@earendil-works/pi-roam/v1/web";
import { BalancerKind, Strained } from "./contract.ts";
import { messages } from "./messages.ts";
import { BalancerSettings } from "./settings.tsx";
import { StrainedForm, StrainedLine } from "./strained.tsx";

export default defineFacet((_host, self) => {
	thingPage(self, BalancerKind, {
		title: messages.message("title"),
		icon: MemoryIcon,
		views: [],
		configuration: true,
		settings: { component: BalancerSettings },
	});
	requestForm(self, Strained, StrainedForm, { icon: MemoryIcon, description: StrainedLine });
	self.contribute(Translations, messages.translations);
});
