import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { pageHold } from "@earendil-works/pi-roam/v1/web";
import { preferenceView } from "@earendil-works/pi-roam/v1/web/preferences";
import "./tokens.module.css";
import "./pieces.module.css";
import "./air.module.css";
import { GlassAmount } from "./amount.ts";
import { AmountPicker } from "./amount-picker.tsx";
import { GlassHold } from "./glass-hold.tsx";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	preferenceView(self, {
		preference: GlassAmount,
		title: messages.message("glass"),
		group: messages.message("appearance"),
		description: messages.message("glassLine"),
		component: AmountPicker,
	});
	pageHold(self, GlassHold);
});
